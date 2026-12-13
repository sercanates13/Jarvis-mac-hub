import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Pencil, X } from "lucide-react";
import { cyberAudioFx } from "../utils/cyberAudioFx.ts";

const LED_NOTE_STORAGE_KEY = "jarvis_led_custom_note_v2";

export interface LedSystemStatus {
  coreState: string;
  macConnected: boolean;
  liveConnected: boolean;
  cpuPercent: number;
  memoryPercent: number;
  memoryUsedGb: number;
  memoryTotalGb: number;
  batteryPercent?: number | null;
  isCharging?: boolean;
  activeApp: string;
}

interface PixelLedMatrixProps {
  systemStatus?: LedSystemStatus;
}

// Sharp 5x7 cyberpunk tech-grid bitmap font for ultra-thin hardware ticker
const GLYPHS_5X7: Record<string, string[]> = {
  " ": ["000", "000", "000", "000", "000", "000", "000"],
  "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  "C": ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  "D": ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  "G": ["01111", "10000", "10000", "10111", "10001", "10001", "01110"],
  "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  "I": ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  "J": ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
  "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  "Q": ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  "W": ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  "X": ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  "Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
  ":": ["00", "00", "11", "00", "11", "00", "00"],
  "/": ["00001", "00010", "00100", "00100", "01000", "10000", "00000"],
  "%": ["11001", "11010", "00100", "00100", "01011", "10011", "00000"],
  ".": ["00", "00", "00", "00", "00", "11", "11"],
  "-": ["0000", "0000", "0000", "1111", "0000", "0000", "0000"],
  "_": ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
  "(": ["010", "100", "100", "100", "100", "100", "010"],
  ")": ["010", "001", "001", "001", "001", "001", "010"],
  "+": ["000", "010", "111", "010", "000", "000", "000"],
  "!": ["1", "1", "1", "1", "0", "1", "1"],
  ">": ["100", "010", "001", "010", "100", "000", "000"],
  ",": ["00", "00", "00", "00", "01", "01", "10"],
  "?": ["01110", "10001", "00010", "00100", "00100", "00000", "00100"],
  "Æ": ["01111", "10100", "10100", "11110", "10100", "10100", "10111"],
};

interface LedTextSegment {
  text: string;
  tone: "crimson" | "bright";
}

function normalizeAscii(raw: string): string {
  return raw
    .replace(/ğ/g, "g")
    .replace(/Ğ/g, "G")
    .replace(/ü/g, "u")
    .replace(/Ü/g, "U")
    .replace(/ş/g, "s")
    .replace(/Ş/g, "S")
    .replace(/ı/g, "i")
    .replace(/İ/g, "I")
    .replace(/ö/g, "o")
    .replace(/Ö/g, "O")
    .replace(/ç/g, "c")
    .replace(/Ç/g, "C")
    .replace(/æ/g, "Æ")
    .toUpperCase();
}

function buildTextBitmap(segments: LedTextSegment[]): {
  cols: number;
  rows: number;
  bitmap: Uint8Array; // 0=off, 1=crimson, 2=bright crimson
} {
  const rows = 7;
  const columns: number[][] = [];

  for (const seg of segments) {
    const codeVal = seg.tone === "bright" ? 2 : 1;
    const str = normalizeAscii(seg.text);
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      const glyph = GLYPHS_5X7[ch] || GLYPHS_5X7[" "];
      const w = glyph[0].length;
      for (let c = 0; c < w; c++) {
        const colBits = new Array<number>(rows).fill(0);
        for (let r = 0; r < rows; r++) {
          if (glyph[r][c] === "1") {
            colBits[r] = codeVal;
          }
        }
        columns.push(colBits);
      }
      columns.push(new Array<number>(rows).fill(0));
    }
  }

  for (let g = 0; g < 16; g++) {
    columns.push(new Array<number>(rows).fill(0));
  }

  const cols = Math.max(40, columns.length);
  const bitmap = new Uint8Array(cols * rows);
  for (let c = 0; c < columns.length; c++) {
    for (let r = 0; r < rows; r++) {
      bitmap[r * cols + c] = columns[c][r];
    }
  }

  return { cols, rows, bitmap };
}

