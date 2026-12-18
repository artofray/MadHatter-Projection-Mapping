import { useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
  ArrowLeft,
  Sparkles,
  Image as ImageIcon,
  Video,
  Loader2,
  Monitor,
} from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import { db } from "../lib/db";
import { GoogleGenAI } from "@google/genai";

export default function GenerateStudio() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [type, setType] = useState<"image" | "video">("image");
  const [aspectRatio, setAspectRatio] = useState<
    "1:1" | "3:4" | "4:3" | "9:16" | "16:9"
  >("16:9");
  const [sendDirectToMapping, setSendDirectToMapping] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const saveAndNavigate = async (
    projectId: string,
    assetType: "image" | "video",
    url: string,
    promptText: string,
  ) => {
    const asset = await db.addAsset(projectId, assetType, url, promptText);
    if (sendDirectToMapping) {
      const assets = await db.getAssets(projectId);
      const mapping = await db.getMappingState(projectId, assets);
      const baseLayer = mapping.layers[0];
      if (baseLayer) {
        const emptyIdx = baseLayer.clips.findIndex((c) => c === null);
        const targetIdx = emptyIdx !== -1 ? emptyIdx : 0;
        const clip = {
          id: uuidv4(),
          name: promptText.slice(0, 22) || "AI Visual",
          sourceType: "asset" as const,
          assetId: asset.id,
          speed: 1,
          bpmSync: false,
        };
        baseLayer.clips[targetIdx] = clip;
        baseLayer.activeClipId = clip.id;
        await db.saveMappingState(mapping);
      }
      navigate(`/project/${projectId}/projector`);
    } else {
      navigate(`/project/${projectId}`);
    }
  };

  const handleGenerate = async () => {
    if (!prompt.trim() || !id) return;
    setIsGenerating(true);
    setError(null);

    try {
      if (type === "video") {
        // @ts-ignore
        if (window.aistudio && !(await window.aistudio.hasSelectedApiKey())) {
          // @ts-ignore
          await window.aistudio.openSelectKey();
        }
      }

      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY as string,
      });

      if (type === "image") {
        const response = await ai.models.generateContent({
          model: "gemini-2.5-flash-image",
          contents: {
            parts: [{ text: prompt }],
          },
          config: {
            // @ts-ignore
            imageConfig: {
              aspectRatio: aspectRatio,
            },
          },
        });

        let imageUrl = "";
        for (const part of response.candidates?.[0]?.content?.parts || []) {
          if (part.inlineData) {
            imageUrl = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
            break;
          }
        }

        if (imageUrl) {
          await saveAndNavigate(id, "image", imageUrl, prompt);
        } else {
          setError("Failed to generate image. No image data received.");
        }
      } else {
        let operation = await ai.models.generateVideos({
          model: "veo-3.1-fast-generate-preview",
          prompt: prompt,
          config: {
            numberOfVideos: 1,
            resolution: "720p",
            aspectRatio:
              aspectRatio === "1:1" ||
              aspectRatio === "3:4" ||
              aspectRatio === "4:3"
                ? "16:9"
                : aspectRatio,
          },
        });

        while (!operation.done) {
          await new Promise((resolve) => setTimeout(resolve, 10000));
          operation = await ai.operations.getVideosOperation({
            operation: operation,
          });
        }

        const downloadLink =
          operation.response?.generatedVideos?.[0]?.video?.uri;
        if (downloadLink) {
          const response = await fetch(downloadLink, {
            method: "GET",
            headers: {
              "x-goog-api-key": process.env.GEMINI_API_KEY as string,
            },
          });
          const blob = await response.blob();
          const base64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.readAsDataURL(blob);
          });
          await saveAndNavigate(id, "video", base64, prompt);
        } else {
          setError("Failed to generate video.");
        }
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || "An error occurred during generation.");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0D10] text-zinc-100">
      <header className="border-b border-zinc-800/80 bg-[#101318]">
        <div className="max-w-4xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3">
            <Link
              to={`/project/${id}`}
              className="p-1.5 hover:bg-zinc-800 rounded-md text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              <ArrowLeft size={18} />
            </Link>
            <h1 className="text-base font-semibold text-zinc-100">
              AI Generation Studio
            </h1>
          </div>

          <Link
            to={`/project/${id}/projector`}
            className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[#171C24] hover:bg-zinc-800 border border-zinc-800 text-zinc-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Monitor size={14} className="text-emerald-400" />
            Mapping Studio
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-10">
        <div className="bg-[#111419] border border-zinc-800/90 rounded-xl p-6 sm:p-8 space-y-6">
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-2">
              Describe your mural artwork or projection visual
            </label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Botanical fresco with gold leaf architectural arches, sweeping diagonal composition designed for a wide brick wall..."
              className="w-full h-36 bg-[#0B0D10] border border-zinc-800 rounded-lg p-4 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-emerald-500 resize-none text-sm leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-zinc-400 mb-2">
                Media Format
              </label>
              <div className="flex gap-2.5">
                <button
                  onClick={() => setType("image")}
                  className={`flex-1 py-2.5 px-4 rounded-lg flex items-center justify-center gap-2 text-sm font-medium border transition-colors ${
                    type === "image"
                      ? "bg-emerald-600/15 text-emerald-300 border-emerald-500/50"
                      : "bg-[#0B0D10] text-zinc-400 border-zinc-800 hover:bg-zinc-900"
                  }`}
                >
                  <ImageIcon size={16} />
                  Image
                </button>
                <button
                  onClick={() => setType("video")}
                  className={`flex-1 py-2.5 px-4 rounded-lg flex items-center justify-center gap-2 text-sm font-medium border transition-colors ${
                    type === "video"
                      ? "bg-emerald-600/15 text-emerald-300 border-emerald-500/50"
                      : "bg-[#0B0D10] text-zinc-400 border-zinc-800 hover:bg-zinc-900"
                  }`}
                >
                  <Video size={16} />
                  Video Loop
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-400 mb-2">
                Aspect Ratio
              </label>
              <div className="flex gap-1.5">
                {["1:1", "3:4", "4:3", "9:16", "16:9"].map((ratio) => (
                  <button
                    key={ratio}
                    onClick={() => setAspectRatio(ratio as any)}
                    className={`flex-1 py-2.5 rounded-lg font-mono text-xs font-medium border transition-colors ${
                      aspectRatio === ratio
                        ? "bg-zinc-800 text-zinc-100 border-zinc-600"
                        : "bg-[#0B0D10] text-zinc-500 border-zinc-800 hover:bg-zinc-900"
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={sendDirectToMapping}
              onChange={(e) => setSendDirectToMapping(e.target.checked)}
              className="accent-emerald-500 w-4 h-4 rounded"
            />
            <span>
              Automatically load into Layer 1 of the Projection Mapping Deck and
              open studio
            </span>
          </label>

          {error && (
            <div className="p-3.5 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400 text-xs">
              {error}
            </div>
          )}

          <button
            onClick={handleGenerate}
            disabled={isGenerating || !prompt.trim()}
            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white rounded-lg font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors"
          >
            {isGenerating ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                {type === "video"
                  ? "Generating Video Loop (may take a few minutes)..."
                  : "Generating Artwork..."}
              </>
            ) : (
              <>
                <Sparkles size={18} />
                Generate {type === "image" ? "Artwork" : "Video Loop"}
              </>
            )}
          </button>
        </div>
      </main>
    </div>
  );
}
