import { Play } from "lucide-react";
import { DEMO_SCENARIOS } from "../shared/jarvisConfig.ts";
import { cyberAudioFx } from "../utils/cyberAudioFx.ts";

interface DemoScenariosPanelProps {
  onRunScenario: (prompt: string) => void;
}

export function DemoScenariosPanel({ onRunScenario }: DemoScenariosPanelProps) {
  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-8 space-y-8">
      <div className="border-b border-[#24242D] pb-6 space-y-2">
        <div className="flex items-center gap-3 font-mono text-[11px] tracking-[0.2em] text-[#FF1E2D]">
          <span className="h-1.5 w-4 bg-[#FF1E2D]" />
          <span>TACTICAL_SUITE · 5 SCENARIOS</span>
        </div>
        <h1 className="font-display text-4xl sm:text-5xl font-black uppercase tracking-tight led-3d-white">
          DEMO COMMAND SCENARIOS
        </h1>
        <p className="text-sm text-[#8E96A4] max-w-2xl leading-relaxed">
          Curated voice and terminal test sequences engineered for live
          demonstrations. Trigger any scenario with one click on the HUD console.
        </p>
      </div>

      <div className="border-t border-l border-[#24242D] grid grid-cols-1">
        {DEMO_SCENARIOS.map((scene, idx) => (
          <div
            key={scene.id}
            className="border-r border-b border-[#24242D] bg-[#0A0A0E] p-5 sm:p-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between"
          >
            <div className="space-y-2 max-w-2xl">
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-[#8E96A4] tabular-nums">
                <span className="text-[#FF1E2D] font-bold">
                  SCN_0{idx + 1} · {scene.durationSec} SEC
                </span>
                <span aria-hidden="true" className="text-[#3E3E4A]">
                  /
                </span>
                <span>TOOLS: {scene.expectedTools.join(", ")}</span>
              </div>
              <h2 className="font-display text-2xl font-bold uppercase tracking-wide led-3d-white-sm">
                {scene.title}
              </h2>
              <p className="font-mono text-xs sm:text-sm text-[#E8222E]">
                &ldquo;{scene.spokenPrompt}&rdquo;
              </p>
              <p className="text-xs text-[#8E96A4] leading-relaxed">
                Execution note: {scene.cameraTip}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                cyberAudioFx.playClick();
                onRunScenario(scene.spokenPrompt);
              }}
              className="cyber-lock inline-flex items-center gap-2 bg-[#FF1E2D] px-4 py-2.5 font-mono text-xs font-bold text-[#040406] hover:bg-[#DC1424] whitespace-nowrap shrink-0 cursor-pointer self-start md:self-center"
            >
              <Play className="h-3.5 w-3.5" />
              <span>EXECUTE ON HUD</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