export function PixelLedMatrix({ systemStatus }: PixelLedMatrixProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollColRef = useRef(0);

  const [customNote, setCustomNote] = useState<string>(() => {
    try {
      return localStorage.getItem(LED_NOTE_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(customNote);

  const ledSegments = useMemo<LedTextSegment[]>(() => {
    const s = systemStatus;
    if (!s) {
      return [
        { text: "DÆMON NEURAL CORE // ", tone: "bright" },
        { text: "VISOR ONLINE", tone: "crimson" },
      ];
    }

    const segments: LedTextSegment[] = [
      { text: "DÆMON OS // ", tone: "bright" },
      { text: s.macConnected ? "MAC " : "PREVIEW ", tone: "crimson" },
      { text: `${s.coreState.toUpperCase()}  //  `, tone: "bright" },
      { text: `CPU ${Math.round(s.cpuPercent)}%  `, tone: "bright" },
      {
        text: `RAM ${Math.round(s.memoryPercent)}% (${s.memoryUsedGb.toFixed(1)}G)  `,
        tone: "crimson",
      },
      {
        text: `BAT ${s.batteryPercent ?? "--"}% ${s.isCharging ? "AC" : "DC"}  //  `,
        tone: "bright",
      },
      {
        text: `${(s.activeApp || "HUD").toUpperCase()} // ${s.liveConnected ? "VOICE LIVE" : "STANDBY"}`,
        tone: "crimson",
      },
    ];

    if (customNote.trim()) {
      segments.push({ text: "  //  ", tone: "crimson" });
      segments.push({ text: customNote.trim(), tone: "bright" });
    }
    return segments;
  }, [customNote, systemStatus]);

  const builtMatrix = useMemo(() => buildTextBitmap(ledSegments), [ledSegments]);
  const builtRef = useRef(builtMatrix);
  useEffect(() => {
    builtRef.current = builtMatrix;
  }, [builtMatrix]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let rafId = 0;
    let lastTime = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const built = builtRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 1000;
      const h = canvas.clientHeight || 14;
      if (
        canvas.width !== Math.round(w * dpr) ||
        canvas.height !== Math.round(h * dpr)
      ) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      if (!prefersReducedMotion) {
        scrollColRef.current = (scrollColRef.current + dt * 20) % built.cols;
      }

      const rows = built.rows;
      const pitch = h / rows;
      const diodeSize = Math.max(1.0, pitch * 0.72);
      const diodeHalf = diodeSize * 0.5;
      const visCols = Math.ceil(w / pitch);
      const colShift = Math.floor(scrollColRef.current);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = "#040406";
      ctx.fillRect(0, 0, w, h);

      for (let r = 0; r < rows; r++) {
        const cy = (r + 0.5) * pitch;
        for (let c = 0; c < visCols; c++) {
          const cx = (c + 0.5) * pitch;
          const sampleCol = (c + colShift) % built.cols;
          const val = built.bitmap[r * built.cols + sampleCol];

          if (val === 0) {
            ctx.fillStyle = "#0E0507";
            ctx.fillRect(
              cx - diodeHalf * 0.68,
              cy - diodeHalf * 0.68,
              diodeSize * 0.68,
              diodeSize * 0.68
            );
          } else if (val === 1) {
            ctx.fillStyle = "#B8121E";
            ctx.fillRect(cx - diodeHalf, cy - diodeHalf, diodeSize, diodeSize);
          } else {
            ctx.fillStyle = "#FF1E2D";
            ctx.fillRect(cx - diodeHalf, cy - diodeHalf, diodeSize, diodeSize);
          }
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleSave = () => {
    cyberAudioFx.playLock();
    const cleaned = draft.trim();
    setCustomNote(cleaned);
    try {
      localStorage.setItem(LED_NOTE_STORAGE_KEY, cleaned);
    } catch {
      // ignore storage errors
    }
    setEditing(false);
  };

  return (
    <div className="w-full border-b border-[#240B10] bg-[#040406] select-none">
      <div className="mx-auto max-w-[1680px] flex items-center gap-1.5 px-3 sm:px-6 py-0.5">
        <span className="shrink-0 font-mono text-[8px] font-bold tracking-[0.18em] text-[#962A34]">
          LED
        </span>

        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSave();
            }}
            className="flex-1 flex items-center gap-1.5 min-w-0"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="LED mesaj..."
              autoFocus
              className="flex-1 min-w-0 bg-[#0A0A0E] border border-[#FF1E2D] px-2 py-0 font-mono text-[10px] text-[#FF4D58] placeholder:text-[#7D1D26] outline-none"
            />
            <button
              type="submit"
              className="cyber-lock inline-flex items-center gap-1 bg-[#FF1E2D] hover:bg-[#DC1424] text-[#040406] px-1.5 py-0 font-mono text-[8px] font-bold cursor-pointer shrink-0"
            >
              <Check className="h-2.5 w-2.5" />
              <span>OK</span>
            </button>
            <button
              type="button"
              onClick={() => {
                cyberAudioFx.playClick();
                setDraft(customNote);
                setEditing(false);
              }}
              className="cyber-lock border border-[#2D1015] bg-[#0A0A0E] hover:border-[#FF1E2D] text-[#962A34] hover:text-[#FF1E2D] p-0.5 cursor-pointer shrink-0"
              aria-label="Cancel LED text edit"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </form>
        ) : (
          <>
            <div className="flex-1 min-w-0 border border-[#240B10] bg-[#040406] overflow-hidden">
              <canvas
                ref={canvasRef}
                aria-label="Ultra-thin crimson pixel LED ticker"
                className="w-full h-3.5 sm:h-4 block"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                cyberAudioFx.playClick();
                setDraft(customNote);
                setEditing(true);
              }}
              className="cyber-lock shrink-0 inline-flex items-center gap-1 border border-[#2D1015] bg-[#0A0A0E] hover:border-[#FF1E2D] px-1 py-0.5 font-mono text-[7px] font-semibold text-[#962A34] hover:text-[#FF1E2D] cursor-pointer whitespace-nowrap"
              title="Edit scrolling LED text"
            >
              <Pencil className="h-2 w-2 text-[#FF1E2D]" />
              <span className="hidden sm:inline">EDIT</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
