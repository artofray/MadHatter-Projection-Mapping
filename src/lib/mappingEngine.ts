import { Asset } from "./db";
import {
  BlendMode,
  ClipSlot,
  CompositionLayer,
  GeneratorKind,
  MappingProjectState,
  MappingSlice,
  ProjectorScreen,
} from "./mappingTypes";
import { computeQuadHomography, evalSlicePoint } from "./homography";

// ============================================================================
// 1. Media Cache (Images & Looping Videos)
// ============================================================================

interface CachedMedia {
  type: "image" | "video";
  element: HTMLImageElement | HTMLVideoElement;
  ready: boolean;
  url: string;
}

export class MediaCache {
  private cache = new Map<string, CachedMedia>();

  syncAssets(assets: Asset[]) {
    const validIds = new Set(assets.map((a) => a.id));
    for (const [id, entry] of this.cache.entries()) {
      if (!validIds.has(id)) {
        if (entry.type === "video") {
          const vid = entry.element as HTMLVideoElement;
          vid.pause();
          vid.src = "";
        }
        this.cache.delete(id);
      }
    }

    for (const asset of assets) {
      const existing = this.cache.get(asset.id);
      if (existing && existing.url === asset.url) continue;

      if (asset.type === "video") {
        const video = document.createElement("video");
        video.src = asset.url;
        video.loop = true;
        video.muted = true;
        video.playsInline = true;
        video.crossOrigin = "anonymous";
        const entry: CachedMedia = {
          type: "video",
          element: video,
          ready: false,
          url: asset.url,
        };
        video.onloadeddata = () => {
          entry.ready = true;
          video.play().catch(() => {});
        };
        video.load();
        this.cache.set(asset.id, entry);
      } else {
        const img = new Image();
        img.crossOrigin = "anonymous";
        const entry: CachedMedia = {
          type: "image",
          element: img,
          ready: false,
          url: asset.url,
        };
        img.onload = () => {
          entry.ready = true;
        };
        img.src = asset.url;
        this.cache.set(asset.id, entry);
      }
    }
  }

  get(assetId: string): CachedMedia | undefined {
    const entry = this.cache.get(assetId);
    if (entry && entry.type === "video") {
      const vid = entry.element as HTMLVideoElement;
      if (entry.ready && vid.paused) {
        vid.play().catch(() => {});
      }
    }
    return entry;
  }

  dispose() {
    for (const entry of this.cache.values()) {
      if (entry.type === "video") {
        const vid = entry.element as HTMLVideoElement;
        vid.pause();
        vid.src = "";
      }
    }
    this.cache.clear();
  }
}

// ============================================================================
// 2. Procedural 60FPS Resolume-Style Live Generators
// ============================================================================

