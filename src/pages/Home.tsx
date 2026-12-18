import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Plus,
  Folder,
  Image as ImageIcon,
  Trash2,
  Monitor,
  Sparkles,
  Layers,
  Check,
  X,
} from "lucide-react";
import { db, Project } from "../lib/db";
import { RigPresetId } from "../lib/mappingTypes";

const RIG_OPTIONS: {
  id: RigPresetId;
  title: string;
  spec: string;
  desc: string;
}[] = [
  {
    id: "dual-blended",
    title: "Dual Projector Edge-Blend",
    spec: "3456 × 1080 · 2 Screens",
    desc: "Wide panoramic canvas split across two overlapping projectors with 16% soft-edge feathering.",
  },
  {
    id: "triple-stage",
    title: "Triple-Screen Stage Facade",
    spec: "5760 × 1080 · 3 Screens",
    desc: "Left wing, center main, and right wing surfaces with independent corner pinning.",
  },
  {
    id: "multi-surface-mural",
    title: "Multi-Surface Architectural Mural",
    spec: "1920 × 1080 · 3 Quads",
    desc: "Map three distinct wall panels from one projector with perspective tracing grids.",
  },
  {
    id: "single-ar-mural",
    title: "Single AR Wall Projector",
    spec: "1920 × 1080 · 1 Quad",
    desc: "Overlay AI mural artwork directly onto your wall photo with corner-pin alignment.",
  },
];

