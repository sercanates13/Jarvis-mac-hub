import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { MAC_AGENT_PYTHON_SCRIPT } from "../shared/jarvisConfig.ts";
import { MAC_AGENT_URL } from "../utils/macAgentClient.ts";
import { cyberAudioFx } from "../utils/cyberAudioFx.ts";

interface MacAgentPanelProps {
  macConnected: boolean;
  macReason?: string;
  onTestConnection: () => Promise<void>;
  testingConnection: boolean;
}

export function MacAgentPanel({
  macConnected,
  macReason,
  onTestConnection,
  testingConnection,
}: MacAgentPanelProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedPip, setCopiedPip] = useState(false);
  const inIframe = typeof window !== "undefined" && window.self !== window.top;

  const handleCopyScript = async () => {
    cyberAudioFx.playClick();
    await navigator.clipboard.writeText(MAC_AGENT_PYTHON_SCRIPT);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCopyPip = async () => {
    cyberAudioFx.playClick();
    await navigator.clipboard.writeText(
      "~/Downloads/daemon-env/bin/python3 ~/Downloads/daemon_mac_agent.py"
    );
    setCopiedPip(true);
    window.setTimeout(() => setCopiedPip(false), 1800);
  };

  const handleDownloadScript = () => {
    cyberAudioFx.playClick();
    const blob = new Blob([MAC_AGENT_PYTHON_SCRIPT], { type: "text/x-python" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "daemon_mac_agent.py";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between border-b border-[#24242D] pb-6">
        <div className="space-y-2">
          <div className="flex items-center gap-3 font-mono text-[11px] tracking-[0.2em] text-[#FF1E2D]">
            <span className="h-1.5 w-4 bg-[#FF1E2D]" />
            <span>M2_LOCAL_BRIDGE · ~35 MB FOOTPRINT</span>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-black uppercase tracking-tight led-3d-white">
            MACOS CONTROL AGENT
          </h1>
          <p className="text-sm text-[#8E96A4] max-w-2xl leading-relaxed">
            All neural inference and voice synthesis execute in the cloud. On
            your MacBook Pro M2, only this lightweight Python bridge runs to
            handle multi-display Air Mouse control and local macOS actions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <span
            className={`font-mono text-xs ${
              macConnected ? "text-[#FF1E2D]" : "text-[#8E96A4]"
            }`}
          >
            {macConnected
              ? `CONNECTED (${MAC_AGENT_URL})`
              : "AGENT DISCONNECTED"}
          </span>
          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              void onTestConnection();
            }}
            disabled={testingConnection}
            className="cyber-lock inline-flex items-center gap-2 border border-[#24242D] bg-[#0A0A0E] px-4 py-2 font-mono text-xs font-semibold text-[#E8222E] hover:border-[#FF1E2D] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${testingConnection ? "animate-spin" : ""}`}
            />
            <span>TEST LINK</span>
          </button>
        </div>
      </div>

      {!macConnected && macReason && (
        <div className="border border-[#24242D] bg-[#0A0A0E] px-5 py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="font-mono text-xs text-[#E8222E] leading-relaxed">
            {macReason}
          </p>
          {inIframe && (
            <a
              href={window.location.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => cyberAudioFx.playClick()}
              className="cyber-lock inline-flex items-center gap-1.5 bg-[#FF1E2D] px-4 py-2 font-mono text-xs font-bold text-[#040406] hover:bg-[#DC1424] whitespace-nowrap shrink-0"
            >
              <span>OPEN IN NEW TAB</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 border-t border-l border-[#24242D]">
        <div className="border-r border-b border-[#24242D] bg-[#0A0A0E] p-5 space-y-2">
          <p className="font-mono text-xs font-bold text-[#FF1E2D]">STEP_01</p>
          <h2 className="font-display text-2xl font-bold uppercase led-3d-white-sm">
            DOWNLOAD SCRIPT
          </h2>
          <p className="text-xs text-[#8E96A4] leading-relaxed">
            Save{" "}
            <span className="font-mono text-[#F8FAFC]">daemon_mac_agent.py</span>{" "}
            into your Downloads folder, replacing any older copy.
          </p>
        </div>

        <div className="border-r border-b border-[#24242D] bg-[#0A0A0E] p-5 space-y-2">
          <p className="font-mono text-xs font-bold text-[#FF1E2D]">STEP_02</p>
          <h2 className="font-display text-2xl font-bold uppercase led-3d-white-sm">
            LAUNCH IN TERMINAL
          </h2>
          <p className="text-xs text-[#8E96A4] leading-relaxed">
            Run inside your <span className="font-mono text-[#F8FAFC]">daemon-env</span>{" "}
            virtual environment. Multi-display cursor routing and tool logs start automatically.
          </p>
        </div>

        <div className="border-r border-b border-[#24242D] bg-[#0A0A0E] p-5 space-y-2">
          <p className="font-mono text-xs font-bold text-[#FF1E2D]">STEP_03</p>
          <h2 className="font-display text-2xl font-bold uppercase led-3d-white-sm">
            MACOS PERMISSIONS
          </h2>
          <p className="text-xs text-[#8E96A4] leading-relaxed">
            In System Settings &gt; Privacy &amp; Security, enable{" "}
            <span className="text-[#F8FAFC]">Accessibility</span> and{" "}
            <span className="text-[#F8FAFC]">Screen Recording</span> for Terminal.
          </p>
        </div>
      </div>

      <div className="border border-[#24242D] bg-[#0A0A0E] p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 font-mono text-xs font-semibold led-3d-white-sm">
            <Terminal className="h-4 w-4 text-[#FF1E2D]" />
            <span>TERMINAL EXECUTION COMMAND</span>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyPip()}
            className="cyber-lock inline-flex items-center gap-1.5 border border-[#24242D] bg-[#040406] px-3 py-1.5 font-mono text-xs text-[#E8222E] hover:border-[#FF1E2D] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedPip ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#FF1E2D]" />
                <span>COPIED</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>COPY COMMAND</span>
              </>
            )}
          </button>
        </div>
        <pre className="overflow-x-auto border border-[#24242D] bg-[#040406] p-3.5 font-mono text-xs text-[#E8222E]">
          ~/Downloads/daemon-env/bin/python3 ~/Downloads/daemon_mac_agent.py
        </pre>
        <p className="font-mono text-[11px] text-[#8E96A4]">
          First-time setup: python3 -m venv ~/Downloads/daemon-env &amp;&amp; ~/Downloads/daemon-env/bin/pip install fastapi uvicorn psutil openpyxl
        </p>

        <div className="flex items-start gap-2.5 font-mono text-[11px] text-[#8E96A4] pt-1">
          <ShieldCheck className="h-4 w-4 text-[#FF1E2D] shrink-0 mt-0.5" />
          <span>
            Security boundary: The local bridge only opens allowlisted macOS
            applications and never executes destructive file deletions or shutdowns.
          </span>
        </div>
      </div>

      <div className="border border-[#24242D] bg-[#0A0A0E] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#24242D] px-5 py-3.5">
          <span className="font-mono text-xs text-[#E8222E]">
            daemon_mac_agent.py
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyScript()}
              className="cyber-lock inline-flex items-center gap-1.5 border border-[#24242D] bg-[#040406] px-3 py-1.5 font-mono text-xs text-[#E8222E] hover:border-[#FF1E2D] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedCode ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#FF1E2D]" />
                  <span>COPIED</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>COPY CODE</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadScript}
              className="cyber-lock inline-flex items-center gap-1.5 bg-[#FF1E2D] px-4 py-1.5 font-mono text-xs font-bold text-[#040406] hover:bg-[#DC1424] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>DOWNLOAD FILE</span>
            </button>
          </div>
        </div>
        <pre className="hud-scroll max-h-[380px] overflow-auto bg-[#040406] p-5 font-mono text-xs leading-relaxed text-[#8E96A4]">
          {MAC_AGENT_PYTHON_SCRIPT}
        </pre>
      </div>
    </div>
  );
}