export function renderProceduralSource(
  ctx: CanvasRenderingContext2D,
  kind: GeneratorKind,
  w: number,
  h: number,
  timeSec: number,
  bpm: number,
  color = "#10b981",
) {
  const beatPhase = (timeSec * (bpm / 60)) % 1;
  const beatPulse = Math.pow(1 - beatPhase, 2.2);

  if (kind === "solid") {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (kind === "testcard") {
    ctx.fillStyle = "#111318";
    ctx.fillRect(0, 0, w, h);

    // Fine 16x9 alignment checkerboard
    const cols = 16;
    const rows = 9;
    const cw = w / cols;
    const ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? "#181c23" : "#222731";
        ctx.fillRect(c * cw, r * ch, cw, ch);
      }
    }

    // Precision grid lines
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1;
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, h);
      ctx.stroke();
    }
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * ch);
      ctx.lineTo(w, r * ch);
      ctx.stroke();
    }

    // Center alignment circle & crosshairs
    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(w, h) * 0.36;
    ctx.strokeStyle = "#10b981";
    ctx.lineWidth = Math.max(2, w * 0.0025);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    // Diagonals
    ctx.strokeStyle = "rgba(245, 158, 11, 0.7)";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, h);
    ctx.moveTo(w, 0);
    ctx.lineTo(0, h);
    ctx.stroke();

    // Outer calibration border
    ctx.strokeStyle = "#f4f4f5";
    ctx.lineWidth = Math.max(3, w * 0.004);
    ctx.strokeRect(2, 2, w - 4, h - 4);

    // Color bars strip
    const bars = [
      "#ffffff",
      "#eab308",
      "#06b6d4",
      "#10b981",
      "#ec4899",
      "#ef4444",
      "#3b82f6",
    ];
    const barW = (w * 0.42) / bars.length;
    const barH = h * 0.09;
    const startX = cx - (w * 0.42) / 2;
    const startY = cy + radius * 0.25;
    bars.forEach((b, i) => {
      ctx.fillStyle = b;
      ctx.fillRect(startX + i * barW, startY, barW, barH);
    });

    // Label
    ctx.fillStyle = "rgba(11, 13, 16, 0.85)";
    ctx.fillRect(cx - w * 0.16, cy - h * 0.09, w * 0.32, h * 0.14);
    ctx.fillStyle = "#f4f4f5";
    ctx.font = `600 ${Math.max(14, Math.round(h * 0.045))}px "JetBrains Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ALIGNMENT TEST CARD", cx, cy - h * 0.02);
    return;
  }

  if (kind === "mural-grid") {
    ctx.fillStyle = "#080a0d";
    ctx.fillRect(0, 0, w, h);
    const cols = 12;
    const rows = 8;
    const cw = w / cols;
    const ch = h / rows;

    ctx.strokeStyle = "rgba(16, 185, 129, 0.75)";
    ctx.lineWidth = Math.max(1.5, w * 0.0018);
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath();
      ctx.moveTo(c * cw, 0);
      ctx.lineTo(c * cw, h);
      ctx.stroke();
    }
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * ch);
      ctx.lineTo(w, r * ch);
      ctx.stroke();
    }

    // Coordinate labels for muralists (A1, B2, etc.)
    ctx.fillStyle = "rgba(244, 244, 245, 0.65)";
    ctx.font = `500 ${Math.max(11, Math.round(h * 0.024))}px "JetBrains Mono", monospace`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    for (let r = 0; r < rows; r++) {
      const rowChar = String.fromCharCode(65 + r);
      for (let c = 0; c < cols; c++) {
        ctx.fillText(`${rowChar}${c + 1}`, c * cw + 6, r * ch + 5);
      }
    }
    return;
  }

  if (kind === "stripes") {
    ctx.fillStyle = "#050608";
    ctx.fillRect(0, 0, w, h);
    const count = 18;
    const stripeW = w / count;
    const shift = (timeSec * 140) % (stripeW * 2);
    for (let i = -2; i < count + 2; i++) {
      const x = i * stripeW + shift;
      const alpha = 0.25 + 0.65 * (i % 2 === 0 ? beatPulse : 1 - beatPulse);
      ctx.fillStyle =
        i % 3 === 0
          ? `rgba(16, 185, 129, ${alpha})`
          : i % 3 === 1
            ? `rgba(245, 158, 11, ${alpha * 0.8})`
            : `rgba(244, 244, 245, ${alpha * 0.55})`;
      ctx.fillRect(x, 0, stripeW * 0.42, h);
    }
    return;
  }

  if (kind === "plasma") {
    const grad = ctx.createLinearGradient(
      0,
      0,
      w * Math.cos(timeSec * 0.4),
      h,
    );
    const h1 = (timeSec * 28) % 360;
    const h2 = (h1 + 85) % 360;
    const h3 = (h1 + 190) % 360;
    grad.addColorStop(0, `hsl(${h1}, 72%, 22%)`);
    grad.addColorStop(0.5, `hsl(${h2}, 78%, 34%)`);
    grad.addColorStop(1, `hsl(${h3}, 70%, 18%)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Organic flowing light ribbons
    for (let i = 0; i < 6; i++) {
      const cx = w * (0.5 + 0.36 * Math.sin(timeSec * (0.5 + i * 0.13) + i));
      const cy = h * (0.5 + 0.32 * Math.cos(timeSec * (0.4 + i * 0.17) + i * 2));
      const r = Math.min(w, h) * (0.28 + 0.12 * beatPulse);
      const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, `hsla(${(h1 + i * 48) % 360}, 85%, 62%, 0.48)`);
      rg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rg;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    return;
  }

  if (kind === "tunnel") {
    ctx.fillStyle = "#06080b";
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const rings = 14;
    const maxR = Math.hypot(w, h) * 0.56;
    ctx.lineWidth = Math.max(2, w * 0.003);

    for (let i = 0; i < rings; i++) {
      const t = ((i / rings + timeSec * 0.28) % 1);
      const r = Math.pow(t, 1.7) * maxR;
      const sides = 6;
      const rot = timeSec * 0.35 + t * 1.4;
      ctx.strokeStyle =
        i % 2 === 0
          ? `rgba(16, 185, 129, ${0.15 + t * 0.85})`
          : `rgba(245, 158, 11, ${0.1 + t * 0.75})`;
      ctx.beginPath();
      for (let s = 0; s <= sides; s++) {
        const angle = rot + (s / sides) * Math.PI * 2;
        const px = cx + Math.cos(angle) * r;
        const py = cy + Math.sin(angle) * r;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    return;
  }

  if (kind === "grid-pulse") {
    ctx.fillStyle = "#07090c";
    ctx.fillRect(0, 0, w, h);
    const cols = 16;
    const rows = 9;
    const cw = w / cols;
    const ch = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wave = Math.sin(c * 0.55 + r * 0.45 - timeSec * 3.2);
        if (wave > 0.15) {
          const intensity = (wave - 0.15) / 0.85;
          ctx.fillStyle = `rgba(16, 185, 129, ${intensity * (0.4 + 0.55 * beatPulse)})`;
          const pad = Math.min(cw, ch) * 0.14;
          ctx.fillRect(
            c * cw + pad,
            r * ch + pad,
            cw - pad * 2,
            ch - pad * 2,
          );
        }
      }
    }
  }
}

