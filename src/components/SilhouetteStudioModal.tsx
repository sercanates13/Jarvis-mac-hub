import { useState, useRef, useEffect } from "react";
import {
  X,
  Upload,
  Sparkles,
  Check,
  Download,
  RefreshCw,
  User,
  Zap,
  Box,
} from "lucide-react";
import { cyberAudioFx } from "../utils/cyberAudioFx.ts";
import type { VisorLayerMode } from "./CyberHeadScene.tsx";

export interface SilhouettePreset {
  id: string;
  name: string;
  subtitle: string;
  type: "preset" | "custom" | "ai";
}

export const HUMAN_SILHOUETTE_PRESETS: SilhouettePreset[] = [
  {
    id: "cyber_agent",
    name: "VIDEO_53 // 3D DEPTH PARTICLE HEAD",
    subtitle: "Volumetric 3D Depth Point Cloud + Mouse Shatter & Magnetic Curl Field",
    type: "preset",
  },
];

interface SilhouetteStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeSilhouetteId: string;
  onSelectSilhouette: (id: string, customDataUrl?: string) => void;
  customSilhouetteDataUrl: string | null;
  visorMode?: VisorLayerMode;
  onSelectVisorMode?: (mode: VisorLayerMode) => void;
  customGlbName?: string | null;
  onUploadGlb?: (objectUrl: string, fileName: string) => void;
  onClearGlb?: () => void;
}

