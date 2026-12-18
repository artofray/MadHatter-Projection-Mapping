import React, { useState, useEffect, useRef } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Plus,
  Image as ImageIcon,
  Video,
  Layers,
  Trash2,
  Upload,
  Monitor,
  Send,
  Check,
  X,
} from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import { db, Project, Asset } from "../lib/db";

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [project, setProject] = useState<Project | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const wallFileInputRef = useRef<HTMLInputElement>(null);
  const mediaFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (id) {
      loadProject(id);
    }
  }, [id]);

  const loadProject = async (projectId: string) => {
    const p = await db.getProjects();
    const found = p.find((proj) => proj.id === projectId);
    if (found) {
      setProject(found);
      const a = await db.getAssets(projectId);
      setAssets(a);
    } else {
      navigate("/");
    }
  };

  const handleConfirmDeleteAsset = async (assetId: string) => {
    await db.deleteAsset(assetId);
    setConfirmDeleteId(null);
    if (id) loadProject(id);
  };

  const handleUploadWall = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !id) return;

    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64 = reader.result as string;
      await db.addAsset(id, "wall", base64, file.name.replace(/\.[^/.]+$/, ""));
      loadProject(id);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleUploadMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    const isVideo = file.type.startsWith("video/");
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64 = reader.result as string;
      await db.addAsset(
        id,
        isVideo ? "video" : "image",
        base64,
        file.name.replace(/\.[^/.]+$/, ""),
      );
      loadProject(id);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSendToDeck = async (asset: Asset) => {
    if (!id || !project) return;
    const mapping = await db.getMappingState(
      id,
      assets,
      project.defaultRigPreset,
    );
    const layer = mapping.layers[0];
    if (layer) {
      const existingSlot = layer.clips.find(
        (c) => c?.sourceType === "asset" && c.assetId === asset.id,
      );
      if (existingSlot) {
        layer.activeClipId = existingSlot.id;
      } else {
        const emptyIdx = layer.clips.findIndex((c) => c === null);
        const targetIdx = emptyIdx !== -1 ? emptyIdx : 0;
        const newClip = {
          id: uuidv4(),
          name:
            asset.prompt?.slice(0, 22) ||
            (asset.type === "video" ? "Video Clip" : "Artwork"),
          sourceType: "asset" as const,
          assetId: asset.id,
          speed: 1,
          bpmSync: false,
        };
        layer.clips[targetIdx] = newClip;
        layer.activeClipId = newClip.id;
      }
      await db.saveMappingState(mapping);
    }
    navigate(`/project/${id}/projector`);
  };

  if (!project) {
    return (
      <div className="min-h-screen bg-[#0B0D10] flex items-center justify-center text-zinc-500 text-sm">
        Loading project...
      </div>
    );
  }

  const generatedAssets = assets.filter(
    (a) => a.type === "image" || a.type === "video",
  );
  const wallAssets = assets.filter((a) => a.type === "wall");

  return (
    <div className="min-h-screen bg-[#0B0D10] text-zinc-100">
      {/* 3-Zone Top Bar */}
      <header className="border-b border-zinc-800/80 bg-[#101318]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to="/"
              className="p-1.5 hover:bg-zinc-800 rounded-md text-zinc-400 hover:text-zinc-100 transition-colors shrink-0"
            >
              <ArrowLeft size={18} />
            </Link>
            <span className="text-base font-semibold text-zinc-100 truncate">
              {project.name}
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm text-zinc-400">
            <Link
              to={`/project/${project.id}/generate`}
              className="hover:text-zinc-100 transition-colors whitespace-nowrap"
            >
              AI Studio
            </Link>
            <Link
              to={`/project/${project.id}/projector`}
              className="hover:text-zinc-100 transition-colors whitespace-nowrap"
            >
              Mapping & Multi-Projector
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to={`/project/${project.id}/projector`}
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Monitor size={16} />
              Open Mapping Studio
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* Artwork & Video Library */}
          <div className="lg:col-span-3 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-zinc-100 flex items-center gap-2">
                  <ImageIcon size={18} className="text-emerald-400" />
                  Artwork & Video Clips ({generatedAssets.length})
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Generate new concepts with AI or import local images and video
                  loops to trigger in your Projection Mapping Deck.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => mediaFileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[#111419] hover:bg-zinc-800 border border-zinc-800 text-zinc-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Upload size={14} />
                  Upload Media
                </button>
                <input
                  type="file"
                  ref={mediaFileInputRef}
                  onChange={handleUploadMedia}
                  accept="image/*,video/*"
                  className="hidden"
                />
                <Link
                  to={`/project/${project.id}/generate`}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-zinc-100 hover:bg-white text-zinc-950 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Plus size={14} />
                  Generate with AI
                </Link>
              </div>
            </div>

            {generatedAssets.length === 0 ? (
              <div className="bg-[#111419] border border-dashed border-zinc-800 rounded-xl p-12 text-center">
                <p className="text-sm text-zinc-400 mb-4">
                  No artwork or video clips in this project yet.
                </p>
                <div className="flex items-center justify-center gap-3">
                  <Link
                    to={`/project/${project.id}/generate`}
                    className="px-4 py-2 rounded-lg text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                  >
                    Generate with AI
                  </Link>
                  <Link
                    to={`/project/${project.id}/projector`}
                    className="px-4 py-2 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors"
                  >
                    Open Mapping Studio with Built-in Sources
                  </Link>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {generatedAssets.map((asset) => (
                  <div
                    key={asset.id}
                    className="group relative bg-[#111419] rounded-xl border border-zinc-800/90 overflow-hidden"
                  >
                    <div className="aspect-video bg-black relative">
                      {asset.type === "image" ? (
                        <img
                          src={asset.url}
                          alt={asset.prompt || "Generated artwork"}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <video
                          src={asset.url}
                          autoPlay
                          loop
                          muted
                          playsInline
                          className="w-full h-full object-cover"
                        />
                      )}

                      {asset.type === "video" && (
                        <div className="absolute top-2.5 left-2.5 p-1.5 bg-black/75 text-amber-400 rounded-md">
                          <Video size={14} />
                        </div>
                      )}

                      {/* Inline delete confirmation */}
                      <div className="absolute top-2.5 right-2.5">
                        {confirmDeleteId === asset.id ? (
                          <div className="flex items-center gap-1 bg-black/90 border border-red-500/60 rounded-md p-1">
                            <button
                              onClick={() => handleConfirmDeleteAsset(asset.id)}
                              className="px-2 py-0.5 text-[11px] bg-red-600 text-white rounded flex items-center gap-1"
                            >
                              <Check size={11} />
                              Delete
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(null)}
                              className="p-1 text-zinc-400 hover:text-zinc-100"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteId(asset.id)}
                            title="Delete asset"
                            className="p-1.5 bg-black/65 hover:bg-red-600 text-zinc-200 rounded-md opacity-0 group-hover:opacity-100 transition-all"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="p-3.5 flex items-center justify-between gap-3">
                      <p className="text-xs text-zinc-300 truncate">
                        {asset.prompt || "Untitled Media"}
                      </p>
                      <button
                        onClick={() => handleSendToDeck(asset)}
                        className="px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/40 text-emerald-300 transition-colors flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                      >
                        <Send size={11} />
                        Send to Deck
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Wall Reference Photos Sidebar */}
          <aside className="lg:col-span-1 lg:border-l border-zinc-800/80 lg:pl-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-zinc-200 flex items-center gap-2">
                <Layers size={15} className="text-zinc-400" />
                Wall & Stage Photos ({wallAssets.length})
              </h2>
              <p className="text-xs text-zinc-500 mt-1">
                Used as AR reference backdrops behind your perspective-warped
                projector slices.
              </p>
            </div>

            <div className="space-y-3">
              {wallAssets.map((asset) => (
                <div
                  key={asset.id}
                  className="relative group rounded-lg overflow-hidden border border-zinc-800 bg-black"
                >
                  <img
                    src={asset.url}
                    alt={asset.prompt || "Wall reference"}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-[4/3] object-cover"
                  />
                  <div className="absolute top-2 right-2">
                    {confirmDeleteId === asset.id ? (
                      <div className="flex items-center gap-1 bg-black/90 border border-red-500/60 rounded p-1">
                        <button
                          onClick={() => handleConfirmDeleteAsset(asset.id)}
                          className="px-1.5 py-0.5 text-[10px] bg-red-600 text-white rounded"
                        >
                          Delete
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="p-0.5 text-zinc-400"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(asset.id)}
                        className="p-1.5 bg-black/65 hover:bg-red-600 text-white rounded-md opacity-0 group-hover:opacity-100 transition-all"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))}

              <button
                onClick={() => wallFileInputRef.current?.click()}
                className="w-full aspect-[4/3] flex flex-col items-center justify-center gap-2 border border-dashed border-zinc-800 hover:border-zinc-600 rounded-lg text-zinc-500 hover:text-zinc-200 transition-colors bg-[#111419]/60"
              >
                <Upload size={20} />
                <span className="text-xs font-medium">
                  Upload Wall / Facade Photo
                </span>
              </button>
              <input
                type="file"
                ref={wallFileInputRef}
                onChange={handleUploadWall}
                accept="image/*"
                className="hidden"
              />
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