// ============================================================================
// 3. Composition Multi-Layer Mixer (Offscreen 2D Canvas)
// ============================================================================

function toCompositeOp(mode: BlendMode): GlobalCompositeOperation {
  switch (mode) {
    case "add":
      return "lighter";
    case "screen":
      return "screen";
    case "multiply":
      return "multiply";
    case "overlay":
      return "overlay";
    case "difference":
      return "difference";
    default:
      return "source-over";
  }
}

export class CompositionMixer {
  public compCanvas: HTMLCanvasElement;
  private compCtx: CanvasRenderingContext2D;
  private layerCanvases = new Map<string, HTMLCanvasElement>();

  constructor(width = 1280, height = 720) {
    this.compCanvas = document.createElement("canvas");
    this.compCanvas.width = width;
    this.compCanvas.height = height;
    this.compCtx = this.compCanvas.getContext("2d")!;
  }

  private getLayerCanvas(layerId: string, w: number, h: number): HTMLCanvasElement {
    let canvas = this.layerCanvases.get(layerId);
    if (!canvas) {
      canvas = document.createElement("canvas");
      this.layerCanvases.set(layerId, canvas);
    }
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    return canvas;
  }

  render(
    state: MappingProjectState,
    media: MediaCache,
    timeSec: number,
    maxWidth = 1440,
  ) {
    const aspect = state.compositionWidth / Math.max(1, state.compositionHeight);
    const w = Math.min(maxWidth, Math.max(640, state.compositionWidth));
    const h = Math.max(360, Math.round(w / aspect));

    if (this.compCanvas.width !== w || this.compCanvas.height !== h) {
      this.compCanvas.width = w;
      this.compCanvas.height = h;
    }

    const ctx = this.compCtx;
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.filter = "none";
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, w, h);

    if (state.blackout || state.masterOpacity <= 0.001) {
      ctx.restore();
      return;
    }

    const anySolo = state.layers.some((l) => l.solo);