export default function Home() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [selectedPreset, setSelectedPreset] =
    useState<RigPresetId>("dual-blended");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    loadProjects();
  }, []);

  const loadProjects = async () => {
    const p = await db.getProjects();
    setProjects(p);
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    const p = await db.createProject(newProjectName.trim(), selectedPreset);
    setNewProjectName("");
    setIsCreating(false);
    navigate(`/project/${p.id}`);
  };

  const handleConfirmDelete = async (id: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    await db.deleteProject(id);
    setConfirmDeleteId(null);
    loadProjects();
  };

  const presetLabel = (preset?: RigPresetId) => {
    switch (preset) {
      case "triple-stage":
        return "3× Stage";
      case "multi-surface-mural":
        return "Multi-Quad Mural";
      case "single-ar-mural":
        return "AR Mural";
      default:
        return "2× Edge Blend";
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0D10] text-zinc-100">
      {/* 3-Zone Top Bar */}
      <header className="border-b border-zinc-800/80 bg-[#101318]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <Link
            to="/"
            className="text-lg font-semibold tracking-tight text-zinc-100 whitespace-nowrap shrink-0"
          >
            AIMuse
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-sm text-zinc-400">
            <a
              href="#projects"
              className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Projects
            </a>
            <a
              href="#capabilities"
              className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Mapping Engine
            </a>
          </nav>

          <div className="shrink-0">
            <button
              onClick={() => setIsCreating(true)}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center gap-2 whitespace-nowrap"
            >
              <Plus size={16} />
              New Project
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10 space-y-10">
        {/* Studio Intro */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-zinc-800/70 pb-8">
          <div className="max-w-2xl">
            <h1 className="text-3xl md:text-4xl font-semibold tracking-tight text-zinc-100 text-balance">
              AI Mural Muse & Multi-Projector Mapping Studio
            </h1>
            <p className="text-zinc-400 mt-3 text-base leading-relaxed">
              Generate artwork and video loops with AI, mix multi-layer visual
              decks, and map across multiple projectors with perspective corner
              pinning, curved mesh warping, and soft-edge blending.
            </p>
          </div>
          <div className="flex items-center gap-6 text-xs text-zinc-400 font-mono tabular-nums shrink-0">
            <div>
              <div className="text-zinc-100 text-lg font-semibold">
                {projects.length}
              </div>
              <div>Saved Projects</div>
            </div>
            <div className="h-8 w-px bg-zinc-800" />
            <div>
              <div className="text-zinc-100 text-lg font-semibold">WebGL2</div>
              <div>Homography Engine</div>
            </div>
          </div>
        </section>

        {/* Create Project Panel */}
        {isCreating && (
          <section className="p-6 bg-[#111419] border border-zinc-800 rounded-xl space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-zinc-100">
                Create New Project
              </h2>
              <button
                onClick={() => setIsCreating(false)}
                className="text-zinc-400 hover:text-zinc-100 p-1"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-2">
                  Project Name
                </label>
                <input
                  type="text"
                  autoFocus
                  placeholder="e.g., Downtown Atrium 2-Projector Mural or Mainstage Facade"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  className="w-full bg-[#0B0D10] border border-zinc-800 rounded-lg px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-2">
                  Starting Output Rig Preset
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {RIG_OPTIONS.map((opt) => {
                    const active = selectedPreset === opt.id;
                    return (
                      <button
                        type="button"
                        key={opt.id}
                        onClick={() => setSelectedPreset(opt.id)}
                        className={`p-3.5 rounded-lg border text-left transition-colors ${
                          active
                            ? "bg-emerald-500/10 border-emerald-500/60"
                            : "bg-[#0B0D10] border-zinc-800 hover:border-zinc-700"
                        }`}
                      >
                        <div className="text-xs font-semibold text-zinc-100">
                          {opt.title}
                        </div>
                        <div className="text-[11px] font-mono text-emerald-400 mt-1">
                          {opt.spec}
                        </div>
                        <p className="text-[11px] text-zinc-500 mt-1.5 leading-relaxed">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="px-4 py-2 text-sm text-zinc-400 hover:text-zinc-100 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newProjectName.trim()}
                  className="px-5 py-2 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white transition-colors"
                >
                  Create Project
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Projects Grid */}
        <section id="projects" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-zinc-200">
              Your Projects
            </h2>
          </div>

          {projects.length === 0 && !isCreating ? (
            <div className="py-16 px-6 text-center border border-dashed border-zinc-800 rounded-xl bg-[#111419]/60">
              <Folder size={40} className="mx-auto text-zinc-700 mb-3" />
              <h3 className="text-base font-semibold text-zinc-200">
                No projects yet
              </h3>
              <p className="text-sm text-zinc-500 mt-1 max-w-md mx-auto">
                Start a mural or multi-projector stage project to generate AI
                artwork, build layer decks, and map across screens.
              </p>
              <button
                onClick={() => setIsCreating(true)}
                className="mt-5 px-5 py-2.5 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-colors inline-flex items-center gap-2"
              >
                <Plus size={16} />
                Create First Project
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {projects.map((project) => (
                <div
                  key={project.id}
                  className="group bg-[#111419] border border-zinc-800/90 hover:border-zinc-700 rounded-xl overflow-hidden flex flex-col transition-colors"
                >
                  <Link
                    to={`/project/${project.id}`}
                    className="block aspect-video bg-[#0B0D10] relative overflow-hidden"
                  >
                    {project.coverImage ? (
                      <img
                        src={project.coverImage}
                        alt={project.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-800">
                        <ImageIcon size={40} />
                      </div>
                    )}

                    {/* Inline Delete Confirmation */}
                    <div
                      className="absolute top-2.5 right-2.5 flex items-center gap-1"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                    >
                      {confirmDeleteId === project.id ? (
                        <div className="flex items-center gap-1 bg-black/90 border border-red-500/60 rounded-md p-1">
                          <button
                            onClick={(e) => handleConfirmDelete(project.id, e)}
                            className="px-2 py-0.5 text-[11px] font-medium bg-red-600 hover:bg-red-500 text-white rounded flex items-center gap-1"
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
                          onClick={() => setConfirmDeleteId(project.id)}
                          title="Delete project"
                          className="p-1.5 bg-black/60 hover:bg-red-600 text-zinc-300 hover:text-white rounded-md opacity-0 group-hover:opacity-100 transition-all"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </Link>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <Link
                        to={`/project/${project.id}`}
                        className="text-base font-semibold text-zinc-100 hover:text-emerald-400 transition-colors block truncate"
                      >
                        {project.name}
                      </Link>
                      <div className="mt-1 flex items-center gap-2 text-xs text-zinc-500 font-mono tabular-nums">
                        <span>{presetLabel(project.defaultRigPreset)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Updated{" "}
                          {new Date(project.updatedAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-3 border-t border-zinc-800/80">
                      <Link
                        to={`/project/${project.id}/projector`}
                        className="flex-1 py-1.5 px-3 rounded-md text-xs font-medium bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/40 text-emerald-300 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Monitor size={13} />
                        Mapping Studio
                      </Link>
                      <Link
                        to={`/project/${project.id}/generate`}
                        className="py-1.5 px-3 rounded-md text-xs font-medium bg-[#0B0D10] hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Sparkles size={13} />
                        AI Studio
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Studio Capabilities Overview */}
        <section
          id="capabilities"
          className="pt-8 border-t border-zinc-800/70 grid grid-cols-1 md:grid-cols-3 gap-6"
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
              <Layers size={15} className="text-emerald-400" />
              Multi-Layer Clip Deck
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Trigger columns and individual clips across stacked blend layers
              (Alpha, Add, Screen, Multiply, Overlay) with live BPM sync and
              procedural test sources.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
              <Monitor size={15} className="text-amber-400" />
              Multi-Projector Advanced Output
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Configure multiple screens and slices with WebGL2 projective
              homography corner pinning, 3×3 curved mesh warping, polygon cutout
              masks, and soft-edge blending.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
              <Sparkles size={15} className="text-emerald-400" />
              AI Muse + AR Mural Tracing
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Generate images and Veo video loops, send them straight to your
              projection deck, and preview perspective-warped tracing grids over
              real wall photos.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
