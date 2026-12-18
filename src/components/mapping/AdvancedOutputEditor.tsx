import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Copy,
  Grid3X3,
  Maximize2,
  RotateCcw,
  FlipHorizontal2,
  FlipVertical2,
  Monitor,
  Layers,
  Scissors,
  SlidersHorizontal,
  Check,
  ExternalLink,
  Upload,
} from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import { Asset } from "../../lib/db";
import {
  CompositionMixer,
  ProjectionWebGLRenderer,
  drawScreenTestPattern,
} from "../../lib/mappingEngine";
import {
  MappingProjectState,
  MappingSlice,
  Point2D,
  ProjectorScreen,
  RigPresetId,
  buildPresetScreens,
  createDefaultMeshOffsets,
  createSlice,
} from "../../lib/mappingTypes";
import { evalSlicePoint, pointInPolygon } from "../../lib/homography";

interface AdvancedOutputEditorProps {
  projectId: string;
  state: MappingProjectState;
  assets: Asset[];
  mixer: CompositionMixer;
  renderTick: number;
  onChange: (updater: (prev: MappingProjectState) => MappingProjectState) => void;
  onFullscreenScreen: (screenId: string) => void;
  onUploadWall: (file: File) => Promise<Asset | null>;
}

type StageMode = "output" | "input";

type DragState =
  | { kind: "corner"; sliceId: string; cornerIdx: number }
  | {
      kind: "move-slice";
      sliceId: string;
      startPt: Point2D;
      origCorners: [Point2D, Point2D, Point2D, Point2D];
    }
  | {
      kind: "mesh-pt";
      sliceId: string;
      idx: number;
      startPt: Point2D;
      origOffset: Point2D;
    }
  | { kind: "mask-pt"; sliceId: string; idx: number }
  | {
      kind: "input-move";
      sliceId: string;
      startPt: Point2D;
      origRect: { x: number; y: number; w: number; h: number };
    }
  | {
      kind: "input-resize";
      sliceId: string;
      handle: "tl" | "tr" | "br" | "bl";
      origRect: { x: number; y: number; w: number; h: number };
    };

const RESOLUTIONS = [
  { label: "1920 × 1080 (Full HD)", w: 1920, h: 1080 },
  { label: "1280 × 720 (HD)", w: 1280, h: 720 },
  { label: "2560 × 1440 (QHD)", w: 2560, h: 1440 },
  { label: "3840 × 2160 (4K UHD)", w: 3840, h: 2160 },
  { label: "1080 × 1920 (Portrait)", w: 1080, h: 1920 },
  { label: "1920 × 1200 (WUXGA)", w: 1920, h: 1200 },
];