export function SilhouetteStudioModal({
  isOpen,
  onClose,
  activeSilhouetteId,
  onSelectSilhouette,
  customSilhouetteDataUrl,
  visorMode = "video_only",
  onSelectVisorMode,
  customGlbName,
  onUploadGlb,
  onClearGlb,
}: SilhouetteStudioModalProps) {
  const [activeTab, setActiveTab] = useState<
    "presets" | "glb" | "upload" | "ai"
  >("presets");
  const [uploadedImage, setUploadedImage] = useState<string | null>(
    customSilhouetteDataUrl
  );
  const [aiPrompt, setAiPrompt] = useState(
    "Pure crimson cybernetic human silhouette with optical visor"
  );
  const [isGenerating, setIsGenerating] = useState<"free" | "gemini" | null>(
    null
  );
  const [generatedResult, setGeneratedResult] = useState<{
    title: string;
    summary: string;
    dataUrl: string;
    provider: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const glbInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (customSilhouetteDataUrl) {
      setUploadedImage(customSilhouetteDataUrl);
    }
  }, [customSilhouetteDataUrl]);

  if (!isOpen) return null;

  const handleGlbUpload = (file: File) => {
    setErrorMsg(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".glb") && !lower.endsWith(".gltf")) {
      cyberAudioFx.playGlitchBurst("error");
      setErrorMsg("Please select a valid .GLB or .GLTF 3D visor/model file.");
      return;
    }
    const url = URL.createObjectURL(file);
    cyberAudioFx.playLock();
    onUploadGlb?.(url, file.name);
    onSelectVisorMode?.("custom_glb");
  };

  const handleFileUpload = (file: File) => {
    setErrorMsg(null);
    if (!file.type.startsWith("image/")) {
      cyberAudioFx.playGlitchBurst("error");
      setErrorMsg(
        "Please select a valid image asset (PNG, JPG, WEBP, or SVG)."
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      setUploadedImage(result);
      cyberAudioFx.playLock();
      onSelectSilhouette("custom", result);
    };
    reader.onerror = () => {
      cyberAudioFx.playGlitchBurst("error");
      setErrorMsg("Unable to read selected image file.");
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateFreeVisual = async (presetPrompt?: string) => {
    const promptToUse = (presetPrompt || aiPrompt).trim();
    if (!promptToUse) {
      cyberAudioFx.playGlitchBurst("error");
      setErrorMsg("Please enter a visual prompt description.");
      return;
    }

    cyberAudioFx.playClick();
    setErrorMsg(null);
    setIsGenerating("free");

    try {
      const res = await fetch("/api/jarvis/free-visual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: promptToUse }),
      });

      const data = await res.json();
      if (!res.ok || !data.dataUrl) {
        throw new Error(data.error || "Free visual API synthesis failed.");
      }

      cyberAudioFx.playLock();
      setGeneratedResult({
        title: data.title || "Free AI Silhouette",
        summary: data.summary || "Generated via free AI service.",
        dataUrl: data.dataUrl,
        provider: data.provider || "Free AI Provider",
      });
    } catch (err) {
      cyberAudioFx.playGlitchBurst("error");
      const message =
        err instanceof Error ? err.message : "Free AI visual test failed.";
      setErrorMsg(message);
    } finally {
      setIsGenerating(null);
    }
  };

  const handleGenerateGeminiVector = async (presetPrompt?: string) => {
    const promptToUse = (presetPrompt || aiPrompt).trim();
    if (!promptToUse) {
      cyberAudioFx.playGlitchBurst("error");
      setErrorMsg("Please enter a visual prompt description.");
      return;
    }

    cyberAudioFx.playClick();
    setErrorMsg(null);
    setIsGenerating("gemini");

    try {
      const res = await fetch("/api/jarvis/generate-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: promptToUse,
          style: "cyberpunk-silhouette",
          isSilhouette: true,
          filename: "custom_crimson_silhouette",
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.dataUrl) {
        throw new Error(data.error || "Gemini vector synthesis failed.");
      }

      cyberAudioFx.playLock();
      setGeneratedResult({
        title: data.title || "Synthesized Crimson Asset",
        summary: data.summary || "Asset synthesized successfully.",
        dataUrl: data.dataUrl,
        provider: "Gemini Vector Architect",
      });
    } catch (err) {
      cyberAudioFx.playGlitchBurst("error");
      const message =
        err instanceof Error ? err.message : "Failed to synthesize asset.";
      setErrorMsg(message);
    } finally {
      setIsGenerating(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 sm:p-6 select-none animate-in fade-in duration-200">
      <div className="relative w-full max-w-3xl border border-[#381016] bg-[#040406] shadow-[0_0_50px_rgba(255,30,45,0.18)] flex flex-col max-h-[90vh] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#24242D] px-6 py-4 bg-[#0A0A0E]">
          <div className="flex items-center gap-3">
            <span className="h-2 w-2 bg-[#FF1E2D]" />
            <h2 className="font-mono text-sm sm:text-base font-bold led-3d-white-sm tracking-wider uppercase">
              VISUAL STUDIO // 3D HEAD &amp; CUSTOM ASSETS
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              onClose();
            }}
            className="p-1.5 text-[#8E96A4] hover:text-[#FF1E2D] transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex border-b border-[#24242D] bg-[#07070A] font-mono text-xs">
          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              setActiveTab("presets");
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 border-b-2 font-semibold transition-colors cursor-pointer ${
              activeTab === "presets"
                ? "border-[#FF1E2D] text-[#FF1E2D] bg-[#0A0A0E]"
                : "border-transparent text-[#8E96A4] hover:text-[#E8222E]"
            }`}
          >
            <User className="h-4 w-4" />
            <span>VIDEO 53 3D</span>
          </button>

          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              setActiveTab("glb");
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 border-b-2 font-semibold transition-colors cursor-pointer ${
              activeTab === "glb"
                ? "border-[#FF1E2D] text-[#FF1E2D] bg-[#0A0A0E]"
                : "border-transparent text-[#8E96A4] hover:text-[#E8222E]"
            }`}
          >
            <Box className="h-4 w-4" />
            <span>.GLB MODEL</span>
          </button>

          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              setActiveTab("upload");
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 border-b-2 font-semibold transition-colors cursor-pointer ${
              activeTab === "upload"
                ? "border-[#FF1E2D] text-[#FF1E2D] bg-[#0A0A0E]"
                : "border-transparent text-[#8E96A4] hover:text-[#E8222E]"
            }`}
          >
            <Upload className="h-4 w-4" />
            <span>UPLOAD IMAGE</span>
          </button>

          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              setActiveTab("ai");
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-3 px-4 border-b-2 font-semibold transition-colors cursor-pointer ${
              activeTab === "ai"
                ? "border-[#FF1E2D] text-[#FF1E2D] bg-[#0A0A0E]"
                : "border-transparent text-[#8E96A4] hover:text-[#E8222E]"
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>AI SYNTHESIS</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 hud-scroll">
          {errorMsg && (
            <div className="p-3 bg-[#140709] border border-[#FF1E2D]/55 text-[#E8222E] font-mono text-xs">
              {errorMsg}
            </div>
          )}

          {activeTab === "presets" && (
            <div className="space-y-4">
              <div className="text-xs text-[#8E96A4] font-mono leading-relaxed">
                Switch between the live Video 53 3D depth particle cloud and
                custom uploaded or synthesized artwork.
              </div>

              <div className="grid grid-cols-1 gap-4">
                {HUMAN_SILHOUETTE_PRESETS.map((preset) => {
                  const isSelected = activeSilhouetteId === preset.id;
                  return (
                    <div
                      key={preset.id}
                      onClick={() => {
                        cyberAudioFx.playLock();
                        onSelectSilhouette(preset.id);
                      }}
                      className={`border p-4 cursor-pointer transition-all flex items-start justify-between gap-3 ${
                        isSelected
                          ? "border-[#FF1E2D] bg-[#140709]"
                          : "border-[#24242D] bg-[#0A0A0E] hover:border-[#FF1E2D]/60"
                      }`}
                    >
                      <div className="space-y-1 font-mono">
                        <div className="flex items-center gap-2">
                          <User
                            className={`h-4 w-4 ${
                              isSelected ? "text-[#FF1E2D]" : "text-[#8E96A4]"
                            }`}
                          />
                          <span className="text-xs font-bold text-[#E8222E]">
                            {preset.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#8E96A4]">
                          {preset.subtitle}
                        </p>
                      </div>

                      <div className="shrink-0 mt-1">
                        {isSelected ? (
                          <div className="h-5 w-5 bg-[#FF1E2D] text-[#040406] flex items-center justify-center">
                            <Check className="h-3.5 w-3.5" />
                          </div>
                        ) : (
                          <div className="h-5 w-5 border border-[#24242D] text-transparent" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "glb" && (
            <div className="space-y-5">
              <div className="text-xs text-[#8E96A4] font-mono leading-relaxed">
                Overlay an external .GLB 3D mesh on top of the 3D particle head
                or return to the clean Video 53 depth cloud.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs">
                {(
                  [
                    {
                      id: "video_only",
                      title: "3D VIDEO 53 DEPTH CLOUD",
                      desc: "Volumetric particle depth field & magnetic curl cloud",
                    },
                    {
                      id: "custom_glb",
                      title: "CUSTOM .GLB MODEL",
                      desc: customGlbName
                        ? `Loaded: ${customGlbName}`
                        : "Upload a .GLB 3D asset below to activate",
                    },
                  ] as const
                ).map((mode) => {
                  const selected = visorMode === mode.id;
                  const disabled = mode.id === "custom_glb" && !customGlbName;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        cyberAudioFx.playLock();
                        onSelectVisorMode?.(mode.id);
                      }}
                      className={`cyber-lock border p-3.5 text-left transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        selected
                          ? "border-[#FF1E2D] bg-[#140709]"
                          : "border-[#24242D] bg-[#0A0A0E] hover:border-[#FF1E2D]/60"
                      }`}
                    >
                      <div className="font-bold text-[#E8222E]">
                        {mode.title}
                      </div>
                      <div className="text-[11px] text-[#8E96A4] mt-1">
                        {mode.desc}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                onClick={() => glbInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleGlbUpload(file);
                }}
                className="border-2 border-dashed border-[#2A2A34] hover:border-[#FF1E2D] bg-[#0A0A0E] hover:bg-[#140709] p-7 text-center cursor-pointer transition-all group"
              >
                <input
                  ref={glbInputRef}
                  type="file"
                  accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleGlbUpload(file);
                  }}
                />
                <div className="flex flex-col items-center gap-2.5">
                  <div className="p-3.5 border border-[#2A2A34] bg-[#040406] text-[#FF1E2D] group-hover:scale-105 transition-transform">
                    <Box className="h-6 w-6" />
                  </div>
                  <div className="font-mono text-sm font-bold text-[#E8222E]">
                    Drop a .GLB 3D model or browse
                  </div>
                  <div className="font-mono text-[11px] text-[#8E96A4]">
                    Supports GLTF Binary (.GLB) with PBR textures &amp; animations
                  </div>
                </div>
              </div>

              {customGlbName && (
                <div className="border border-[#24242D] bg-[#0A0A0E] p-3.5 flex items-center justify-between gap-3 font-mono text-xs">
                  <span className="text-[#E8222E] truncate">
                    LOADED_GLB: <strong className="text-[#FF1E2D]">{customGlbName}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      cyberAudioFx.playClick();
                      onClearGlb?.();
                      onSelectVisorMode?.("video_only");
                    }}
                    className="border border-[#24242D] px-3 py-1 text-[11px] text-[#8E96A4] hover:border-[#FF1E2D] hover:text-[#FF1E2D] cursor-pointer"
                  >
                    REVERT TO 3D CLOUD
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "upload" && (
            <div className="space-y-6">
              <div className="text-xs text-[#8E96A4] font-mono leading-relaxed">
                Upload any PNG, JPG, WEBP, or SVG portrait to sample into the 3D
                mouse-shattering particle cloud.
              </div>

              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFileUpload(file);
                }}
                className="border-2 border-dashed border-[#2A2A34] hover:border-[#FF1E2D] bg-[#0A0A0E] hover:bg-[#140709] p-8 text-center cursor-pointer transition-all duration-200 group"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFileUpload(file);
                  }}
                />
                <div className="flex flex-col items-center gap-3">
                  <div className="p-4 border border-[#2A2A34] bg-[#040406] text-[#FF1E2D] group-hover:scale-105 transition-transform">
                    <Upload className="h-7 w-7" />
                  </div>
                  <div className="font-mono text-sm font-bold text-[#E8222E]">
                    Drag &amp; drop an image or browse files
                  </div>
                  <div className="font-mono text-[11px] text-[#8E96A4]">
                    PNG, JPG, WEBP, or SVG
                  </div>
                </div>
              </div>

              {uploadedImage && (
                <div className="border border-[#24242D] bg-[#0A0A0E] p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="h-16 w-16 border border-[#2A2A34] bg-black overflow-hidden shrink-0 flex items-center justify-center">
                      <img
                        src={uploadedImage}
                        alt="Uploaded silhouette asset"
                        className="h-full w-full object-contain filter contrast-125"
                      />
                    </div>
                    <div className="font-mono text-xs">
                      <div className="font-bold text-[#E8222E]">
                        CUSTOM SILHOUETTE ASSET
                      </div>
                      <div className="text-[#8E96A4] text-[11px] mt-0.5">
                        {activeSilhouetteId === "custom"
                          ? "Active on 3D Stage"
                          : "Ready to project"}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      cyberAudioFx.playLock();
                      onSelectSilhouette("custom", uploadedImage);
                    }}
                    className={`px-4 py-2 font-mono text-xs font-bold transition-all cursor-pointer ${
                      activeSilhouetteId === "custom"
                        ? "bg-[#FF1E2D] text-[#040406]"
                        : "border border-[#FF1E2D] text-[#FF1E2D] hover:bg-[#FF1E2D]/15"
                    }`}
                  >
                    {activeSilhouetteId === "custom" ? "ACTIVE" : "ACTIVATE"}
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "ai" && (
            <div className="space-y-5">
              <div className="text-xs text-[#8E96A4] font-mono leading-relaxed">
                Synthesize crimson HUD vectors with Gemini or test free public
                image endpoints, then sample directly onto the 3D particle head.
              </div>

              <div className="space-y-2.5">
                <label className="font-mono text-xs text-[#E8222E] font-semibold block">
                  VISUAL PROMPT:
                </label>
                <input
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="e.g. Pure crimson cybernetic silhouette"
                  className="w-full bg-[#0A0A0E] border border-[#24242D] focus:border-[#FF1E2D] px-4 py-2.5 font-mono text-xs text-[#E8222E] outline-none"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleGenerateGeminiVector();
                  }}
                />
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleGenerateGeminiVector()}
                    disabled={isGenerating !== null || !aiPrompt.trim()}
                    className="cyber-lock inline-flex items-center gap-2 bg-[#FF1E2D] hover:bg-[#DC1424] disabled:opacity-40 text-[#040406] px-5 py-2.5 font-mono text-xs font-bold cursor-pointer shrink-0"
                  >
                    {isGenerating === "gemini" ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        <span>SYNTHESIZING SVG...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>GEMINI VECTOR</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleGenerateFreeVisual()}
                    disabled={isGenerating !== null || !aiPrompt.trim()}
                    className="cyber-lock inline-flex items-center gap-2 border border-[#24242D] bg-[#0A0A0E] hover:border-[#FF1E2D] disabled:opacity-40 text-[#E8222E] px-4 py-2.5 font-mono text-xs font-semibold cursor-pointer shrink-0"
                  >
                    {isGenerating === "free" ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        <span>TESTING FREE API...</span>
                      </>
                    ) : (
                      <>
                        <Zap className="h-3.5 w-3.5 text-[#FF1E2D]" />
                        <span>FREE AI TEST</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {generatedResult && (
                <div className="border border-[#24242D] bg-[#0A0A0E] p-4 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 font-mono">
                      <div className="text-xs font-bold text-[#E8222E]">
                        {generatedResult.title}
                      </div>
                      <div className="text-[11px] text-[#8E96A4]">
                        {generatedResult.provider} · {generatedResult.summary}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          cyberAudioFx.playLock();
                          onSelectSilhouette("custom", generatedResult.dataUrl);
                        }}
                        className="px-3 py-1.5 bg-[#FF1E2D] text-[#040406] font-mono text-xs font-bold hover:bg-[#DC1424] cursor-pointer"
                      >
                        ACTIVATE ON STAGE
                      </button>
                      <a
                        href={generatedResult.dataUrl}
                        download="daemon_silhouette_asset"
                        className="p-1.5 border border-[#24242D] hover:border-[#FF1E2D] text-[#E8222E] inline-flex items-center justify-center cursor-pointer"
                        title="Download Asset"
                      >
                        <Download className="h-4 w-4" />
                      </a>
                    </div>
                  </div>

                  <div className="h-44 w-full border border-[#24242D] bg-black flex items-center justify-center overflow-hidden">
                    <img
                      src={generatedResult.dataUrl}
                      alt="Generated AI visual asset"
                      className="h-full w-full object-contain"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="border-t border-[#24242D] px-6 py-3 bg-[#040406] flex items-center justify-between font-mono text-[11px] text-[#8E96A4]">
          <span>
            ACTIVE STAGE: {activeSilhouetteId === "custom" ? "CUSTOM ASSET" : "VIDEO_53_3D"}
          </span>
          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              onClose();
            }}
            className="text-[#FF1E2D] hover:text-[#E8222E] cursor-pointer underline"
          >
            CLOSE
          </button>
        </div>
      </div>
    </div>
  );
}
