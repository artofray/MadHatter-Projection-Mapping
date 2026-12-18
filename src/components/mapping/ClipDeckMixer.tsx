import React, { useState, useRef } from "react";
import {
  Plus,
  Trash2,
  Play,
  Square,
  Upload,
  Sparkles,
  Sliders,
  RotateCcw,
  Film,
  Image as ImageIcon,
  Grid3X3,
  Waves,
  Hexagon,
  Columns3,
  Palette,
  X,
} from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import { Asset } from "../../lib/db";
import {
  BlendMode,
  ClipSlot,
  CompositionLayer,
  GeneratorKind,
  MappingProjectState,
} from "../../lib/mappingTypes";

interface ClipDeckMixerProps {
  state: MappingProjectState;
  assets: Asset[];
  onChange: (updater: (prev: MappingProjectState) => MappingProjectState) => void;
  onUploadMedia: (file: File) => Promise<Asset | null>;
}

const BLEND_MODES: { value: BlendMode; label: string }[] = [
  { value: "normal", label: "Alpha" },
  { value: "add", label: "Add" },
  { value: "screen", label: "Screen" },
  { value: "multiply", label: "Multiply" },
  { value: "overlay", label: "Overlay" },
  { value: "difference", label: "Diff" },
];

const GENERATORS: {
  kind: GeneratorKind;
  name: string;
  desc: string;
  icon: React.ReactNode;
}[] = [
  {
    kind: "testcard",
    name: "Test Card 16:9",
    desc: "Alignment & geometry calibration",
    icon: <Grid3X3 size={15} />,
  },
  {
    kind: "mural-grid",
    name: "Mural Trace Grid",
    desc: "Labeled A1–H12 chalk transfer grid",
    icon: <Grid3X3 size={15} />,
  },
  {
    kind: "plasma",
    name: "Plasma Field",
    desc: "BPM-reactive flowing light wash",
    icon: <Waves size={15} />,
  },
  {
    kind: "tunnel",
    name: "Geometric Tunnel",
    desc: "Rotating hexagonal depth rings",
    icon: <Hexagon size={15} />,
  },
  {
    kind: "stripes",
    name: "Kinetic Stripes",
    desc: "Architectural scanline bars",
    icon: <Columns3 size={15} />,
  },
  {
    kind: "grid-pulse",
    name: "Pulse Matrix",
    desc: "Beat-synced pixel facade tiles",
    icon: <Sparkles size={15} />,
  },
  {
    kind: "solid",
    name: "Solid Color Wash",
    desc: "Pure tint or flood lighting layer",
    icon: <Palette size={15} />,
  },
];

