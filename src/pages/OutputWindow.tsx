import { useState, useEffect, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import { Maximize2, Grid3X3, ArrowLeft } from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import { db, Asset } from "../lib/db";
import { MappingProjectState } from "../lib/mappingTypes";
import { CompositionMixer, MediaCache } from "../lib/mappingEngine";
import { createMappingSyncChannel } from "../lib/outputSync";
import { ScreenCanvasView } from "../components/mapping/ScreenCanvasView";

/**
 * Pure borderless external projector output route (/project/:id/output/:screenId).
 * Syncs live in real time with the main studio via BroadcastChannel.
 */
export default function OutputWindow() {
  const { id, screenId } = useParams<{ id: string; screenId: string }>();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [mappingState, setMappingState] = useState<MappingProjectState | null>(
    null,
  );
  const [renderTick, setRenderTick] = useState(0);
  const [localTestCard, setLocalTestCard] = useState(false);

  const mixerRef = useRef(new CompositionMixer(1280, 720));
  const mediaCacheRef = useRef(new MediaCache());
  const stateRef = useRef<MappingProjectState | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const senderIdRef = useRef(uuidv4());

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      const a = await db.getAssets(id);
      const s = await db.getMappingState(id, a);
      if (cancelled) return;
      setAssets(a);
      mediaCacheRef.current.syncAssets(a);
      setMappingState(s);
      stateRef.current = s;
    })();

    const channel = createMappingSyncChannel(
      id,
      senderIdRef.current,
      (incoming) => {
        setMappingState(incoming);
        stateRef.current = incoming;
      },
    );
    channel.requestState();

    return () => {
      cancelled = true;
      channel.close();
      mediaCacheRef.current.dispose();
    };
  }, [id]);

  useEffect(() => {
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      if (stateRef.current) {
        mixerRef.current.render(
          stateRef.current,
          mediaCacheRef.current,
          (now - start) / 1000,
          1600,
        );
        setRenderTick((t) => (t + 1) % 1000000);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const toggleFs = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  if (!mappingState) {
    return <div className="h-screen bg-black" />;
  }

  const isCombined = screenId === "all";
  const targetScreens = (
    isCombined
      ? mappingState.screens
      : mappingState.screens.filter((s) => s.id === screenId)
  ).map((s) => (localTestCard ? { ...s, testPattern: true } : s));

  return (
    <div
      ref={containerRef}
      className="h-screen w-screen bg-black flex items-center justify-center overflow-hidden relative group"
    >
      <ScreenCanvasView
        screens={targetScreens.length > 0 ? targetScreens : mappingState.screens.slice(0, 1)}
        mixer={mixerRef.current}
        assets={assets}
        renderTick={renderTick}
        combinedSpan={isCombined}
        showWallBackdrop={false}
        maxWidth={2560}
        className="w-full h-full max-w-full max-h-full"
      />

      {/* Minimal hover-only projector bar */}
      <div className="absolute top-4 left-4 right-4 flex items-center justify-between opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
        <Link
          to={`/project/${id}/projector`}
          className="pointer-events-auto px-3 py-1.5 rounded-md bg-black/80 border border-zinc-800 text-xs text-zinc-200 hover:text-white flex items-center gap-1.5"
        >
          <ArrowLeft size={13} />
          Studio
        </Link>
        <div className="pointer-events-auto flex items-center gap-2 bg-black/80 border border-zinc-800 rounded-md p-1">
          <button
            onClick={() => setLocalTestCard((v) => !v)}
            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 ${
              localTestCard
                ? "bg-amber-500/20 text-amber-300"
                : "text-zinc-300 hover:bg-zinc-800"
            }`}
          >
            <Grid3X3 size={12} />
            Test Card
          </button>
          <button
            onClick={toggleFs}
            className="px-2.5 py-1 rounded text-xs font-semibold bg-zinc-100 text-zinc-950 hover:bg-white flex items-center gap-1.5"
          >
            <Maximize2 size={12} />
            Fullscreen
          </button>
        </div>
      </div>
    </div>
  );
}