export const AdvancedOutputEditor: React.FC<AdvancedOutputEditorProps> = ({
  projectId,
  state,
  assets,
  mixer,
  renderTick,
  onChange,
  onFullscreenScreen,
  onUploadWall,
}) => {
  const [stageMode, setStageMode] = useState<StageMode>("output");
  const [showHandles, setShowHandles] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(false);
  const [showWallBg, setShowWallBg] = useState(true);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const outputGlRef = useRef<HTMLCanvasElement | null>(null);
  const outputOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const inputCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glRendererRef = useRef<ProjectionWebGLRenderer | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const wallInputRef = useRef<HTMLInputElement>(null);

  const selectedScreen =
    state.screens.find((s) => s.id === state.selectedScreenId) ??
    state.screens[0];
  const selectedSlice =
    selectedScreen?.slices.find((sl) => sl.id === state.selectedSliceId) ??
    selectedScreen?.slices[0] ??
    null;

  const wallAssets = assets.filter((a) => a.type === "wall");
  const activeWallAsset =
    showWallBg && selectedScreen?.wallAssetId
      ? assets.find((a) => a.id === selectedScreen.wallAssetId)
      : null;

  // Initialize WebGL renderer for output transformation view
  useEffect(() => {
    if (stageMode !== "output") return;
    const canvas = outputGlRef.current;
    if (!canvas) return;
    const renderer = new ProjectionWebGLRenderer(canvas);
    glRendererRef.current = renderer;
    return () => {
      renderer.dispose();
      glRendererRef.current = null;
    };
  }, [stageMode]);

  // Render live canvas each animation frame tick
  useEffect(() => {
    if (stageMode === "output" && selectedScreen) {
      const glCanvas = outputGlRef.current;
      const renderer = glRendererRef.current;
      if (glCanvas && renderer && renderer.isWebGL) {
        const aspect = selectedScreen.width / Math.max(1, selectedScreen.height);
        const w = 1280;
        const h = Math.round(w / aspect);
        if (glCanvas.width !== w || glCanvas.height !== h) {
          glCanvas.width = w;
          glCanvas.height = h;
        }
        renderer.renderScreen(selectedScreen, mixer, true);

        const overlay = outputOverlayRef.current;
        if (overlay) {
          if (overlay.width !== w || overlay.height !== h) {
            overlay.width = w;
            overlay.height = h;
          }
          const octx = overlay.getContext("2d");
          if (octx) {
            octx.clearRect(0, 0, w, h);
            if (selectedScreen.testPattern) {
              drawScreenTestPattern(octx, selectedScreen, 0, 0, w, h);
            }
          }
        }
      }
    } else if (stageMode === "input") {
      const canvas = inputCanvasRef.current;
      if (canvas) {
        const src = mixer.compCanvas;
        if (canvas.width !== src.width || canvas.height !== src.height) {
          canvas.width = src.width;
          canvas.height = src.height;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(src, 0, 0);
        }
      }
    }
  }, [renderTick, stageMode, selectedScreen, mixer]);

  const updateScreen = useCallback(
    (screenId: string, updater: (s: ProjectorScreen) => ProjectorScreen) => {
      onChange((prev) => ({
        ...prev,
        screens: prev.screens.map((s) => (s.id === screenId ? updater(s) : s)),
      }));
    },
    [onChange],
  );

  const updateSlice = useCallback(
    (sliceId: string, updater: (sl: MappingSlice) => MappingSlice) => {
      if (!selectedScreen) return;
      updateScreen(selectedScreen.id, (s) => ({
        ...s,
        slices: s.slices.map((sl) => (sl.id === sliceId ? updater(sl) : sl)),
      }));
    },
    [selectedScreen, updateScreen],
  );

  // Keyboard micro-nudge for selected slice
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !selectedSlice ||
        selectedSlice.locked ||
        stageMode !== "output" ||
        (document.activeElement &&
          ["INPUT", "TEXTAREA", "SELECT"].includes(
            document.activeElement.tagName,
          ))
      ) {
        return;
      }
      const step = e.shiftKey ? 0.001 : 0.005;
      let dx = 0;
      let dy = 0;
      if (e.key === "ArrowLeft") dx = -step;
      else if (e.key === "ArrowRight") dx = step;
      else if (e.key === "ArrowUp") dy = -step;
      else if (e.key === "ArrowDown") dy = step;
      else return;

      e.preventDefault();
      updateSlice(selectedSlice.id, (sl) => ({
        ...sl,
        outputCorners: sl.outputCorners.map((c) => ({
          x: Math.max(-0.2, Math.min(1.2, c.x + dx)),
          y: Math.max(-0.2, Math.min(1.2, c.y + dy)),
        })) as [Point2D, Point2D, Point2D, Point2D],
      }));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedSlice, stageMode, updateSlice]);

  const getNormalizedPointer = (e: React.PointerEvent | PointerEvent): Point2D => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0.5, y: 0.5 };
    let x = (e.clientX - rect.left) / rect.width;
    let y = (e.clientY - rect.top) / rect.height;
    if (snapToGrid) {
      x = Math.round(x * 20) / 20;
      y = Math.round(y * 20) / 20;
    }
    return { x, y };
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pt = getNormalizedPointer(e);

    if (drag.kind === "corner") {
      updateSlice(drag.sliceId, (sl) => {
        const next = [...sl.outputCorners] as [
          Point2D,
          Point2D,
          Point2D,
          Point2D,
        ];
        next[drag.cornerIdx] = {
          x: Math.max(-0.15, Math.min(1.15, pt.x)),
          y: Math.max(-0.15, Math.min(1.15, pt.y)),
        };
        return { ...sl, outputCorners: next };
      });
    } else if (drag.kind === "move-slice") {
      const dx = pt.x - drag.startPt.x;
      const dy = pt.y - drag.startPt.y;
      updateSlice(drag.sliceId, (sl) => ({
        ...sl,
        outputCorners: drag.origCorners.map((c) => ({
          x: c.x + dx,
          y: c.y + dy,
        })) as [Point2D, Point2D, Point2D, Point2D],
      }));
    } else if (drag.kind === "mesh-pt") {
      const dx = pt.x - drag.startPt.x;
      const dy = pt.y - drag.startPt.y;
      updateSlice(drag.sliceId, (sl) => {
        const nextOffsets = [...sl.meshOffsets];
        nextOffsets[drag.idx] = {
          x: drag.origOffset.x + dx,
          y: drag.origOffset.y + dy,
        };
        return { ...sl, meshOffsets: nextOffsets };
      });
    } else if (drag.kind === "mask-pt") {
      updateSlice(drag.sliceId, (sl) => {
        const nextMask = [...sl.maskPoints];
        nextMask[drag.idx] = {
          x: Math.max(0, Math.min(1, pt.x)),
          y: Math.max(0, Math.min(1, pt.y)),
        };
        return { ...sl, maskPoints: nextMask };
      });
    } else if (drag.kind === "input-move") {
      const dx = pt.x - drag.startPt.x;
      const dy = pt.y - drag.startPt.y;
      updateSlice(drag.sliceId, (sl) => {
        const nx = Math.max(
          0,
          Math.min(1 - drag.origRect.w, drag.origRect.x + dx),
        );
        const ny = Math.max(
          0,
          Math.min(1 - drag.origRect.h, drag.origRect.y + dy),
        );
        return {
          ...sl,
          inputRect: { ...drag.origRect, x: nx, y: ny },
        };
      });
    } else if (drag.kind === "input-resize") {
      const r = drag.origRect;
      const cx = Math.max(0, Math.min(1, pt.x));
      const cy = Math.max(0, Math.min(1, pt.y));
      let x = r.x;
      let y = r.y;
      let w = r.w;
      let h = r.h;
      const right = r.x + r.w;
      const bottom = r.y + r.h;

      if (drag.handle === "tl") {
        x = Math.min(cx, right - 0.05);
        y = Math.min(cy, bottom - 0.05);
        w = right - x;
        h = bottom - y;
      } else if (drag.handle === "tr") {
        y = Math.min(cy, bottom - 0.05);
        w = Math.max(0.05, cx - r.x);
        h = bottom - y;
      } else if (drag.handle === "br") {
        w = Math.max(0.05, cx - r.x);
        h = Math.max(0.05, cy - r.y);
      } else if (drag.handle === "bl") {
        x = Math.min(cx, right - 0.05);
        w = right - x;
        h = Math.max(0.05, cy - r.y);
      }
      updateSlice(drag.sliceId, (sl) => ({
        ...sl,
        inputRect: { x, y, w, h },
      }));
    }
  };

  const handleStagePointerUp = () => {
    dragRef.current = null;
  };

  const handleStagePointerDown = (e: React.PointerEvent) => {
    if (stageMode !== "output" || !selectedScreen) return;
    const pt = getNormalizedPointer(e);
    // Check if clicking inside any unlocked slice polygon (top-most first)
    for (let i = selectedScreen.slices.length - 1; i >= 0; i--) {
      const sl = selectedScreen.slices[i];
      if (!sl.enabled) continue;
      if (pointInPolygon(pt, sl.outputCorners)) {
        onChange((prev) => ({ ...prev, selectedSliceId: sl.id }));
        if (!sl.locked) {
          dragRef.current = {
            kind: "move-slice",
            sliceId: sl.id,
            startPt: pt,
            origCorners: sl.outputCorners.map((c) => ({ ...c })) as [
              Point2D,
              Point2D,
              Point2D,
              Point2D,
            ],
          };
        }
        return;
      }
    }
  };

  const applyPreset = (preset: RigPresetId) => {
    const defaultWall = wallAssets[0]?.id ?? null;
    const built = buildPresetScreens(preset, defaultWall);
    onChange((prev) => ({
      ...prev,
      compositionWidth: built.compositionWidth,
      compositionHeight: built.compositionHeight,
      screens: built.screens,
      selectedScreenId: built.screens[0].id,
      selectedSliceId: built.screens[0].slices[0]?.id ?? null,
    }));
  };

  const addScreen = () => {
    const num = state.screens.length + 1;
    const newScreen: ProjectorScreen = {
      id: uuidv4(),
      name: `Projector ${num}`,
      enabled: true,
      width: 1920,
      height: 1080,
      testPattern: false,
      wallAssetId: null,
      wallOpacity: 0.45,
      slices: [
        createSlice(`Screen ${num} Quad`, {
          outputCorners: [
            { x: 0.05, y: 0.05 },
            { x: 0.95, y: 0.05 },
            { x: 0.95, y: 0.95 },
            { x: 0.05, y: 0.95 },
          ],
        }),
      ],
    };
    onChange((prev) => ({
      ...prev,
      screens: [...prev.screens, newScreen],
      selectedScreenId: newScreen.id,
      selectedSliceId: newScreen.slices[0].id,
    }));
  };

  const deleteScreen = (screenId: string) => {
    if (state.screens.length <= 1) return;
    onChange((prev) => {
      const remaining = prev.screens.filter((s) => s.id !== screenId);
      const nextSel =
        prev.selectedScreenId === screenId
          ? remaining[0].id
          : prev.selectedScreenId;
      const nextScreen = remaining.find((s) => s.id === nextSel) ?? remaining[0];
      return {
        ...prev,
        screens: remaining,
        selectedScreenId: nextSel,
        selectedSliceId: nextScreen.slices[0]?.id ?? null,
      };
    });
  };

  const addSlice = () => {
    if (!selectedScreen) return;
    const idx = selectedScreen.slices.length + 1;
    const offset = ((idx - 1) % 4) * 0.04;
    const newSlice = createSlice(`Slice ${idx}`, {
      outputCorners: [
        { x: 0.12 + offset, y: 0.12 + offset },
        { x: 0.62 + offset, y: 0.12 + offset },
        { x: 0.62 + offset, y: 0.62 + offset },
        { x: 0.12 + offset, y: 0.62 + offset },
      ],
    });
    updateScreen(selectedScreen.id, (s) => ({
      ...s,
      slices: [...s.slices, newSlice],
    }));
    onChange((prev) => ({ ...prev, selectedSliceId: newSlice.id }));
  };

  const duplicateSlice = (slice: MappingSlice) => {
    if (!selectedScreen) return;
    const copy: MappingSlice = {
      ...slice,
      id: uuidv4(),
      name: `${slice.name} Copy`,
      outputCorners: slice.outputCorners.map((c) => ({
        x: Math.min(0.98, c.x + 0.04),
        y: Math.min(0.98, c.y + 0.04),
      })) as [Point2D, Point2D, Point2D, Point2D],
      meshOffsets: slice.meshOffsets.map((p) => ({ ...p })),
      maskPoints: slice.maskPoints.map((p) => ({ ...p })),
      edgeBlend: { ...slice.edgeBlend },
      color: { ...slice.color },
      inputRect: { ...slice.inputRect },
    };
    updateScreen(selectedScreen.id, (s) => ({
      ...s,
      slices: [...s.slices, copy],
    }));
    onChange((prev) => ({ ...prev, selectedSliceId: copy.id }));
  };

  const deleteSlice = (sliceId: string) => {
    if (!selectedScreen || selectedScreen.slices.length <= 1) return;
    updateScreen(selectedScreen.id, (s) => ({
      ...s,
      slices: s.slices.filter((sl) => sl.id !== sliceId),
    }));
  };

  const copyOutputLink = () => {
    if (!selectedScreen) return;
    const url = `${window.location.origin}/project/${projectId}/output/${selectedScreen.id}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handleWallUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedScreen) return;
    const uploaded = await onUploadWall(file);
    if (uploaded) {
      updateScreen(selectedScreen.id, (s) => ({
        ...s,
        wallAssetId: uploaded.id,
      }));
      setShowWallBg(true);
    }
    e.target.value = "";
  };

  const stageAspect =
    stageMode === "output" && selectedScreen
      ? `${selectedScreen.width} / ${selectedScreen.height}`
      : `${state.compositionWidth} / ${state.compositionHeight}`;

  return (
    <div className="flex-1 grid grid-cols-1 lg:grid-cols-[260px_1fr_308px] gap-3 min-h-0 overflow-hidden">
      {/* LEFT PANEL: Screens & Slices Tree */}
      <aside className="bg-[#111419] border border-zinc-800/90 rounded-lg flex flex-col overflow-hidden">
        <div className="p-3 border-b border-zinc-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-200">
              Rig Presets
            </span>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500">
              {state.screens.length} out
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: "dual-blended", label: "2× Edge Blend" },
                { id: "triple-stage", label: "3× Stage Wide" },
                { id: "multi-surface-mural", label: "Multi-Quad Wall" },
                { id: "single-ar-mural", label: "Single AR Wall" },
              ] as { id: RigPresetId; label: string }[]
            ).map((p) => (
              <button
                key={p.id}
                onClick={() => applyPreset(p.id)}
                className="px-2 py-1.5 rounded text-[11px] font-medium bg-[#0B0D10] hover:bg-[#191E28] border border-zinc-800 hover:border-zinc-700 text-zinc-300 transition-colors text-left truncate"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Screens List */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
          <div>
            <div className="flex items-center justify-between px-1 mb-1.5">
              <span className="text-xs font-semibold text-zinc-400">
                Projectors & Screens
              </span>
              <button
                onClick={addScreen}
                className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-medium"
              >
                <Plus size={13} />
                Add
              </button>
            </div>

            <div className="space-y-1">
              {state.screens.map((screen) => {
                const active = screen.id === selectedScreen?.id;
                return (
                  <div
                    key={screen.id}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        selectedScreenId: screen.id,
                        selectedSliceId: screen.slices[0]?.id ?? null,
                      }))
                    }
                    className={`group rounded-md border px-2.5 py-2 cursor-pointer transition-colors ${
                      active
                        ? "bg-emerald-500/10 border-emerald-500/50 text-zinc-100"
                        : "bg-[#0B0D10] border-zinc-800/80 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Monitor
                          size={14}
                          className={
                            active ? "text-emerald-400 shrink-0" : "shrink-0"
                          }
                        />
                        <span className="text-xs font-medium truncate">
                          {screen.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            updateScreen(screen.id, (s) => ({
                              ...s,
                              enabled: !s.enabled,
                            }));
                          }}
                          title="Toggle screen output"
                          className="p-1 rounded hover:bg-zinc-800 text-zinc-400"
                        >
                          {screen.enabled ? (
                            <Eye size={12} />
                          ) : (
                            <EyeOff size={12} className="text-zinc-600" />
                          )}
                        </button>
                        {state.screens.length > 1 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteScreen(screen.id);
                            }}
                            title="Delete screen"
                            className="p-1 rounded hover:bg-red-500/20 text-zinc-500 hover:text-red-400"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="mt-1 text-[10px] font-mono tabular-nums text-zinc-500 pl-5">
                      {screen.width}×{screen.height} · {screen.slices.length}{" "}
                      slice{screen.slices.length === 1 ? "" : "s"}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Slices for Active Screen */}
          {selectedScreen && (
            <div className="pt-2 border-t border-zinc-800/80">
              <div className="flex items-center justify-between px-1 mb-1.5">
                <span className="text-xs font-semibold text-zinc-400">
                  Slices on {selectedScreen.name.split("—")[0].trim()}
                </span>
                <button
                  onClick={addSlice}
                  className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-medium"
                >
                  <Plus size={13} />
                  Quad
                </button>
              </div>

              <div className="space-y-1">
                {selectedScreen.slices.map((slice) => {
                  const isSel = slice.id === selectedSlice?.id;
                  return (
                    <div
                      key={slice.id}
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          selectedSliceId: slice.id,
                        }))
                      }
                      className={`rounded-md border px-2.5 py-2 cursor-pointer transition-colors ${
                        isSel
                          ? "bg-amber-500/10 border-amber-500/50 text-zinc-100"
                          : "bg-[#0B0D10] border-zinc-800/80 text-zinc-400 hover:border-zinc-700"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-medium truncate">
                          {slice.name}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              updateSlice(slice.id, (sl) => ({
                                ...sl,
                                enabled: !sl.enabled,
                              }));
                            }}
                            title="Toggle slice"
                            className="p-1 hover:bg-zinc-800 rounded text-zinc-400"
                          >
                            {slice.enabled ? (
                              <Eye size={12} />
                            ) : (
                              <EyeOff size={12} className="text-zinc-600" />
                            )}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              updateSlice(slice.id, (sl) => ({
                                ...sl,
                                locked: !sl.locked,
                              }));
                            }}
                            title="Lock geometry"
                            className="p-1 hover:bg-zinc-800 rounded text-zinc-400"
                          >
                            {slice.locked ? (
                              <Lock size={12} className="text-amber-400" />
                            ) : (
                              <Unlock size={12} />
                            )}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              duplicateSlice(slice);
                            }}
                            title="Duplicate slice"
                            className="p-1 hover:bg-zinc-800 rounded text-zinc-400"
                          >
                            <Copy size={12} />
                          </button>
                          {selectedScreen.slices.length > 1 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteSlice(slice.id);
                              }}
                              title="Delete slice"
                              className="p-1 hover:bg-red-500/20 rounded text-zinc-500 hover:text-red-400"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="mt-0.5 text-[10px] font-mono text-zinc-500 flex items-center gap-1.5">
                        <span>
                          {slice.inputSource === "composition"
                            ? "Composition"
                            : state.layers.find(
                                (l) => l.id === slice.inputSource,
                              )?.name || "Layer"}
                        </span>
                        {slice.meshWarpEnabled && <span>· Mesh</span>}
                        {slice.maskEnabled && <span>· Mask</span>}
                        {(slice.edgeBlend.left > 0 ||
                          slice.edgeBlend.right > 0 ||
                          slice.edgeBlend.top > 0 ||
                          slice.edgeBlend.bottom > 0) && <span>· Blend</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* CENTER STAGE: Interactive Input Selection & Output Warper */}
      <section className="bg-[#0B0D10] border border-zinc-800/90 rounded-lg flex flex-col overflow-hidden min-h-[420px]">
        {/* Stage Toolbar */}
        <div className="px-3 py-2 border-b border-zinc-800 bg-[#13171F] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-0.5 bg-[#0B0D10] border border-zinc-800 rounded-md">
            <button
              onClick={() => setStageMode("output")}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                stageMode === "output"
                  ? "bg-emerald-600 text-white"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              Output Transformation
            </button>
            <button
              onClick={() => setStageMode("input")}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                stageMode === "input"
                  ? "bg-emerald-600 text-white"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              Input Selection
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              onClick={() => setSnapToGrid((v) => !v)}
              className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors whitespace-nowrap ${
                snapToGrid
                  ? "bg-amber-500/15 border-amber-500/60 text-amber-300"
                  : "bg-[#0B0D10] border-zinc-800 text-zinc-400 hover:text-zinc-100"
              }`}
            >
              Snap 5%
            </button>
            <button
              onClick={() => setShowHandles((v) => !v)}
              className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors whitespace-nowrap ${
                showHandles
                  ? "bg-zinc-800 border-zinc-700 text-zinc-100"
                  : "bg-[#0B0D10] border-zinc-800 text-zinc-400"
              }`}
            >
              Handles
            </button>
            {stageMode === "output" && selectedScreen && (
              <>
                <button
                  onClick={() => setShowWallBg((v) => !v)}
                  className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors whitespace-nowrap ${
                    showWallBg && selectedScreen.wallAssetId
                      ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-300"
                      : "bg-[#0B0D10] border-zinc-800 text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  AR Wall
                </button>
                <button
                  onClick={() =>
                    updateScreen(selectedScreen.id, (s) => ({
                      ...s,
                      testPattern: !s.testPattern,
                    }))
                  }
                  className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors flex items-center gap-1 whitespace-nowrap ${
                    selectedScreen.testPattern
                      ? "bg-amber-500/20 border-amber-500/60 text-amber-300"
                      : "bg-[#0B0D10] border-zinc-800 text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  <Grid3X3 size={12} />
                  Test Card
                </button>
                <button
                  onClick={() => onFullscreenScreen(selectedScreen.id)}
                  className="px-2.5 py-1 rounded text-xs font-medium bg-zinc-100 text-zinc-950 hover:bg-white transition-colors flex items-center gap-1 whitespace-nowrap"
                >
                  <Maximize2 size={12} />
                  Output Fullscreen
                </button>
              </>
            )}
          </div>
        </div>

        {/* Interactive Canvas Viewport */}
        <div className="flex-1 flex items-center justify-center p-5 overflow-hidden bg-[radial-gradient(#1f242e_1px,transparent_1px)] [background-size:20px_20px]">
          <div
            ref={stageRef}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerLeave={handleStagePointerUp}
            style={{ aspectRatio: stageAspect }}
            className="relative w-full max-h-full bg-black border border-zinc-700/80 shadow-2xl touch-none select-none"
          >
            {stageMode === "output" ? (
              <>
                {activeWallAsset && selectedScreen && (
                  <img
                    src={activeWallAsset.url}
                    alt="AR Wall Reference"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                    style={{ opacity: selectedScreen.wallOpacity }}
                  />
                )}
                <canvas
                  ref={outputGlRef}
                  className="absolute inset-0 w-full h-full block pointer-events-none"
                />
                <canvas
                  ref={outputOverlayRef}
                  className="absolute inset-0 w-full h-full block pointer-events-none"
                />

                {/* Interactive SVG Warping Handles Overlay */}
                {showHandles && selectedScreen && (
                  <svg
                    viewBox="0 0 1000 1000"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full overflow-visible"
                  >
                    {/* Optional 5% snap grid visual */}
                    {snapToGrid && (
                      <g stroke="rgba(255,255,255,0.08)" strokeWidth="1">
                        {Array.from({ length: 19 }).map((_, i) => {
                          const pos = (i + 1) * 50;
                          return (
                            <React.Fragment key={i}>
                              <line x1={pos} y1={0} x2={pos} y2={1000} />
                              <line x1={0} y1={pos} x2={1000} y2={pos} />
                            </React.Fragment>
                          );
                        })}
                      </g>
                    )}

                    {/* Draw all slices wireframes */}
                    {selectedScreen.slices.map((slice) => {
                      if (!slice.enabled) return null;
                      const isSel = slice.id === selectedSlice?.id;
                      const ptsStr = slice.outputCorners
                        .map((p) => `${p.x * 1000},${p.y * 1000}`)
                        .join(" ");

                      return (
                        <g key={slice.id}>
                          {/* Quad outline */}
                          <polygon
                            points={ptsStr}
                            fill={
                              isSel
                                ? "rgba(16, 185, 129, 0.06)"
                                : "rgba(255,255,255,0.02)"
                            }
                            stroke={
                              isSel
                                ? "#10b981"
                                : "rgba(255, 255, 255, 0.35)"
                            }
                            strokeWidth={isSel ? 2.5 : 1.5}
                            strokeDasharray={slice.locked ? "6 4" : undefined}
                            vectorEffect="non-scaling-stroke"
                          />

                          {/* Center Crosshair + Slice Label */}
                          {isSel && (
                            <>
                              <line
                                x1={slice.outputCorners[0].x * 1000}
                                y1={slice.outputCorners[0].y * 1000}
                                x2={slice.outputCorners[2].x * 1000}
                                y2={slice.outputCorners[2].y * 1000}
                                stroke="rgba(16, 185, 129, 0.35)"
                                strokeWidth="1"
                                strokeDasharray="4 4"
                                vectorEffect="non-scaling-stroke"
                              />
                              <line
                                x1={slice.outputCorners[1].x * 1000}
                                y1={slice.outputCorners[1].y * 1000}
                                x2={slice.outputCorners[3].x * 1000}
                                y2={slice.outputCorners[3].y * 1000}
                                stroke="rgba(16, 185, 129, 0.35)"
                                strokeWidth="1"
                                strokeDasharray="4 4"
                                vectorEffect="non-scaling-stroke"
                              />
                            </>
                          )}

                          {/* 4 Perspective Corner Pin Handles */}
                          {isSel &&
                            !slice.locked &&
                            slice.outputCorners.map((c, idx) => (
                              <g key={idx}>
                                <circle
                                  cx={c.x * 1000}
                                  cy={c.y * 1000}
                                  r={11}
                                  fill="#0B0D10"
                                  stroke="#10b981"
                                  strokeWidth={2.5}
                                  vectorEffect="non-scaling-stroke"
                                  className="cursor-grab active:cursor-grabbing"
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    (e.target as Element).setPointerCapture?.(
                                      e.pointerId,
                                    );
                                    dragRef.current = {
                                      kind: "corner",
                                      sliceId: slice.id,
                                      cornerIdx: idx,
                                    };
                                  }}
                                />
                              </g>
                            ))}

                          {/* Curved Mesh Warp 3x3 Interior Control Points */}
                          {isSel &&
                            slice.meshWarpEnabled &&
                            !slice.locked &&
                            Array.from({
                              length: slice.meshCols * slice.meshRows,
                            }).map((_, idx) => {
                              const col = idx % slice.meshCols;
                              const row = Math.floor(idx / slice.meshCols);
                              // Skip the 4 outer corners since they have main corner pins
                              if (
                                (col === 0 || col === slice.meshCols - 1) &&
                                (row === 0 || row === slice.meshRows - 1)
                              ) {
                                return null;
                              }
                              const u = col / (slice.meshCols - 1);
                              const v = row / (slice.meshRows - 1);
                              const pt = evalSlicePoint(
                                slice.outputCorners,
                                u,
                                v,
                                true,
                                slice.meshCols,
                                slice.meshRows,
                                slice.meshOffsets,
                              );
                              return (
                                <circle
                                  key={`mesh-${idx}`}
                                  cx={pt.x * 1000}
                                  cy={pt.y * 1000}
                                  r={8}
                                  fill="#f59e0b"
                                  stroke="#0B0D10"
                                  strokeWidth={2}
                                  vectorEffect="non-scaling-stroke"
                                  className="cursor-move"
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    dragRef.current = {
                                      kind: "mesh-pt",
                                      sliceId: slice.id,
                                      idx,
                                      startPt: getNormalizedPointer(e),
                                      origOffset: {
                                        ...(slice.meshOffsets[idx] ?? {
                                          x: 0,
                                          y: 0,
                                        }),
                                      },
                                    };
                                  }}
                                />
                              );
                            })}

                          {/* Polygon Mask Vertices */}
                          {isSel && slice.maskEnabled && (
                            <g>
                              <polygon
                                points={slice.maskPoints
                                  .map((p) => `${p.x * 1000},${p.y * 1000}`)
                                  .join(" ")}
                                fill={
                                  slice.maskInverted
                                    ? "rgba(239, 68, 68, 0.14)"
                                    : "rgba(56, 189, 248, 0.12)"
                                }
                                stroke={
                                  slice.maskInverted ? "#ef4444" : "#38bdf8"
                                }
                                strokeWidth={2}
                                strokeDasharray="5 3"
                                vectorEffect="non-scaling-stroke"
                              />
                              {!slice.locked &&
                                slice.maskPoints.map((mp, mIdx) => (
                                  <rect
                                    key={`mask-${mIdx}`}
                                    x={mp.x * 1000 - 7}
                                    y={mp.y * 1000 - 7}
                                    width={14}
                                    height={14}
                                    fill={
                                      slice.maskInverted ? "#ef4444" : "#38bdf8"
                                    }
                                    stroke="#0B0D10"
                                    strokeWidth={2}
                                    vectorEffect="non-scaling-stroke"
                                    className="cursor-move"
                                    onPointerDown={(e) => {
                                      e.stopPropagation();
                                      dragRef.current = {
                                        kind: "mask-pt",
                                        sliceId: slice.id,
                                        idx: mIdx,
                                      };
                                    }}
                                  />
                                ))}
                            </g>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                )}
              </>
            ) : (
              /* INPUT SELECTION MODE: Crop regions from Composition Canvas */
              <>
                <canvas
                  ref={inputCanvasRef}
                  className="absolute inset-0 w-full h-full block pointer-events-none"
                />
                {selectedScreen && (
                  <svg
                    viewBox="0 0 1000 1000"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full overflow-visible"
                  >
                    {selectedScreen.slices.map((slice) => {
                      const isSel = slice.id === selectedSlice?.id;
                      const r = slice.inputRect;
                      const rx = r.x * 1000;
                      const ry = r.y * 1000;
                      const rw = r.w * 1000;
                      const rh = r.h * 1000;
                      return (
                        <g key={slice.id}>
                          <rect
                            x={rx}
                            y={ry}
                            width={rw}
                            height={rh}
                            fill={
                              isSel
                                ? "rgba(16, 185, 129, 0.14)"
                                : "rgba(255, 255, 255, 0.05)"
                            }
                            stroke={isSel ? "#10b981" : "#71717a"}
                            strokeWidth={isSel ? 2.5 : 1.5}
                            vectorEffect="non-scaling-stroke"
                            className="cursor-move"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onChange((prev) => ({
                                ...prev,
                                selectedSliceId: slice.id,
                              }));
                              dragRef.current = {
                                kind: "input-move",
                                sliceId: slice.id,
                                startPt: getNormalizedPointer(e),
                                origRect: { ...r },
                              };
                            }}
                          />
                          {isSel &&
                            (
                              [
                                { h: "tl", cx: rx, cy: ry },
                                { h: "tr", cx: rx + rw, cy: ry },
                                { h: "br", cx: rx + rw, cy: ry + rh },
                                { h: "bl", cx: rx, cy: ry + rh },
                              ] as const
                            ).map((pt) => (
                              <circle
                                key={pt.h}
                                cx={pt.cx}
                                cy={pt.cy}
                                r={10}
                                fill="#0B0D10"
                                stroke="#10b981"
                                strokeWidth={2.5}
                                vectorEffect="non-scaling-stroke"
                                className="cursor-nwse-resize"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  dragRef.current = {
                                    kind: "input-resize",
                                    sliceId: slice.id,
                                    handle: pt.h,
                                    origRect: { ...r },
                                  };
                                }}
                              />
                            ))}
                        </g>
                      );
                    })}
                  </svg>
                )}
              </>
            )}
          </div>
        </div>

        {/* Bottom Hint Bar */}
        <div className="px-3 py-1.5 border-t border-zinc-800 bg-[#111419] flex items-center justify-between text-[11px] text-zinc-500">
          <span>
            {stageMode === "output"
              ? "Drag corner pins for projective homography · Drag inside quad to move · Arrow keys nudge (±Shift for fine)"
              : "Drag or resize the green crop frame to choose which portion of the Composition maps to this Slice"}
          </span>
          <span className="font-mono tabular-nums text-zinc-400">
            {stageMode === "output" && selectedScreen
              ? `${selectedScreen.width}×${selectedScreen.height}`
              : `Comp ${state.compositionWidth}×${state.compositionHeight}`}
          </span>
        </div>
      </section>

      {/* RIGHT PANEL: Screen & Slice Inspector */}
      <aside className="bg-[#111419] border border-zinc-800/90 rounded-lg overflow-y-auto p-3.5 space-y-5">
        {/* Selected Screen Settings */}
        {selectedScreen && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <Monitor size={13} className="text-emerald-400" />
                Screen Configuration
              </span>
              <button
                onClick={copyOutputLink}
                title="Copy live-synced output URL for external display window"
                className="text-[11px] text-emerald-400 hover:text-emerald-300 flex items-center gap-1 font-medium"
              >
                {copiedUrl ? <Check size={12} /> : <ExternalLink size={12} />}
                {copiedUrl ? "Copied URL" : "Output Link"}
              </button>
            </div>

            <div className="space-y-2">
              <input
                value={selectedScreen.name}
                onChange={(e) =>
                  updateScreen(selectedScreen.id, (s) => ({
                    ...s,
                    name: e.target.value,
                  }))
                }
                className="w-full bg-[#0B0D10] border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
              />
              <select
                value={`${selectedScreen.width}x${selectedScreen.height}`}
                onChange={(e) => {
                  const [w, h] = e.target.value.split("x").map(Number);
                  updateScreen(selectedScreen.id, (s) => ({
                    ...s,
                    width: w,
                    height: h,
                  }));
                }}
                className="w-full bg-[#0B0D10] border border-zinc-800 rounded px-2.5 py-1.5 text-xs font-mono text-zinc-300 focus:outline-none focus:border-emerald-500"
              >
                {RESOLUTIONS.map((r) => (
                  <option key={r.label} value={`${r.w}x${r.h}`}>
                    {r.label}
                  </option>
                ))}
              </select>

              {/* AR Wall Backdrop selector */}
              <div className="pt-1 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>AR Wall Reference Backdrop</span>
                  <button
                    onClick={() => wallInputRef.current?.click()}
                    className="text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                  >
                    <Upload size={11} />
                    Upload
                  </button>
                  <input
                    ref={wallInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleWallUpload}
                    className="hidden"
                  />
                </div>
                <select
                  value={selectedScreen.wallAssetId ?? ""}
                  onChange={(e) =>
                    updateScreen(selectedScreen.id, (s) => ({
                      ...s,
                      wallAssetId: e.target.value || null,
                    }))
                  }
                  className="w-full bg-[#0B0D10] border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-300 focus:outline-none focus:border-emerald-500"
                >
                  <option value="">None (Pure Black Projector Output)</option>
                  {wallAssets.map((w, i) => (
                    <option key={w.id} value={w.id}>
                      {w.prompt || `Wall Photo ${i + 1}`}
                    </option>
                  ))}
                </select>

                {selectedScreen.wallAssetId && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-zinc-500 w-20">
                      Wall Opacity
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={selectedScreen.wallOpacity}
                      onChange={(e) =>
                        updateScreen(selectedScreen.id, (s) => ({
                          ...s,
                          wallOpacity: parseFloat(e.target.value),
                        }))
                      }
                      className="studio-slider flex-1"
                    />
                    <span className="text-[11px] font-mono tabular-nums text-zinc-400 w-8 text-right">
                      {Math.round(selectedScreen.wallOpacity * 100)}%
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="h-px bg-zinc-800" />

        {/* Selected Slice Inspector */}
        {selectedSlice && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <SlidersHorizontal size={13} className="text-amber-400" />
                Slice Inspector
              </span>
              <button
                onClick={() =>
                  updateSlice(selectedSlice.id, (sl) => ({
                    ...sl,
                    outputCorners: [
                      { x: 0, y: 0 },
                      { x: 1, y: 0 },
                      { x: 1, y: 1 },
                      { x: 0, y: 1 },
                    ],
                    meshOffsets: createDefaultMeshOffsets(
                      sl.meshCols,
                      sl.meshRows,
                    ),
                  }))
                }
                title="Reset quad corners to full screen"
                className="text-[11px] text-zinc-400 hover:text-zinc-100 flex items-center gap-1"
              >
                <RotateCcw size={11} />
                Full Screen
              </button>
            </div>

            <div className="space-y-2">
              <input
                value={selectedSlice.name}
                onChange={(e) =>
                  updateSlice(selectedSlice.id, (sl) => ({
                    ...sl,
                    name: e.target.value,
                  }))
                }
                className="w-full bg-[#0B0D10] border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
              />

              {/* Layer-to-Slice Input Routing */}
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1 flex items-center gap-1">
                  <Layers size={11} />
                  Input Source Routing
                </label>
                <select
                  value={selectedSlice.inputSource}
                  onChange={(e) =>
                    updateSlice(selectedSlice.id, (sl) => ({
                      ...sl,
                      inputSource: e.target.value,
                    }))
                  }
                  className="w-full bg-[#0B0D10] border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500"
                >
                  <option value="composition">Master Composition (All Layers)</option>
                  {state.layers.map((layer) => (
                    <option key={layer.id} value={layer.id}>
                      Direct Route: {layer.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Quick Geometry Toggles */}
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  onClick={() =>
                    updateSlice(selectedSlice.id, (sl) => ({
                      ...sl,
                      flipH: !sl.flipH,
                    }))
                  }
                  className={`py-1.5 px-2 rounded text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors ${
                    selectedSlice.flipH
                      ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-300"
                      : "bg-[#0B0D10] border-zinc-800 text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  <FlipHorizontal2 size={13} />
                  Flip H
                </button>
                <button
                  onClick={() =>
                    updateSlice(selectedSlice.id, (sl) => ({
                      ...sl,
                      flipV: !sl.flipV,
                    }))
                  }
                  className={`py-1.5 px-2 rounded text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors ${
                    selectedSlice.flipV
                      ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-300"
                      : "bg-[#0B0D10] border-zinc-800 text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  <FlipVertical2 size={13} />
                  Flip V
                </button>
                <button
                  onClick={() =>
                    updateSlice(selectedSlice.id, (sl) => ({
                      ...sl,
                      meshWarpEnabled: !sl.meshWarpEnabled,
                      meshOffsets:
                        sl.meshOffsets.length === sl.meshCols * sl.meshRows
                          ? sl.meshOffsets
                          : createDefaultMeshOffsets(sl.meshCols, sl.meshRows),
                    }))
                  }
                  className={`py-1.5 px-2 rounded text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors ${
                    selectedSlice.meshWarpEnabled
                      ? "bg-amber-500/15 border-amber-500/60 text-amber-300"
                      : "bg-[#0B0D10] border-zinc-800 text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  <Grid3X3 size={13} />
                  Curved Mesh
                </button>
                <button
                  onClick={() =>
                    updateSlice(selectedSlice.id, (sl) => ({
                      ...sl,
                      maskEnabled: !sl.maskEnabled,
                    }))
                  }
                  className={`py-1.5 px-2 rounded text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors ${
                    selectedSlice.maskEnabled
                      ? "bg-sky-500/15 border-sky-500/60 text-sky-300"
                      : "bg-[#0B0D10] border-zinc-800 text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  <Scissors size={13} />
                  Poly Mask
                </button>
              </div>

              {selectedSlice.maskEnabled && (
                <div className="p-2.5 rounded-md bg-[#0B0D10] border border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-sky-300">
                      Mask Mode ({selectedSlice.maskPoints.length} pts)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() =>
                          updateSlice(selectedSlice.id, (sl) => ({
                            ...sl,
                            maskInverted: !sl.maskInverted,
                          }))
                        }
                        className={`px-2 py-0.5 rounded text-[11px] border ${
                          selectedSlice.maskInverted
                            ? "bg-red-500/20 border-red-500/50 text-red-300"
                            : "bg-zinc-900 border-zinc-700 text-zinc-300"
                        }`}
                      >
                        {selectedSlice.maskInverted ? "Cutout (Inv)" : "Crop"}
                      </button>
                      {selectedSlice.maskPoints.length < 12 && (
                        <button
                          onClick={() =>
                            updateSlice(selectedSlice.id, (sl) => {
                              const pts = sl.maskPoints;
                              const a = pts[pts.length - 1];
                              const b = pts[0];
                              return {
                                ...sl,
                                maskPoints: [
                                  ...pts,
                                  { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
                                ],
                              };
                            })
                          }
                          className="px-2 py-0.5 rounded text-[11px] bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                        >
                          + Pt
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-[10px] text-zinc-500">
                    Use Cutout (Inv) to mask out windows or doors on a mural wall.
                  </p>
                </div>
              )}
            </div>

            <div className="h-px bg-zinc-800/80" />

            {/* Soft-Edge Blending (Multi-Projector) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-300">
                  Soft-Edge Blending
                </span>
                <button
                  onClick={() =>
                    updateSlice(selectedSlice.id, (sl) => ({
                      ...sl,
                      edgeBlend: {
                        left: 0,
                        right: 0,
                        top: 0,
                        bottom: 0,
                        gamma: 1.8,
                        power: 2.0,
                      },
                    }))
                  }
                  className="text-[11px] text-zinc-500 hover:text-zinc-200"
                >
                  Clear
                </button>
              </div>

              {(
                [
                  { key: "left", label: "Left Edge" },
                  { key: "right", label: "Right Edge" },
                  { key: "top", label: "Top Edge" },
                  { key: "bottom", label: "Bottom Edge" },
                ] as const
              ).map(({ key, label }) => (
                <div key={key} className="flex items-center gap-2">
                  <span className="text-[11px] text-zinc-400 w-20">{label}</span>
                  <input
                    type="range"
                    min={0}
                    max={0.5}
                    step={0.01}
                    value={selectedSlice.edgeBlend[key]}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      updateSlice(selectedSlice.id, (sl) => ({
                        ...sl,
                        edgeBlend: { ...sl.edgeBlend, [key]: val },
                      }));
                    }}
                    className="studio-slider flex-1"
                  />
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400 w-8 text-right">
                    {Math.round(selectedSlice.edgeBlend[key] * 100)}%
                  </span>
                </div>
              ))}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <div className="flex justify-between text-[10px] text-zinc-500 mb-1">
                    <span>Gamma</span>
                    <span className="font-mono tabular-nums">
                      {selectedSlice.edgeBlend.gamma.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={3}
                    step={0.1}
                    value={selectedSlice.edgeBlend.gamma}
                    onChange={(e) =>
                      updateSlice(selectedSlice.id, (sl) => ({
                        ...sl,
                        edgeBlend: {
                          ...sl.edgeBlend,
                          gamma: parseFloat(e.target.value),
                        },
                      }))
                    }
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10px] text-zinc-500 mb-1">
                    <span>Curve Power</span>
                    <span className="font-mono tabular-nums">
                      {selectedSlice.edgeBlend.power.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={4}
                    step={0.1}
                    value={selectedSlice.edgeBlend.power}
                    onChange={(e) =>
                      updateSlice(selectedSlice.id, (sl) => ({
                        ...sl,
                        edgeBlend: {
                          ...sl.edgeBlend,
                          power: parseFloat(e.target.value),
                        },
                      }))
                    }
                    className="studio-slider w-full"
                  />
                </div>
              </div>
            </div>

            <div className="h-px bg-zinc-800/80" />

            {/* Mural Tracing Grid (Warped Perspective) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-300">
                  Mural Tracing Grid
                </span>
                <button
                  onClick={() =>
                    updateSlice(selectedSlice.id, (sl) => ({
                      ...sl,
                      showTracingGrid: !sl.showTracingGrid,
                    }))
                  }
                  className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                    selectedSlice.showTracingGrid
                      ? "bg-emerald-500/20 border-emerald-500/60 text-emerald-300"
                      : "bg-[#0B0D10] border-zinc-800 text-zinc-400"
                  }`}
                >
                  {selectedSlice.showTracingGrid ? "Active" : "Off"}
                </button>
              </div>
              {selectedSlice.showTracingGrid && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-zinc-400 w-20">
                    Divisions
                  </span>
                  <input
                    type="range"
                    min={4}
                    max={20}
                    step={1}
                    value={selectedSlice.tracingGridDivisions}
                    onChange={(e) =>
                      updateSlice(selectedSlice.id, (sl) => ({
                        ...sl,
                        tracingGridDivisions: parseInt(e.target.value, 10),
                      }))
                    }
                    className="studio-slider flex-1"
                  />
                  <span className="text-[11px] font-mono tabular-nums text-zinc-300 w-8 text-right">
                    {selectedSlice.tracingGridDivisions}×
                    {selectedSlice.tracingGridDivisions}
                  </span>
                </div>
              )}
            </div>

            <div className="h-px bg-zinc-800/80" />

            {/* Per-Projector Color Calibration */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-300">
                  Projector Calibration
                </span>
                <button
                  onClick={() =>
                    updateSlice(selectedSlice.id, (sl) => ({
                      ...sl,
                      color: {
                        opacity: 1,
                        brightness: 1,
                        contrast: 1,
                        red: 1,
                        green: 1,
                        blue: 1,
                      },
                    }))
                  }
                  className="text-[11px] text-zinc-500 hover:text-zinc-200"
                >
                  Reset
                </button>
              </div>
              {(
                [
                  { key: "opacity", label: "Opacity", min: 0, max: 1 },
                  { key: "brightness", label: "Brightness", min: 0.2, max: 2 },
                  { key: "contrast", label: "Contrast", min: 0.2, max: 2 },
                  { key: "red", label: "Red Gain", min: 0, max: 1.5 },
                  { key: "green", label: "Green Gain", min: 0, max: 1.5 },
                  { key: "blue", label: "Blue Gain", min: 0, max: 1.5 },
                ] as const
              ).map(({ key, label, min, max }) => (
                <div key={key} className="flex items-center gap-2">
                  <span className="text-[11px] text-zinc-400 w-20">{label}</span>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={0.02}
                    value={selectedSlice.color[key]}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      updateSlice(selectedSlice.id, (sl) => ({
                        ...sl,
                        color: { ...sl.color, [key]: val },
                      }));
                    }}
                    className="studio-slider flex-1"
                  />
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400 w-9 text-right">
                    {Math.round(selectedSlice.color[key] * 100)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
};