    for (const layer of state.layers) {
      const layerCanvas = this.getLayerCanvas(layer.id, w, h);
      const lctx = layerCanvas.getContext("2d")!;
      lctx.clearRect(0, 0, w, h);

      const isVisible =
        !layer.muted && (!anySolo || layer.solo) && layer.opacity > 0.001;
      if (!isVisible || !layer.activeClipId) continue;

      const clip = layer.clips.find((c) => c?.id === layer.activeClipId);
      if (!clip) continue;

      this.drawClipToLayer(lctx, clip, layer, media, w, h, timeSec, state.bpm);

      // Composite layer into master composition
      ctx.save();
      ctx.globalCompositeOperation = toCompositeOp(layer.blendMode);
      ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity * state.masterOpacity));
      ctx.drawImage(layerCanvas, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawClipToLayer(
    ctx: CanvasRenderingContext2D,
    clip: ClipSlot,
    layer: CompositionLayer,
    media: MediaCache,
    w: number,
    h: number,
    timeSec: number,
    bpm: number,
  ) {
    ctx.save();
    const filters: string[] = [];
    if (Math.abs(layer.brightness - 1) > 0.01) {
      filters.push(`brightness(${layer.brightness})`);
    }
    if (Math.abs(layer.contrast - 1) > 0.01) {
      filters.push(`contrast(${layer.contrast})`);
    }
    if (Math.abs(layer.hueRotate) > 0.5) {
      filters.push(`hue-rotate(${layer.hueRotate}deg)`);
    }
    if (filters.length > 0) {
      ctx.filter = filters.join(" ");
    }

    ctx.translate(w / 2 + layer.posX * (w * 0.5), h / 2 + layer.posY * (h * 0.5));
    if (Math.abs(layer.rotation) > 0.1) {
      ctx.rotate((layer.rotation * Math.PI) / 180);
    }
    if (Math.abs(layer.scale - 1) > 0.005) {
      ctx.scale(layer.scale, layer.scale);
    }
    ctx.translate(-w / 2, -h / 2);

    if (clip.sourceType === "generator" && clip.generatorKind) {
      renderProceduralSource(
        ctx,
        clip.generatorKind,
        w,
        h,
        timeSec * clip.speed,
        bpm,
        clip.color,
      );
    } else if (clip.sourceType === "asset" && clip.assetId) {
      const entry = media.get(clip.assetId);
      if (entry && entry.ready) {
        if (entry.type === "video") {
          const vid = entry.element as HTMLVideoElement;
          if (Math.abs(vid.playbackRate - clip.speed) > 0.05) {
            try {
              vid.playbackRate = Math.max(0.25, Math.min(3, clip.speed));
            } catch {
              // ignore unsupported playback rate
            }
          }
          this.drawCover(ctx, vid, vid.videoWidth || w, vid.videoHeight || h, w, h);
        } else {
          const img = entry.element as HTMLImageElement;
          this.drawCover(ctx, img, img.naturalWidth || w, img.naturalHeight || h, w, h);
        }
      }
    }

    ctx.restore();
  }

  private drawCover(
    ctx: CanvasRenderingContext2D,
    source: CanvasImageSource,
    sw: number,
    sh: number,
    dw: number,
    dh: number,
  ) {
    const srcRatio = sw / Math.max(1, sh);
    const dstRatio = dw / Math.max(1, dh);
    let drawW = dw;
    let drawH = dh;
    let offsetX = 0;
    let offsetY = 0;
    if (srcRatio > dstRatio) {
      drawH = dh;
      drawW = dh * srcRatio;
      offsetX = (dw - drawW) / 2;
    } else {
      drawW = dw;
      drawH = dw / srcRatio;
      offsetY = (dh - drawH) / 2;
    }
    ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
  }

  getSourceCanvas(inputSource: "composition" | string): HTMLCanvasElement {
    if (inputSource === "composition") return this.compCanvas;
    return this.layerCanvases.get(inputSource) ?? this.compCanvas;
  }
}

// ============================================================================
// 4. WebGL2 Perspective Homography, Edge-Blend & Masking Renderer
// ============================================================================

const VERT_SHADER = `#version 300 es
precision highp float;

// aPos: (ndcX * w, ndcY * w, w) for true projective perspective-correct interpolation
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec2 aSliceUv; // 0..1 within slice

out vec2 vSliceUv;
out vec2 vScreenUv;

void main() {
  gl_Position = vec4(aPos.x, aPos.y, 0.0, aPos.z);
  vSliceUv = aSliceUv;
  vec2 ndc = aPos.xy / max(aPos.z, 0.0001);
  vScreenUv = vec2((ndc.x + 1.0) * 0.5, (1.0 - ndc.y) * 0.5);
}
`;

