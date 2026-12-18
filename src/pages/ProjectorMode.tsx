import React, { useState, useEffect, useRef, useCallback } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Layers,
  Sliders,
  Monitor,
  Maximize2,
  Minimize2,
  Power,
  Sparkles,
  Grid3X3,
  Check,
  ExternalLink,
  Activity,
} from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import { db, Asset, Project } from "../lib/db";
import { MappingProjectState } from "../lib/mappingTypes";
import { CompositionMixer, MediaCache } from "../lib/mappingEngine";
import { createMappingSyncChannel } from "../lib/outputSync";
import { ClipDeckMixer } from "../components/mapping/ClipDeckMixer";
import { AdvancedOutputEditor } from "../components/mapping/AdvancedOutputEditor";
import { ScreenCanvasView } from "../components/mapping/ScreenCanvasView";

type StudioTab = "deck" | "output" | "stage";

export default function ProjectorMode() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [project, setProject] = useState<Project | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [mappingState, setMappingState] = useState<MappingProjectState | null>(
    null,
  );
  const [activeTab, setActiveTab] = useState<StudioTab>("deck");
  const [renderTick, setRenderTick] = useState(0);

  // Fullscreen projector output state ('all' = combined multi-screen span, or a screenId)
  const [fullscreenTarget, setFullscreenTarget] = useState<string | null>(null);
  const [copiedSpanLink, setCopiedSpanLink] = useState(false);

  const mixerRef = useRef<CompositionMixer>(new CompositionMixer(1280, 720));
  const mediaCacheRef = useRef<MediaCache>(new MediaCache());
  const stateRef = useRef<MappingProjectState | null>(null);
  const compPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fullscreenContainerRef = useRef<HTMLDivElement | null>(null);
  const senderIdRef = useRef<string>(uuidv4());
  const syncChannelRef = useRef<ReturnType<
    typeof createMappingSyncChannel
  > | null>(null);
  const tapTimesRef = useRef<number[]>([]);
  const saveTimerRef = useRef<number | null>(null);

  // Load project, assets, and persistent mapping state
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      const projects = await db.getProjects();
      const found = projects.find((p) => p.id === id);
      if (!found) {
        navigate("/");
        return;
      }
      const projectAssets = await db.getAssets(id);
      const savedMapping = await db.getMappingState(
        id,
        projectAssets,
        found.defaultRigPreset,
      );
      if (cancelled) return;
      setProject(found);
      setAssets(projectAssets);
      mediaCacheRef.current.syncAssets(projectAssets);
      setMappingState(savedMapping);
      stateRef.current = savedMapping;
    })();

    return () => {
      cancelled = true;
    };
  }, [id, navigate]);

  // Dispose media elements on unmount
  useEffect(() => {
    const cache = mediaCacheRef.current;
    return () => {
      cache.dispose();
    };
  }, []);

  // Setup BroadcastChannel so external projector windows live-sync
  useEffect(() => {
    if (!id) return;
    const channel = createMappingSyncChannel(
      id,
      senderIdRef.current,
      (incoming) => {
        setMappingState(incoming);
        stateRef.current = incoming;
      },
      () => {
        if (stateRef.current) {
          channel.broadcastState(stateRef.current);
        }
      },
    );
    syncChannelRef.current = channel;
    return () => {
      channel.close();
      syncChannelRef.current = null;
    };
  }, [id]);

  // Unified state mutation handler with debounced IndexedDB persistence & instant BroadcastChannel sync
  const updateMappingState = useCallback(
    (updater: (prev: MappingProjectState) => MappingProjectState) => {
      setMappingState((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        stateRef.current = next;
        syncChannelRef.current?.broadcastState(next);

        if (saveTimerRef.current) {
          window.clearTimeout(saveTimerRef.current);
        }
        saveTimerRef.current = window.setTimeout(() => {
          db.saveMappingState(next);
        }, 250);

        return next;
      });
    },
    [],
  );

  // 60FPS Live Compositing Loop
  useEffect(() => {
    let rafId = 0;
    const startTime = performance.now();

    const loop = (now: number) => {
      const current = stateRef.current;
      if (current) {
        const elapsedSec = (now - startTime) / 1000;
        mixerRef.current.render(current, mediaCacheRef.current, elapsedSec, 1280);

        // Blit live composition preview monitor if visible
        const preview = compPreviewCanvasRef.current;
        if (preview) {
          const src = mixerRef.current.compCanvas;
          if (preview.width !== src.width || preview.height !== src.height) {
            preview.width = src.width;
            preview.height = src.height;
          }
          const ctx = preview.getContext("2d");
          if (ctx) {
            ctx.clearRect(0, 0, preview.width, preview.height);
            ctx.drawImage(src, 0, 0);
          }
        }
        setRenderTick((t) => (t + 1) % 1000000);
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setFullscreenTarget(null);
      }
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Keyboard shortcut: 'B' toggles Master Blackout (outside inputs)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)
      ) {
        return;
      }
      if (e.key.toLowerCase() === "b") {
        updateMappingState((prev) => ({ ...prev, blackout: !prev.blackout }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [updateMappingState]);

  const enterFullscreenOutput = (target: string) => {
    setFullscreenTarget(target);
    window.setTimeout(() => {
      fullscreenContainerRef.current?.requestFullscreen?.().catch(() => {
        // Stay in full-viewport overlay fallback if browser blocks native fullscreen
      });
    }, 30);
  };

  const exitFullscreenOutput = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setFullscreenTarget(null);
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const taps = tapTimesRef.current.filter((t) => now - t < 2500);
    taps.push(now);
    tapTimesRef.current = taps;
    if (taps.length >= 2) {
      let sum = 0;
      for (let i = 1; i < taps.length; i++) {
        sum += taps[i] - taps[i - 1];
      }
      const avgMs = sum / (taps.length - 1);
      const bpm = Math.max(40, Math.min(220, Math.round(60000 / avgMs)));
      updateMappingState((prev) => ({ ...prev, bpm }));
    }
  };

  const handleUploadMedia = async (file: File): Promise<Asset | null> => {
    if (!id) return null;
    const isVideo = file.type.startsWith("video/");
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.readAsDataURL(file);
    });
    const created = await db.addAsset(
      id,
      isVideo ? "video" : "image",
      dataUrl,
      file.name.replace(/\.[^/.]+$/, ""),
    );
    const refreshed = await db.getAssets(id);
    setAssets(refreshed);
    mediaCacheRef.current.syncAssets(refreshed);
    return created;
  };

  const handleUploadWall = async (file: File): Promise<Asset | null> => {
    if (!id) return null;
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.readAsDataURL(file);
    });
    const created = await db.addAsset(
      id,
      "wall",
      dataUrl,
      file.name.replace(/\.[^/.]+$/, ""),
    );
    const refreshed = await db.getAssets(id);
    setAssets(refreshed);
    mediaCacheRef.current.syncAssets(refreshed);
    return created;
  };

  const copySpanOutputUrl = () => {
    if (!id) return;
    const url = `${window.location.origin}/project/${id}/output/all`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedSpanLink(true);
    setTimeout(() => setCopiedSpanLink(false), 2000);
  };

  if (!project || !mappingState) {
    return (
      <div className="h-screen bg-[#0B0D10] flex items-center justify-center text-zinc-500 text-sm">
        Initializing projection mapping engine...
      </div>
    );
  }

  const fullscreenScreens =
    fullscreenTarget === "all"
      ? mappingState.screens
      : mappingState.screens.filter((s) => s.id === fullscreenTarget);

  return (
    <div className="h-screen bg-[#0B0D10] text-zinc-100 flex flex-col overflow-hidden">
      {/* Top Bar (3-zone Studio Header) */}
      <header className="h-13 px-4 border-b border-zinc-800/90 bg-[#101318] flex items-center justify-between gap-6 shrink-0">
        {/* Zone 1: Back + Project Breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={`/project/${project.id}`}
            className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors shrink-0"
            title="Back to project"
          >
            <ArrowLeft size={18} />
          </Link>
          <div className="flex items-center gap-2 text-sm min-w-0">
            <Link
              to="/"
              className="font-semibold text-zinc-400 hover:text-zinc-100 whitespace-nowrap"
            >
              AIMuse
            </Link>
            <span className="text-zinc-600">/</span>
            <span className="font-semibold text-zinc-100 truncate">
              {project.name}
            </span>
          </div>
        </div>

        {/* Zone 2: Clean Workspace Navigation */}
        <nav className="flex items-center gap-1 p-1 bg-[#0B0D10] border border-zinc-800 rounded-lg shrink-0">
          <button
            onClick={() => setActiveTab("deck")}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === "deck"
                ? "bg-zinc-800 text-zinc-100"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Layers size={13} />
            Composition Deck
          </button>
          <button
            onClick={() => setActiveTab("output")}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === "output"
                ? "bg-zinc-800 text-zinc-100"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Sliders size={13} />
            Advanced Output
          </button>
          <button
            onClick={() => setActiveTab("stage")}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === "stage"
                ? "bg-zinc-800 text-zinc-100"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Monitor size={13} />
            Multi-Screen Stage
          </button>
        </nav>

        {/* Zone 3: Primary Action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            to={`/project/${project.id}/generate`}
            className="text-xs font-medium text-zinc-300 hover:text-white px-2.5 py-1.5 rounded-md hover:bg-zinc-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Sparkles size={13} className="text-emerald-400" />
            AI Studio
          </Link>
          <button
            onClick={() => enterFullscreenOutput("all")}
            className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Maximize2 size={13} />
            Project Output
          </button>
        </div>
      </header>

      {/* Master Control Strip (BPM, Master Fader, Blackout, Comp Resolution) */}
      <div className="px-4 py-2 border-b border-zinc-800/80 bg-[#0D1015] flex flex-wrap items-center justify-between gap-4 shrink-0 text-xs">
        <div className="flex items-center gap-4">
          <button
            onClick={() =>
              updateMappingState((prev) => ({
                ...prev,
                blackout: !prev.blackout,
              }))
            }
            className={`px-2.5 py-1 rounded font-semibold border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              mappingState.blackout
                ? "bg-red-600 border-red-500 text-white"
                : "bg-[#141820] border-zinc-800 text-zinc-300 hover:border-zinc-700"
            }`}
          >
            <Power size={12} />
            {mappingState.blackout ? "Blackout Active" : "Blackout (B)"}
          </button>

          <div className="flex items-center gap-2">
            <span className="text-zinc-400">Master</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={mappingState.masterOpacity}
              onChange={(e) =>
                updateMappingState((prev) => ({
                  ...prev,
                  masterOpacity: parseFloat(e.target.value),
                }))
              }
              className="studio-slider w-28"
            />
            <span className="font-mono tabular-nums text-zinc-300 w-9">
              {Math.round(mappingState.masterOpacity * 100)}%
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Activity size={13} className="text-amber-400" />
            <span className="font-mono tabular-nums text-zinc-200 font-medium">
              {mappingState.bpm} BPM
            </span>
            <input
              type="range"
              min={40}
              max={200}
              step={1}
              value={mappingState.bpm}
              onChange={(e) =>
                updateMappingState((prev) => ({
                  ...prev,
                  bpm: parseInt(e.target.value, 10),
                }))
              }
              className="studio-slider studio-slider-amber w-20"
            />
            <button
              onClick={handleTapTempo}
              className="px-2 py-0.5 rounded bg-[#141820] hover:bg-zinc-800 border border-zinc-800 text-zinc-300 font-medium transition-colors"
            >
              Tap
            </button>
          </div>

          <span className="text-zinc-600 hidden sm:inline">|</span>

          <span className="text-zinc-400 font-mono tabular-nums hidden sm:inline">
            Comp {mappingState.compositionWidth}×{mappingState.compositionHeight}{" "}
            · {mappingState.screens.filter((s) => s.enabled).length}/
            {mappingState.screens.length} Projectors
          </span>
        </div>
      </div>

      {/* Main Workspace Viewport */}
      <main className="flex-1 p-3 flex flex-col gap-3 min-h-0 overflow-hidden">
        {activeTab === "deck" && (
          <>
            {/* Top: Resolume Clip Deck & Layer Mixer */}
            <div className="flex-1 min-h-[260px] overflow-hidden">
              <ClipDeckMixer
                state={mappingState}
                assets={assets}
                onChange={updateMappingState}
                onUploadMedia={handleUploadMedia}
              />
            </div>

            {/* Bottom: Live Composition Monitor + Multi-Projector Output Thumbnails */}
            <div className="h-[250px] shrink-0 grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-3">
              {/* Composition Monitor */}
              <div className="bg-[#111419] border border-zinc-800/90 rounded-lg flex flex-col overflow-hidden">
                <div className="px-3 py-1.5 border-b border-zinc-800 flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-300">
                    Composition Monitor
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-zinc-500">
                    {mappingState.compositionWidth}×
                    {mappingState.compositionHeight}
                  </span>
                </div>
                <div className="flex-1 bg-black flex items-center justify-center p-2 overflow-hidden">
                  <canvas
                    ref={compPreviewCanvasRef}
                    className="max-w-full max-h-full object-contain border border-zinc-800/80"
                  />
                </div>
              </div>

              {/* Active Projectors / Screens Strip */}
              <div className="bg-[#111419] border border-zinc-800/90 rounded-lg flex flex-col overflow-hidden">
                <div className="px-3 py-1.5 border-b border-zinc-800 flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-300">
                    Mapped Projector Outputs ({mappingState.screens.length})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setActiveTab("output")}
                      className="text-emerald-400 hover:text-emerald-300 font-medium"
                    >
                      Edit Slices & Edge Blend →
                    </button>
                  </div>
                </div>
                <div className="flex-1 p-2.5 overflow-x-auto flex items-stretch gap-3">
                  {mappingState.screens.map((screen) => (
                    <div
                      key={screen.id}
                      onClick={() => {
                        updateMappingState((prev) => ({
                          ...prev,
                          selectedScreenId: screen.id,
                          selectedSliceId: screen.slices[0]?.id ?? null,
                        }));
                        setActiveTab("output");
                      }}
                      className="w-[290px] shrink-0 bg-[#0B0D10] border border-zinc-800 hover:border-emerald-500/60 rounded-md overflow-hidden flex flex-col cursor-pointer transition-colors"
                    >
                      <div className="flex-1 bg-black flex items-center justify-center overflow-hidden p-1">
                        <ScreenCanvasView
                          screens={[screen]}
                          mixer={mixerRef.current}
                          assets={assets}
                          renderTick={renderTick}
                          maxWidth={480}
                          className="w-full max-h-full"
                        />
                      </div>
                      <div className="px-2.5 py-1.5 border-t border-zinc-800/90 flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-zinc-200 truncate">
                          {screen.name}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              updateMappingState((prev) => ({
                                ...prev,
                                screens: prev.screens.map((s) =>
                                  s.id === screen.id
                                    ? { ...s, testPattern: !s.testPattern }
                                    : s,
                                ),
                              }));
                            }}
                            title="Toggle test card"
                            className={`p-1 rounded ${
                              screen.testPattern
                                ? "bg-amber-500/20 text-amber-300"
                                : "text-zinc-500 hover:text-zinc-200"
                            }`}
                          >
                            <Grid3X3 size={12} />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              enterFullscreenOutput(screen.id);
                            }}
                            title="Fullscreen solo output"
                            className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800"
                          >
                            <Maximize2 size={12} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {activeTab === "output" && (
          <AdvancedOutputEditor
            projectId={project.id}
            state={mappingState}
            assets={assets}
            mixer={mixerRef.current}
            renderTick={renderTick}
            onChange={updateMappingState}
            onFullscreenScreen={enterFullscreenOutput}
            onUploadWall={handleUploadWall}
          />
        )}

        {activeTab === "stage" && (
          <div className="flex-1 flex flex-col gap-3 min-h-0 overflow-y-auto">
            {/* Combined Multi-Projector Panoramic Output */}
            <div className="bg-[#111419] border border-zinc-800/90 rounded-lg overflow-hidden flex flex-col">
              <div className="px-4 py-2.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-100">
                    Combined Multi-Projector Span Output
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Send fullscreen to an extended multi-display GPU or video
                    wall controller (Datapath / Matrox), or open synced URLs per
                    projector.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={copySpanOutputUrl}
                    className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#0B0D10] hover:bg-zinc-800 border border-zinc-800 text-zinc-200 flex items-center gap-1.5"
                  >
                    {copiedSpanLink ? (
                      <Check size={13} className="text-emerald-400" />
                    ) : (
                      <ExternalLink size={13} />
                    )}
                    {copiedSpanLink ? "Copied Span URL" : "Copy Synced URL"}
                  </button>
                  <button
                    onClick={() => enterFullscreenOutput("all")}
                    className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5"
                  >
                    <Maximize2 size={13} />
                    Fullscreen Combined Span
                  </button>
                </div>
              </div>

              <div className="p-4 bg-black flex items-center justify-center min-h-[260px]">
                <ScreenCanvasView
                  screens={mappingState.screens}
                  mixer={mixerRef.current}
                  assets={assets}
                  renderTick={renderTick}
                  combinedSpan
                  showWallBackdrop={false}
                  maxWidth={1600}
                  className="w-full max-h-[380px] border border-zinc-800"
                />
              </div>
            </div>

            {/* Individual Projector Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {mappingState.screens.map((screen) => (
                <div
                  key={screen.id}
                  className="bg-[#111419] border border-zinc-800/90 rounded-lg overflow-hidden flex flex-col"
                >
                  <div className="px-3.5 py-2 border-b border-zinc-800 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">
                        {screen.name}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-zinc-500">
                        {screen.width}×{screen.height} · {screen.slices.length}{" "}
                        slice{screen.slices.length === 1 ? "" : "s"}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() =>
                          updateMappingState((prev) => ({
                            ...prev,
                            screens: prev.screens.map((s) =>
                              s.id === screen.id
                                ? { ...s, testPattern: !s.testPattern }
                                : s,
                            ),
                          }))
                        }
                        className={`px-2 py-1 rounded text-[11px] font-medium border ${
                          screen.testPattern
                            ? "bg-amber-500/20 border-amber-500/60 text-amber-300"
                            : "bg-[#0B0D10] border-zinc-800 text-zinc-400 hover:text-zinc-100"
                        }`}
                      >
                        Test Card
                      </button>
                      <button
                        onClick={() => enterFullscreenOutput(screen.id)}
                        className="px-2.5 py-1 rounded text-[11px] font-semibold bg-zinc-100 hover:bg-white text-zinc-950 flex items-center gap-1"
                      >
                        <Maximize2 size={11} />
                        Solo Output
                      </button>
                    </div>
                  </div>
                  <div className="p-2.5 bg-black flex items-center justify-center">
                    <ScreenCanvasView
                      screens={[screen]}
                      mixer={mixerRef.current}
                      assets={assets}
                      renderTick={renderTick}
                      maxWidth={640}
                      className="w-full"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Borderless Fullscreen Projector Output Overlay */}
      {fullscreenTarget && (
        <div
          ref={fullscreenContainerRef}
          className="fixed inset-0 z-[100] bg-black flex items-center justify-center group"
        >
          <ScreenCanvasView
            screens={fullscreenScreens}
            mixer={mixerRef.current}
            assets={assets}
            renderTick={renderTick}
            combinedSpan={fullscreenTarget === "all"}
            showWallBackdrop={false}
            maxWidth={2560}
            className="w-full h-full max-w-full max-h-full"
          />

          <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-2 bg-black/80 backdrop-blur-md border border-zinc-800 rounded-lg p-1.5">
            <button
              onClick={() =>
                updateMappingState((prev) => ({
                  ...prev,
                  blackout: !prev.blackout,
                }))
              }
              className={`px-3 py-1.5 rounded text-xs font-medium ${
                mappingState.blackout
                  ? "bg-red-600 text-white"
                  : "bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
              }`}
            >
              {mappingState.blackout ? "Un-Blackout" : "Blackout"}
            </button>
            <button
              onClick={exitFullscreenOutput}
              className="px-3 py-1.5 rounded text-xs font-medium bg-zinc-100 text-zinc-950 hover:bg-white flex items-center gap-1.5"
            >
              <Minimize2 size={14} />
              Exit Output
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