export const ClipDeckMixer: React.FC<ClipDeckMixerProps> = ({
  state,
  assets,
  onChange,
  onUploadMedia,
}) => {
  const [selectedLayerId, setSelectedLayerId] = useState<string>(
    state.layers[0]?.id ?? "",
  );
  const [pickerTarget, setPickerTarget] = useState<{
    layerId: string;
    colIdx: number;
  } | null>(null);
  const [solidColor, setSolidColor] = useState("#10b981");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedLayer =
    state.layers.find((l) => l.id === selectedLayerId) ?? state.layers[0];
  const mediaAssets = assets.filter(
    (a) => a.type === "image" || a.type === "video",
  );

  const updateLayer = (
    layerId: string,
    patch: Partial<CompositionLayer>,
  ) => {
    onChange((prev) => ({
      ...prev,
      layers: prev.layers.map((l) =>
        l.id === layerId ? { ...l, ...patch } : l,
      ),
    }));
  };

  const triggerColumn = (colIdx: number) => {
    onChange((prev) => ({
      ...prev,
      activeColumn: colIdx,
      layers: prev.layers.map((l) => ({
        ...l,
        activeClipId: l.clips[colIdx]?.id ?? null,
      })),
    }));
  };

  const triggerClip = (layerId: string, clip: ClipSlot) => {
    setSelectedLayerId(layerId);
    onChange((prev) => ({
      ...prev,
      activeColumn: null,
      layers: prev.layers.map((l) =>
        l.id === layerId
          ? { ...l, activeClipId: l.activeClipId === clip.id ? null : clip.id }
          : l,
      ),
    }));
  };

  const assignClipToSlot = (
    layerId: string,
    colIdx: number,
    clip: ClipSlot | null,
    autoPlay = true,
  ) => {
    onChange((prev) => ({
      ...prev,
      layers: prev.layers.map((l) => {
        if (l.id !== layerId) return l;
        const nextClips = [...l.clips];
        nextClips[colIdx] = clip;
        return {
          ...l,
          clips: nextClips,
          activeClipId:
            autoPlay && clip
              ? clip.id
              : clip === null && l.activeClipId === l.clips[colIdx]?.id
                ? null
                : l.activeClipId,
        };
      }),
    }));
    setPickerTarget(null);
  };

  const addLayer = () => {
    const newLayer: CompositionLayer = {
      id: uuidv4(),
      name: `Layer ${state.layers.length + 1}`,
      opacity: 0.85,
      blendMode: "add",
      muted: false,
      solo: false,
      activeClipId: null,
      clips: Array(state.columnCount).fill(null),
      scale: 1,
      posX: 0,
      posY: 0,
      rotation: 0,
      brightness: 1,
      contrast: 1,
      hueRotate: 0,
    };
    onChange((prev) => ({
      ...prev,
      layers: [...prev.layers, newLayer],
    }));
    setSelectedLayerId(newLayer.id);
  };

  const removeLayer = (layerId: string) => {
    if (state.layers.length <= 1) return;
    onChange((prev) => ({
      ...prev,
      layers: prev.layers.filter((l) => l.id !== layerId),
    }));
  };

  const handleQuickUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !pickerTarget) return;
    const uploaded = await onUploadMedia(file);
    if (uploaded) {
      assignClipToSlot(pickerTarget.layerId, pickerTarget.colIdx, {
        id: uuidv4(),
        name: file.name.replace(/\.[^/.]+$/, "").slice(0, 22),
        sourceType: "asset",
        assetId: uploaded.id,
        speed: 1,
        bpmSync: false,
      });
    }
    e.target.value = "";
  };

  const activeClipForSelectedLayer = selectedLayer?.clips.find(
    (c) => c?.id === selectedLayer.activeClipId,
  );

  const updateActiveClipSpeed = (speed: number) => {
    if (!selectedLayer || !activeClipForSelectedLayer) return;
    onChange((prev) => ({
      ...prev,
      layers: prev.layers.map((l) => {
        if (l.id !== selectedLayer.id) return l;
        return {
          ...l,
          clips: l.clips.map((c) =>
            c && c.id === activeClipForSelectedLayer.id ? { ...c, speed } : c,
          ),
        };
      }),
    }));
  };

  // Display top-most layer first like Resolume Arena (Layer N at top -> Layer 1 at bottom)
  const displayLayers = [...state.layers].reverse();

  return (
    <div className="flex flex-col h-full bg-[#111419] border border-zinc-800/90 rounded-lg overflow-hidden">
      {/* Top Deck Bar + Column Triggers */}
      <div className="grid grid-cols-[260px_1fr] border-b border-zinc-800 bg-[#151921]">
        <div className="px-3 py-2 flex items-center justify-between border-r border-zinc-800">
          <span className="text-xs font-semibold text-zinc-300 tracking-wide">
            Composition Deck
          </span>
          <button
            onClick={addLayer}
            className="px-2 py-1 text-xs font-medium text-emerald-400 hover:bg-emerald-500/10 rounded transition-colors flex items-center gap-1 whitespace-nowrap"
          >
            <Plus size={13} />
            Layer
          </button>
        </div>

        <div
          className="grid gap-1 p-1.5"
          style={{
            gridTemplateColumns: `repeat(${state.columnCount}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: state.columnCount }).map((_, colIdx) => {
            const isColActive = state.activeColumn === colIdx;
            return (
              <button
                key={colIdx}
                onClick={() => triggerColumn(colIdx)}
                title={`Launch Column ${colIdx + 1}`}
                className={`py-1 px-2 rounded text-xs font-mono tabular-nums font-medium transition-colors flex items-center justify-center gap-1.5 border whitespace-nowrap ${
                  isColActive
                    ? "bg-emerald-600/20 border-emerald-500/70 text-emerald-300"
                    : "bg-[#0D1015] border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:border-zinc-700"
                }`}
              >
                <Play size={10} className="fill-current" />
                <span>{state.columnNames[colIdx] ?? `Col ${colIdx + 1}`}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Layer Rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/80">
        {displayLayers.map((layer) => {
          const isSelected = selectedLayer?.id === layer.id;
          return (
            <div
              key={layer.id}
              onClick={() => setSelectedLayerId(layer.id)}
              className={`grid grid-cols-[260px_1fr] transition-colors ${
                isSelected ? "bg-[#171C24]" : "bg-[#111419]"
              }`}
            >
              {/* Layer Control Strip */}
              <div className="p-2.5 border-r border-zinc-800 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-1.5">
                  <input
                    value={layer.name}
                    onChange={(e) =>
                      updateLayer(layer.id, { name: e.target.value })
                    }
                    className="bg-transparent text-xs font-semibold text-zinc-100 focus:outline-none focus:bg-zinc-900 px-1 py-0.5 rounded w-full truncate"
                  />
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLayer(layer.id, { activeClipId: null });
                      }}
                      title="Eject active clip"
                      className="w-6 h-6 rounded text-[11px] font-mono bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center"
                    >
                      <Square size={10} />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLayer(layer.id, { muted: !layer.muted });
                      }}
                      title="Bypass layer"
                      className={`w-6 h-6 rounded text-[11px] font-mono font-semibold border transition-colors ${
                        layer.muted
                          ? "bg-red-500/20 border-red-500/60 text-red-400"
                          : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-100"
                      }`}
                    >
                      B
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        updateLayer(layer.id, { solo: !layer.solo });
                      }}
                      title="Solo layer"
                      className={`w-6 h-6 rounded text-[11px] font-mono font-semibold border transition-colors ${
                        layer.solo
                          ? "bg-amber-500/20 border-amber-500/60 text-amber-400"
                          : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-100"
                      }`}
                    >
                      S
                    </button>
                    {state.layers.length > 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          removeLayer(layer.id);
                        }}
                        title="Remove layer"
                        className="w-6 h-6 rounded text-zinc-500 hover:text-red-400 flex items-center justify-center"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Blend mode & Opacity fader */}
                <div className="flex items-center gap-2">
                  <select
                    value={layer.blendMode}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      updateLayer(layer.id, {
                        blendMode: e.target.value as BlendMode,
                      })
                    }
                    className="bg-[#0B0D10] border border-zinc-800 rounded px-1.5 py-1 text-[11px] text-zinc-300 focus:outline-none focus:border-emerald-500"
                  >
                    {BLEND_MODES.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>

                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={layer.opacity}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      updateLayer(layer.id, {
                        opacity: parseFloat(e.target.value),
                      })
                    }
                    className="studio-slider flex-1"
                  />
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400 w-8 text-right">
                    {Math.round(layer.opacity * 100)}%
                  </span>
                </div>
              </div>

              {/* Clip Slots Grid */}
              <div
                className="grid gap-1.5 p-1.5 items-stretch"
                style={{
                  gridTemplateColumns: `repeat(${state.columnCount}, minmax(0, 1fr))`,
                }}
              >
                {Array.from({ length: state.columnCount }).map((_, colIdx) => {
                  const clip = layer.clips[colIdx];
                  const isActive =
                    clip !== null && layer.activeClipId === clip.id;
                  const linkedAsset =
                    clip?.sourceType === "asset"
                      ? assets.find((a) => a.id === clip.assetId)
                      : null;

                  if (!clip) {
                    return (
                      <button
                        key={colIdx}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPickerTarget({ layerId: layer.id, colIdx });
                        }}
                        className="h-[62px] rounded border border-dashed border-zinc-800/90 hover:border-zinc-600 bg-[#0B0D10]/70 hover:bg-[#13171F] flex flex-col items-center justify-center gap-1 text-zinc-600 hover:text-zinc-300 transition-colors"
                      >
                        <Plus size={14} />
                        <span className="text-[10px]">Assign</span>
                      </button>
                    );
                  }

                  return (
                    <div
                      key={colIdx}
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerClip(layer.id, clip);
                      }}
                      className={`group relative h-[62px] rounded overflow-hidden border cursor-pointer transition-all select-none ${
                        isActive
                          ? "border-emerald-400 ring-1 ring-emerald-500/40 bg-emerald-950/30"
                          : "border-zinc-800 hover:border-zinc-600 bg-[#0B0D10]"
                      }`}
                    >
                      {linkedAsset ? (
                        linkedAsset.type === "image" ? (
                          <img
                            src={linkedAsset.url}
                            alt={clip.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover opacity-80 group-hover:opacity-100"
                          />
                        ) : (
                          <video
                            src={linkedAsset.url}
                            muted
                            className="w-full h-full object-cover opacity-80"
                          />
                        )
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#141923] to-[#0B0D10] text-zinc-500">
                          {clip.generatorKind === "solid" ? (
                            <div
                              className="w-full h-full opacity-55"
                              style={{ backgroundColor: clip.color || "#10b981" }}
                            />
                          ) : (
                            <Sparkles
                              size={16}
                              className={
                                isActive ? "text-emerald-400" : "text-zinc-600"
                              }
                            />
                          )}
                        </div>
                      )}

                      {/* Scrim & clip title */}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-1.5 py-1 flex items-center justify-between gap-1">
                        <span className="text-[10px] font-medium text-zinc-100 truncate">
                          {clip.name}
                        </span>
                        {linkedAsset?.type === "video" && (
                          <Film size={10} className="text-amber-400 shrink-0" />
                        )}
                      </div>

                      {/* Slot Replace / Clear buttons on hover */}
                      <div className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setPickerTarget({ layerId: layer.id, colIdx });
                          }}
                          title="Replace clip"
                          className="p-1 bg-black/80 hover:bg-zinc-800 text-zinc-200 rounded"
                        >
                          <Sliders size={10} />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            assignClipToSlot(layer.id, colIdx, null, false);
                          }}
                          title="Clear slot"
                          className="p-1 bg-black/80 hover:bg-red-600 text-zinc-200 rounded"
                        >
                          <X size={10} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Layer Transform & Color Strip */}
      {selectedLayer && (
        <div className="border-t border-zinc-800 bg-[#0E1116] px-3 py-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-semibold text-zinc-200">
              {selectedLayer.name}
            </span>
            <button
              onClick={() =>
                updateLayer(selectedLayer.id, {
                  scale: 1,
                  posX: 0,
                  posY: 0,
                  rotation: 0,
                  brightness: 1,
                  contrast: 1,
                  hueRotate: 0,
                })
              }
              title="Reset layer transform & color"
              className="text-zinc-500 hover:text-zinc-200 p-1 rounded"
            >
              <RotateCcw size={12} />
            </button>
          </div>

          <label className="flex items-center gap-2 text-zinc-400">
            <span>Scale</span>
            <input
              type="range"
              min={0.25}
              max={2.5}
              step={0.05}
              value={selectedLayer.scale}
              onChange={(e) =>
                updateLayer(selectedLayer.id, {
                  scale: parseFloat(e.target.value),
                })
              }
              className="studio-slider w-20"
            />
            <span className="font-mono tabular-nums text-zinc-300 w-9">
              {selectedLayer.scale.toFixed(2)}x
            </span>
          </label>

          <label className="flex items-center gap-2 text-zinc-400">
            <span>Rot</span>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={selectedLayer.rotation}
              onChange={(e) =>
                updateLayer(selectedLayer.id, {
                  rotation: parseInt(e.target.value, 10),
                })
              }
              className="studio-slider w-20"
            />
            <span className="font-mono tabular-nums text-zinc-300 w-9">
              {selectedLayer.rotation}°
            </span>
          </label>

          <label className="flex items-center gap-2 text-zinc-400">
            <span>Hue</span>
            <input
              type="range"
              min={0}
              max={360}
              step={1}
              value={selectedLayer.hueRotate}
              onChange={(e) =>
                updateLayer(selectedLayer.id, {
                  hueRotate: parseInt(e.target.value, 10),
                })
              }
              className="studio-slider w-20"
            />
            <span className="font-mono tabular-nums text-zinc-300 w-8">
              {selectedLayer.hueRotate}°
            </span>
          </label>

          <label className="flex items-center gap-2 text-zinc-400">
            <span>Bright</span>
            <input
              type="range"
              min={0.2}
              max={2}
              step={0.05}
              value={selectedLayer.brightness}
              onChange={(e) =>
                updateLayer(selectedLayer.id, {
                  brightness: parseFloat(e.target.value),
                })
              }
              className="studio-slider w-16"
            />
          </label>

          {activeClipForSelectedLayer && (
            <label className="flex items-center gap-2 text-amber-400/90 ml-auto">
              <span>Clip Speed</span>
              <input
                type="range"
                min={0.25}
                max={2.5}
                step={0.05}
                value={activeClipForSelectedLayer.speed}
                onChange={(e) =>
                  updateActiveClipSpeed(parseFloat(e.target.value))
                }
                className="studio-slider studio-slider-amber w-20"
              />
              <span className="font-mono tabular-nums w-9">
                {activeClipForSelectedLayer.speed.toFixed(2)}x
              </span>
            </label>
          )}
        </div>
      )}

      {/* Clip Assignment Modal */}
      {pickerTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPickerTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-[#13171E] border border-zinc-800 rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Assign Media or Live Source
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Load AI-generated artwork, local video loops, or real-time
                  generators into Column {pickerTarget.colIdx + 1}.
                </p>
              </div>
              <button
                onClick={() => setPickerTarget(null)}
                className="p-1.5 text-zinc-400 hover:text-zinc-100 rounded-lg hover:bg-zinc-800"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto">
              {/* Project Media Assets */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold text-zinc-300">
                    Project Artwork & Videos ({mediaAssets.length})
                  </span>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1 text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-md flex items-center gap-1.5"
                  >
                    <Upload size={13} />
                    Upload Image / Video
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,video/*"
                    onChange={handleQuickUpload}
                    className="hidden"
                  />
                </div>

                {mediaAssets.length === 0 ? (
                  <div className="p-4 rounded-lg border border-dashed border-zinc-800 text-center text-xs text-zinc-500">
                    No generated artwork or uploaded videos yet. Upload a clip
                    above or select a live procedural source below.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {mediaAssets.map((asset) => (
                      <button
                        key={asset.id}
                        onClick={() =>
                          assignClipToSlot(
                            pickerTarget.layerId,
                            pickerTarget.colIdx,
                            {
                              id: uuidv4(),
                              name:
                                asset.prompt?.slice(0, 22) ||
                                (asset.type === "video"
                                  ? "Video Clip"
                                  : "Artwork"),
                              sourceType: "asset",
                              assetId: asset.id,
                              speed: 1,
                              bpmSync: false,
                            },
                          )
                        }
                        className="group relative aspect-video rounded-lg overflow-hidden border border-zinc-800 hover:border-emerald-500 bg-black text-left"
                      >
                        {asset.type === "image" ? (
                          <img
                            src={asset.url}
                            alt={asset.prompt || "Artwork"}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <video
                            src={asset.url}
                            muted
                            className="w-full h-full object-cover"
                          />
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-1.5 flex items-center gap-1">
                          {asset.type === "video" ? (
                            <Film size={11} className="text-amber-400 shrink-0" />
                          ) : (
                            <ImageIcon
                              size={11}
                              className="text-emerald-400 shrink-0"
                            />
                          )}
                          <span className="text-[11px] text-zinc-100 truncate">
                            {asset.prompt || "Media"}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Procedural Generators */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold text-zinc-300">
                    Live Procedural Sources & Test Cards
                  </span>
                  <label className="flex items-center gap-2 text-xs text-zinc-400">
                    <span>Solid Color</span>
                    <input
                      type="color"
                      value={solidColor}
                      onChange={(e) => setSolidColor(e.target.value)}
                      className="w-6 h-5 rounded bg-transparent border border-zinc-700 cursor-pointer"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {GENERATORS.map((gen) => (
                    <button
                      key={gen.kind}
                      onClick={() =>
                        assignClipToSlot(
                          pickerTarget.layerId,
                          pickerTarget.colIdx,
                          {
                            id: uuidv4(),
                            name: gen.name,
                            sourceType: "generator",
                            generatorKind: gen.kind,
                            color:
                              gen.kind === "solid" ? solidColor : undefined,
                            speed: 1,
                            bpmSync: true,
                          },
                        )
                      }
                      className="p-3 rounded-lg border border-zinc-800 hover:border-emerald-500/70 bg-[#0D1015] hover:bg-[#141923] text-left transition-colors"
                    >
                      <div className="flex items-center gap-2 text-emerald-400 mb-1">
                        {gen.icon}
                        <span className="text-xs font-semibold text-zinc-100">
                          {gen.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 leading-snug">
                        {gen.desc}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