const FRAG_SHADER = `#version 300 es
precision highp float;

uniform sampler2D uTexture;
uniform vec4 uInputRect; // x, y, w, h
uniform vec2 uFlip; // x: flipH (0/1), y: flipV (0/1)
uniform vec4 uEdgeBlend; // left, right, top, bottom (0..0.5)
uniform vec2 uEdgeCurve; // x: gamma, y: power
uniform vec4 uColorAdjust; // opacity, brightness, contrast, unused
uniform vec3 uRgbGain;
uniform float uShowGrid;
uniform float uGridDivs;

uniform int uMaskEnabled;
uniform int uMaskInverted;
uniform int uMaskCount;
uniform vec2 uMaskPts[16];

in vec2 vSliceUv;
in vec2 vScreenUv;

out vec4 fragColor;

float edgeRamp(float dist, float width, float gamma, float power) {
  if (width <= 0.0005 || dist >= width) return 1.0;
  float t = clamp(dist / width, 0.0, 1.0);
  // Resolume-style S-curve edge blend with gamma + power
  float s = t < 0.5
    ? 0.5 * pow(2.0 * t, power)
    : 1.0 - 0.5 * pow(2.0 * (1.0 - t), power);
  return pow(clamp(s, 0.0, 1.0), 1.0 / max(gamma, 0.2));
}

bool pointInMask(vec2 p) {
  bool inside = false;
  for (int i = 0; i < 16; i++) {
    if (i >= uMaskCount) break;
    int j = (i == 0) ? (uMaskCount - 1) : (i - 1);
    vec2 pi = uMaskPts[i];
    vec2 pj = uMaskPts[j];
    bool cond = ((pi.y > p.y) != (pj.y > p.y)) &&
      (p.x < (pj.x - pi.x) * (p.y - pi.y) / (pj.y - pi.y + 0.00001) + pi.x);
    if (cond) inside = !inside;
  }
  return inside;
}

void main() {
  // Polygon mask evaluation in screen space
  if (uMaskEnabled == 1 && uMaskCount >= 3) {
    bool inside = pointInMask(vScreenUv);
    if (uMaskInverted == 0 && !inside) discard;
    if (uMaskInverted == 1 && inside) discard;
  }

  vec2 uv = vSliceUv;
  if (uFlip.x > 0.5) uv.x = 1.0 - uv.x;
  if (uFlip.y > 0.5) uv.y = 1.0 - uv.y;

  vec2 texUv = vec2(
    uInputRect.x + uv.x * uInputRect.z,
    uInputRect.y + uv.y * uInputRect.w
  );

  vec4 tex = texture(uTexture, texUv);

  // Per-slice color calibration
  vec3 col = tex.rgb * uRgbGain;
  col = (col - 0.5) * uColorAdjust.z + 0.5; // contrast
  col *= uColorAdjust.y; // brightness
  col = clamp(col, 0.0, 1.0);

  // Perspective-warped mural tracing grid overlay
  if (uShowGrid > 0.5) {
    vec2 g = fract(vSliceUv * uGridDivs);
    float lineW = 0.028;
    float onLine = step(g.x, lineW) + step(1.0 - lineW, g.x) +
                   step(g.y, lineW) + step(1.0 - lineW, g.y);
    // Highlight outer border slightly brighter
    float border = step(vSliceUv.x, 0.005) + step(0.995, vSliceUv.x) +
                   step(vSliceUv.y, 0.005) + step(0.995, vSliceUv.y);
    if (border > 0.5) {
      col = mix(col, vec3(0.96, 0.62, 0.04), 0.9);
    } else if (onLine > 0.5) {
      col = mix(col, vec3(0.06, 0.73, 0.51), 0.72);
    }
  }

  // Soft-edge blending along Left, Right, Top, Bottom edges
  float alphaBlend = 1.0;
  alphaBlend *= edgeRamp(vSliceUv.x, uEdgeBlend.x, uEdgeCurve.x, uEdgeCurve.y);
  alphaBlend *= edgeRamp(1.0 - vSliceUv.x, uEdgeBlend.y, uEdgeCurve.x, uEdgeCurve.y);
  alphaBlend *= edgeRamp(vSliceUv.y, uEdgeBlend.z, uEdgeCurve.x, uEdgeCurve.y);
  alphaBlend *= edgeRamp(1.0 - vSliceUv.y, uEdgeBlend.w, uEdgeCurve.x, uEdgeCurve.y);

  float finalAlpha = tex.a * uColorAdjust.x * alphaBlend;
  fragColor = vec4(col * alphaBlend, finalAlpha);
}
`;

