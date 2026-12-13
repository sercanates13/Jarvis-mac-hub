import { useState } from "react";
import { BookmarkPlus, CheckSquare, Sparkles, Square, Trash2 } from "lucide-react";
import { Led3DDomeLamp } from "./CyberHudModules.tsx";
import { cyberAudioFx } from "../utils/cyberAudioFx.ts";

export interface OperatorMemoryRecord {
  id: string;
  text: string;
  category: "task" | "note" | "briefing";
  priority: "high" | "normal";
  done: boolean;
  createdAt: string;
}

interface OperatorMemoryPanelProps {
  items: OperatorMemoryRecord[];
  loading: boolean;
  onAdd: (
    text: string,
    category: "task" | "note",
    priority: "high" | "normal"
  ) => Promise<void>;
  onToggleDone: (id: string, done: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onRequestBriefing: () => void;
}

export function OperatorMemoryPanel({
  items,
  loading,
  onAdd,
  onToggleDone,
  onDelete,
  onRequestBriefing,
}: OperatorMemoryPanelProps) {
  const [draft, setDraft] = useState("");
  const [category, setCategory] = useState<"task" | "note">("task");
  const [priority, setPriority] = useState<"high" | "normal">("normal");
  const [submitting, setSubmitting] = useState(false);

  const pendingCount = items.filter((i) => !i.done).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || submitting) return;
    cyberAudioFx.playLock();
    setSubmitting(true);
    try {
      await onAdd(cleaned, category, priority);
      setDraft("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="border border-[#24242D] bg-[#0A0A0E]/95 p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-[#24242D] pb-3 font-mono text-xs">
        <div className="flex items-center gap-2 font-bold min-w-0">
          <Led3DDomeLamp
            size="md"
            tone={pendingCount > 0 ? "crimson" : "dim"}
            pulse={pendingCount > 0}
          />
          <span className="led-3d-white-sm truncate">OPERATOR MEMORY VAULT</span>
          <span className="border border-[#2D1015] bg-[#140508] px-1.5 py-0.5 text-[10px] text-[#FF1E2D] tabular-nums">
            {pendingCount}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            cyberAudioFx.playLock();
            onRequestBriefing();
          }}
          className="cyber-lock inline-flex items-center gap-1.5 border border-[#FF1E2D]/70 bg-[#140508] hover:bg-[#FF1E2D] text-[#FF1E2D] hover:text-[#040406] px-2.5 py-1 text-[10px] font-bold transition-colors cursor-pointer shrink-0"
          title="DÆMON'dan bekleyen görevler ve sistem durumu için sesli brifing al"
        >
          <Sparkles className="h-3 w-3" />
          <span>BRİFİNG AL</span>
        </button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2 font-mono text-xs">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Görev veya not kaydet..."
            className="flex-1 min-w-0 bg-[#040406] border border-[#24242D] focus:border-[#FF1E2D] px-3 py-2 text-[11px] text-[#F8FAFC] placeholder:text-[#7E2832] outline-none"
          />
          <button
            type="submit"
            disabled={submitting || !draft.trim()}
            className="cyber-lock inline-flex items-center gap-1 bg-[#FF1E2D] hover:bg-[#DC1424] disabled:opacity-45 px-3 py-2 text-[11px] font-bold text-[#040406] cursor-pointer shrink-0"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            <span>EKLE</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px]">
          <div className="flex items-center gap-1.5">
            {(["task", "note"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  cyberAudioFx.playClick();
                  setCategory(cat);
                }}
                className={`px-2 py-0.5 border cursor-pointer ${
                  category === cat
                    ? "border-[#FF1E2D] bg-[#16070A] text-[#FF1E2D]"
                    : "border-[#24242D] bg-[#040406] text-[#962A34]"
                }`}
              >
                {cat === "task" ? "GÖREV" : "NOT"}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              cyberAudioFx.playClick();
              setPriority((p) => (p === "high" ? "normal" : "high"));
            }}
            className={`px-2 py-0.5 border cursor-pointer ${
              priority === "high"
                ? "border-[#FF1E2D] bg-[#FF1E2D] text-[#040406] font-bold"
                : "border-[#24242D] bg-[#040406] text-[#962A34]"
            }`}
          >
            {priority === "high" ? "ÖNCELİK: YÜKSEK" : "ÖNCELİK: NORMAL"}
          </button>
        </div>
      </form>

      <div className="hud-scroll max-h-52 overflow-y-auto space-y-2 font-mono text-[11px]">
        {loading && items.length === 0 ? (
          <div className="py-4 text-center text-[#962A34]">HAFIZA YÜKLENİYOR...</div>
        ) : items.length === 0 ? (
          <div className="py-4 text-center text-[#962A34]">
            KAYIT YOK // SESLE VEYA YAZIYLA EKLEYEBİLİRSİNİZ
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className={`flex items-start justify-between gap-2 border p-2.5 ${
                item.done
                  ? "border-[#1B1B22] bg-[#050508] opacity-60"
                  : item.priority === "high"
                    ? "border-[#4A1219] bg-[#120608]"
                    : "border-[#24242D] bg-[#040406]"
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  cyberAudioFx.playClick();
                  void onToggleDone(item.id, !item.done);
                }}
                className="flex items-start gap-2 text-left min-w-0 flex-1 cursor-pointer"
              >
                {item.done ? (
                  <CheckSquare className="h-3.5 w-3.5 text-[#962A34] shrink-0 mt-0.5" />
                ) : (
                  <Square className="h-3.5 w-3.5 text-[#FF1E2D] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 space-y-1">
                  <p
                    className={`leading-snug break-words ${
                      item.done ? "line-through text-[#94A3B8]" : "text-[#E2E8F0]"
                    }`}
                  >
                    {item.text}
                  </p>
                  <div className="flex items-center gap-1.5 text-[9px]">
                    <span className="border border-[#24242D] px-1 text-[#962A34] uppercase">
                      {item.category}
                    </span>
                    {item.priority === "high" && !item.done && (
                      <span className="bg-[#FF1E2D] px-1 text-[#040406] font-bold">
                        HIGH
                      </span>
                    )}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  cyberAudioFx.playClick();
                  void onDelete(item.id);
                }}
                className="text-[#962A34] hover:text-[#FF1E2D] p-0.5 cursor-pointer shrink-0"
                aria-label="Delete memory item"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
