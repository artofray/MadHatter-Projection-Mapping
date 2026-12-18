import React, { useEffect, useRef } from "react";
import { Asset } from "../../lib/db";
import {
  CompositionMixer,
  ProjectionWebGLRenderer,
  drawScreenTestPattern,
} from "../../lib/mappingEngine";
import { ProjectorScreen } from "../../lib/mappingTypes";

interface ScreenCanvasViewProps {
  screens: ProjectorScreen[];
  mixer: CompositionMixer;
  assets: Asset[];
  renderTick: number;
  /** If true, renders all screens tiled horizontally (multi-projector span) */
  combinedSpan?: boolean;
  /** Show AR wall photo behind warped projection */
  showWallBackdrop?: boolean;
  /** Canvas internal resolution cap */
  maxWidth?: number;
  className?: string;
}

/**
 * Live WebGL2 projector output surface.
 * Supports single screen output, multi-screen horizontal panoramic span,
 * AR wall reference underlay, and calibration test pattern overlay.
 */
export const ScreenCanvasView: React.FC<ScreenCanvasViewProps> = ({
  screens,
  mixer,
  assets,
  renderTick,
  combinedSpan = false,
  showWallBackdrop = true,
  maxWidth = 1280,
  className = "",
}) => {
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<ProjectionWebGLRenderer | null>(null);

  const activeScreens = combinedSpan
    ? screens.filter((s) => s.enabled)
    : screens.slice(0, 1);

  const totalLogicalW = activeScreens.reduce((acc, s) => acc + s.width, 0) || 1920;
  const maxLogicalH =
    activeScreens.reduce((acc, s) => Math.max(acc, s.height), 0) || 1080;

  const scaleFactor = Math.min(1, maxWidth / Math.max(1, totalLogicalW));
  const canvasW = Math.max(320, Math.round(totalLogicalW * scaleFactor));
  const canvasH = Math.max(180, Math.round(maxLogicalH * scaleFactor));

  useEffect(() => {
    const canvas = glCanvasRef.current;
    if (!canvas) return;
    const renderer = new ProjectionWebGLRenderer(canvas);
    rendererRef.current = renderer;
    return () => {
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    const renderer = rendererRef.current;
    if (!glCanvas || !renderer || !renderer.isWebGL) return;

    if (glCanvas.width !== canvasW || glCanvas.height !== canvasH) {
      glCanvas.width = canvasW;
      glCanvas.height = canvasH;
    }

    let cursorX = 0;
    activeScreens.forEach((screen, idx) => {
      const vpW = Math.round((screen.width / totalLogicalW) * canvasW);
      const vpH = canvasH;
      renderer.renderScreen(screen, mixer, idx === 0, {
        x: cursorX,
        y: 0,
        w: vpW,
        h: vpH,
      });
      cursorX += vpW;
    });

    // Draw test pattern overlay if any screen has testPattern enabled
    const overlay = overlayCanvasRef.current;
    if (overlay) {
      if (overlay.width !== canvasW || overlay.height !== canvasH) {
        overlay.width = canvasW;
        overlay.height = canvasH;
      }
      const octx = overlay.getContext("2d");
      if (octx) {
        octx.clearRect(0, 0, canvasW, canvasH);
        let ox = 0;
        activeScreens.forEach((screen) => {
          const vpW = Math.round((screen.width / totalLogicalW) * canvasW);
          if (screen.testPattern) {
            drawScreenTestPattern(octx, screen, ox, 0, vpW, canvasH);
          }
          if (combinedSpan && activeScreens.length > 1 && ox > 0) {
            // Subtle divider line in combined preview
            octx.strokeStyle = "rgba(245, 158, 11, 0.45)";
            octx.setLineDash([6, 6]);
            octx.lineWidth = 1.5;
            octx.beginPath();
            octx.moveTo(ox, 0);
            octx.lineTo(ox, canvasH);
            octx.stroke();
            octx.setLineDash([]);
          }
          ox += vpW;
        });
      }
    }
  }, [renderTick, activeScreens, canvasW, canvasH, totalLogicalW, combinedSpan, mixer]);

  const singleScreen = !combinedSpan ? activeScreens[0] : null;
  const wallAsset =
    showWallBackdrop && singleScreen?.wallAssetId
      ? assets.find((a) => a.id === singleScreen.wallAssetId)
      : null;

  return (
    <div
      className={`relative bg-black overflow-hidden select-none ${className}`}
      style={{ aspectRatio: `${totalLogicalW} / ${maxLogicalH}` }}
    >
      {wallAsset && singleScreen && (
        <img
          src={wallAsset.url}
          alt="Wall reference backdrop"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          style={{ opacity: singleScreen.wallOpacity }}
        />
      )}

      <canvas
        ref={glCanvasRef}
        className="absolute inset-0 w-full h-full block"
      />

      <canvas
        ref={overlayCanvasRef}
        className="absolute inset-0 w-full h-full block pointer-events-none"
      />
    </div>
  );
};