export class ProjectionWebGLRenderer {
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  private ibo: WebGLBuffer | null = null;
  private texture: WebGLTexture | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private indexCount = 0;

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) return;
    this.gl = gl;
    this.initPipeline(gl);
  }

  get isWebGL(): boolean {
    return this.gl !== null && this.program !== null;
  }

  private compileShader(
    gl: WebGL2RenderingContext,
    type: number,
    src: string,
  ): WebGLShader | null {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error("Shader compile error:", gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  private initPipeline(gl: WebGL2RenderingContext) {
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERT_SHADER);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SHADER);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error("Program link error:", gl.getProgramInfoLog(prog));
      return;
    }

    this.program = prog;
    const names = [
      "uTexture",
      "uInputRect",
      "uFlip",
      "uEdgeBlend",
      "uEdgeCurve",
      "uColorAdjust",
      "uRgbGain",
      "uShowGrid",
      "uGridDivs",
      "uMaskEnabled",
      "uMaskInverted",
      "uMaskCount",
      "uMaskPts",
    ];
    for (const n of names) {
      this.uniforms[n] = gl.getUniformLocation(prog, n);
    }

    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);

    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 5 * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 5 * 4, 3 * 4);

    this.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);

    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    gl.bindVertexArray(null);
  }

  /**
   * Renders a single ProjectorScreen (with all its enabled slices) onto the WebGL canvas.
   * Viewport region can be a sub-rectangle for Combined Multi-Screen Span output!
   */
  renderScreen(
    screen: ProjectorScreen,
    mixer: CompositionMixer,
    clearFirst = true,
    viewport?: { x: number; y: number; w: number; h: number },
  ) {
    const gl = this.gl;
    if (!gl || !this.program || !this.vao || !this.texture) return;

    const vp = viewport ?? {
      x: 0,
      y: 0,
      w: this.canvas.width,
      h: this.canvas.height,
    };

    gl.viewport(vp.x, vp.y, vp.w, vp.h);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(vp.x, vp.y, vp.w, vp.h);

    if (clearFirst) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    if (!screen.enabled) {
      gl.disable(gl.SCISSOR_TEST);
      return;
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    for (const slice of screen.slices) {
      if (!slice.enabled) continue;
      const srcCanvas = mixer.getSourceCanvas(slice.inputSource);
      this.drawSlice(gl, slice, srcCanvas);
    }

    gl.bindVertexArray(null);
    gl.disable(gl.SCISSOR_TEST);
  }

  private drawSlice(
    gl: WebGL2RenderingContext,
    slice: MappingSlice,
    sourceCanvas: HTMLCanvasElement,
  ) {
    // Upload source canvas texture
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      sourceCanvas,
    );

    // Subdivided mesh for smooth perspective + curved mesh warp
    const steps = slice.meshWarpEnabled ? 16 : 1;
    const verts: number[] = [];
    const indices: number[] = [];

    if (!slice.meshWarpEnabled) {
      // Exact projective quad using homogeneous clip coords (ndc * w, w)
      const H = computeQuadHomography(slice.outputCorners);
      const uvs = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ];
      for (const [u, v] of uvs) {
        const X = H[0] * u + H[1] * v + H[2];
        const Y = H[3] * u + H[4] * v + H[5];
        const W = Math.max(0.0001, H[6] * u + H[7] * v + H[8]);
        const ndcX = (X / W) * 2 - 1;
        const ndcY = 1 - (Y / W) * 2;
        verts.push(ndcX * W, ndcY * W, W, u, v);
      }
      indices.push(0, 1, 2, 0, 2, 3);
    } else {
      for (let r = 0; r <= steps; r++) {
        const v = r / steps;
        for (let c = 0; c <= steps; c++) {
          const u = c / steps;
          const pt = evalSlicePoint(
            slice.outputCorners,
            u,
            v,
            true,
            slice.meshCols,
            slice.meshRows,
            slice.meshOffsets,
          );
          const ndcX = pt.x * 2 - 1;
          const ndcY = 1 - pt.y * 2;
          verts.push(ndcX * pt.w, ndcY * pt.w, pt.w, u, v);
        }
      }
      const stride = steps + 1;
      for (let r = 0; r < steps; r++) {
        for (let c = 0; c < steps; c++) {
          const i0 = r * stride + c;
          const i1 = i0 + 1;
          const i2 = i0 + stride;
          const i3 = i2 + 1;
          indices.push(i0, i1, i3, i0, i3, i2);
        }
      }
    }

    this.indexCount = indices.length;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      new Uint16Array(indices),
      gl.DYNAMIC_DRAW,
    );

    gl.uniform1i(this.uniforms.uTexture, 0);
    gl.uniform4f(
      this.uniforms.uInputRect,
      slice.inputRect.x,
      slice.inputRect.y,
      slice.inputRect.w,
      slice.inputRect.h,
    );
    gl.uniform2f(
      this.uniforms.uFlip,
      slice.flipH ? 1 : 0,
      slice.flipV ? 1 : 0,
    );
    gl.uniform4f(
      this.uniforms.uEdgeBlend,
      slice.edgeBlend.left,
      slice.edgeBlend.right,
      slice.edgeBlend.top,
      slice.edgeBlend.bottom,
    );
    gl.uniform2f(
      this.uniforms.uEdgeCurve,
      slice.edgeBlend.gamma,
      slice.edgeBlend.power,
    );
    gl.uniform4f(
      this.uniforms.uColorAdjust,
      slice.color.opacity,
      slice.color.brightness,
      slice.color.contrast,
      0,
    );
    gl.uniform3f(
      this.uniforms.uRgbGain,
      slice.color.red,
      slice.color.green,
      slice.color.blue,
    );
    gl.uniform1f(this.uniforms.uShowGrid, slice.showTracingGrid ? 1 : 0);
    gl.uniform1f(this.uniforms.uGridDivs, slice.tracingGridDivisions);

    const maskActive = slice.maskEnabled && slice.maskPoints.length >= 3;
    gl.uniform1i(this.uniforms.uMaskEnabled, maskActive ? 1 : 0);
    gl.uniform1i(this.uniforms.uMaskInverted, slice.maskInverted ? 1 : 0);
    const count = Math.min(16, slice.maskPoints.length);
    gl.uniform1i(this.uniforms.uMaskCount, count);
    if (maskActive) {
      const flat = new Float32Array(32);
      for (let i = 0; i < count; i++) {
        flat[i * 2] = slice.maskPoints[i].x;
        flat[i * 2 + 1] = slice.maskPoints[i].y;
      }
      gl.uniform2fv(this.uniforms.uMaskPts, flat);
    }

    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  dispose() {
    const gl = this.gl;
    if (!gl) return;
    if (this.texture) gl.deleteTexture(this.texture);
    if (this.vbo) gl.deleteBuffer(this.vbo);
    if (this.ibo) gl.deleteBuffer(this.ibo);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.program) gl.deleteProgram(this.program);
  }
}

/**
 * Draws a crisp screen calibration test card onto a 2D overlay canvas
 * showing projector identity, resolution, and alignment crosshairs.
 */
export function drawScreenTestPattern(
  ctx: CanvasRenderingContext2D,
  screen: ProjectorScreen,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = "rgba(8, 10, 14, 0.85)";
  ctx.fillRect(x, y, w, h);

  const cols = 16;
  const rows = 9;
  const cw = w / cols;
  const ch = h / rows;

  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1;
  for (let c = 0; c <= cols; c++) {
    ctx.beginPath();
    ctx.moveTo(x + c * cw, y);
    ctx.lineTo(x + c * cw, y + h);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(x, y + r * ch);
    ctx.lineTo(x + w, y + r * ch);
    ctx.stroke();
  }

  // Diagonals
  ctx.strokeStyle = "rgba(245, 158, 11, 0.7)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y + h);
  ctx.moveTo(x + w, y);
  ctx.lineTo(x, y + h);
  ctx.stroke();

  // Alignment circles
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rad = Math.min(w, h) * 0.34;
  ctx.strokeStyle = "#10b981";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.stroke();

  // Outer perimeter
  ctx.strokeStyle = "#f4f4f5";
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);

  // Label plate
  const boxW = Math.min(w * 0.7, 320);
  const boxH = 68;
  ctx.fillStyle = "rgba(11, 13, 16, 0.92)";
  ctx.fillRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
  ctx.strokeStyle = "#10b981";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);

  ctx.fillStyle = "#f4f4f5";
  ctx.font = `600 15px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(screen.name, cx, cy - 11);

  ctx.fillStyle = "#a1a1aa";
  ctx.font = `500 12px "JetBrains Mono", monospace`;
  ctx.fillText(
    `${screen.width} × ${screen.height}  ·  ${screen.slices.length} slice${screen.slices.length === 1 ? "" : "s"}`,
    cx,
    cy + 13,
  );
  ctx.restore();
}
