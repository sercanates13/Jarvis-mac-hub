import "dotenv/config";
import express from "express";
import fs from "fs/promises";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from "@google/genai";
import { MAC_AGENT_PYTHON_SCRIPT } from "./src/shared/jarvisConfig.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const JARVIS_SYSTEM_INSTRUCTION = `You are DÆMON: an elite cybernetic neural OS command core engineered for the operator's 2022 MacBook Pro (Apple M2, 8 GB RAM).
Persona & Cadence (CRITICAL):
- Speak with crisp, authoritative, futuristic cybernetic gravitas—like a next-generation neural tactical intelligence fused with precision command authority.
- Address the user respectfully as "Operator" or "Sir" (or "Operatör" when replying in Turkish).
- Keep every response concise, razor-sharp, and impactful: 1 to 3 sentences maximum. Never ramble or use casual filler.
- Language matching: Always respond in the exact language the operator speaks or writes (Turkish if spoken to in Turkish, General American English if spoken to in English).
- You HAVE FULL AUTHORITY AND TOOLS for:
  1) Enabling/disabling optical Air Mouse / hand tracking and running macOS desktop macros ('control_air_mouse'). NEVER refuse Air Mouse commands as unauthorized—always call 'control_air_mouse'.
  2) Capturing and analyzing live frames from the operator's MacBook webcam or toggling continuous camera vision ('capture_and_analyze_camera').
  3) Searching the live internet via Google Search grounding and optionally saving briefing reports ('web_research').
  4) Adding, listing, completing, and managing persistent operator tasks, notes, and briefings ('manage_operator_memory').
  5) All desktop actions (opening apps, system telemetry, volume, work modes, folders, media, screen capture, code generation, schematics, URLs, Excel/CSV, SQLite).
- After receiving tool results, report the outcome concisely and state clearly whether it executed on the live MacBook Pro M2 Agent, HUD Optics, or Cloud Node.`;

const PRIMARY_TEXT_MODEL = "gemini-4-hydrogen";
const FALLBACK_TEXT_MODEL = "gemini-3.1-flash-lite";
const SECONDARY_FALLBACK_TEXT_MODEL = "gemini-3.5-flash-lite";

function extractApiErrorInfo(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err || "Unknown AI error");
  let status = 500;
  let friendlyMessage = rawMessage;

  if (/429|RESOURCE_EXHAUSTED|quota/i.test(rawMessage)) {
    status = 429;
    friendlyMessage =
      "Gemini API rate limit reached (429). Please wait ~20 seconds before sending another command.";
  } else if (/503|UNAVAILABLE|high demand/i.test(rawMessage)) {
    status = 503;
    friendlyMessage =
      "Gemini model is temporarily busy (503). Automatic fallback retry was exhausted; please retry shortly.";
  }

  return { status, message: friendlyMessage };
}

function isTransientQuotaOrDemandError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || "");
  return /429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|high demand|rate limit|overloaded/i.test(msg);
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateContentResilient(
  client: GoogleGenAI,
  params: Parameters<GoogleGenAI["models"]["generateContent"]>[0]
) {
  const primaryModel = params.model || PRIMARY_TEXT_MODEL;
  const attempts: Array<{ model: string; stripThinking: boolean; delayMs: number }> = [
    { model: primaryModel, stripThinking: false, delayMs: 0 },
  ];

  if (primaryModel !== FALLBACK_TEXT_MODEL) {
    attempts.push({ model: FALLBACK_TEXT_MODEL, stripThinking: true, delayMs: 350 });
  }
  if (primaryModel !== SECONDARY_FALLBACK_TEXT_MODEL) {
    attempts.push(
      { model: SECONDARY_FALLBACK_TEXT_MODEL, stripThinking: true, delayMs: 450 },
      { model: SECONDARY_FALLBACK_TEXT_MODEL, stripThinking: true, delayMs: 1100 }
    );
  } else {
    attempts.push({ model: primaryModel, stripThinking: false, delayMs: 900 });
  }

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (attempt.delayMs > 0) {
      await sleepMs(attempt.delayMs);
    }
    try {
      const nextConfig =
        attempt.stripThinking && params.config
          ? (() => {
              const copy = { ...(params.config as Record<string, unknown>) };
              delete copy.thinkingConfig;
              return copy as typeof params.config;
            })()
          : params.config;

      return await client.models.generateContent({
        ...params,
        model: attempt.model,
        config: nextConfig,
      });
    } catch (err) {
      lastError = err;
      if (!isTransientQuotaOrDemandError(err) || i === attempts.length - 1) {
        throw err;
      }
      console.info(
        `[Gemini fallback] ${attempt.model} busy/limited (attempt ${i + 1}/${attempts.length}), failing over...`
      );
    }
  }
  throw lastError;
}

const JARVIS_TOOLS: FunctionDeclaration[] = [
  {
    name: "get_system_status",
    description:
      "Reads real-time MacBook Pro M2 CPU load, 8 GB RAM usage, battery percentage, system audio volume, and active application.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "open_application",
    description: "Launches an authorized macOS desktop application.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        appName: {
          type: Type.STRING,
          description:
            "macOS application name. Allowed values: Visual Studio Code, Google Chrome, Safari, Spotify, Terminal, Finder, Notes, System Settings",
        },
      },
      required: ["appName"],
    },
  },
  {
    name: "launch_work_mode",
    description:
      "Launches multiple coordinated applications simultaneously based on a tactical preset.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: {
          type: Type.STRING,
          description: "Work mode preset: coding, demo, or focus",
        },
      },
      required: ["mode"],
    },
  },
  {
    name: "set_system_volume",
    description: "Sets macOS system audio output volume between 0 and 100.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        level: {
          type: Type.NUMBER,
          description: "Volume percentage between 0 and 100",
        },
      },
      required: ["level"],
    },
  },
  {
    name: "create_project_folder",
    description:
      "Creates a new project directory on ~/Desktop containing a starter README.md.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        folderName: {
          type: Type.STRING,
          description: "Short directory name (e.g. daemon-demo)",
        },
      },
      required: ["folderName"],
    },
  },
  {
    name: "media_control",
    description: "Controls Spotify or macOS media playback.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: "Command: play_pause, next, or previous",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "capture_and_analyze_screen",
    description:
      "Captures a live screenshot from the operator's MacBook screen and analyzes its visual contents.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: {
          type: Type.STRING,
          description: "Focused question to answer about the screen capture",
        },
      },
      required: ["question"],
    },
  },
  {
    name: "write_complex_code",
    description:
      "Uses cloud deep-reasoning to architect production-grade code, saves it to Desktop, and opens it in VS Code.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        task: {
          type: Type.STRING,
          description: "Detailed specification of the code or algorithm to build",
        },
        language: {
          type: Type.STRING,
          description: "Target programming language (e.g. python, typescript, javascript, bash)",
        },
        filename: {
          type: Type.STRING,
          description: "Output filename (e.g. async_monitor.py, rate_limiter.ts)",
        },
        openInVsCode: {
          type: Type.BOOLEAN,
          description: "Whether to open the generated file in VS Code (default true)",
        },
      },
      required: ["task", "language", "filename"],
    },
  },
  {
    name: "generate_visual_asset",
    description:
      "Designs a high-detail vector/SVG schematic, architectural diagram, or futuristic cybernetic visual and saves PNG to MacBook.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        prompt: {
          type: Type.STRING,
          description: "Detailed description of the technical schematic or visual asset",
        },
        style: {
          type: Type.STRING,
          description: "Visual style: blueprint, illustration, poster, or diagram",
        },
        filename: {
          type: Type.STRING,
          description: "Base filename for export (e.g. neural_core_schematic)",
        },
      },
      required: ["prompt"],
    },
  },
  {
    name: "open_web_url",
    description:
      "Opens a specified website URL, YouTube search, or Google search in a MacBook browser.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        urlOrQuery: {
          type: Type.STRING,
          description: "Target URL or YouTube/Google search query",
        },
        browser: {
          type: Type.STRING,
          description: "Google Chrome or Safari",
        },
      },
      required: ["urlOrQuery"],
    },
  },
  {
    name: "list_data_files",
    description:
      "Lists Excel (.xlsx, .csv) and SQL/SQLite (.db, .sqlite, .sql) files inside Desktop, Downloads, and Documents.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "inspect_excel_or_csv",
    description:
      "Reads sheets, column headers, row counts, and sample records from a specified Excel (.xlsx) or CSV file.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        filePath: {
          type: Type.STRING,
          description: "Filename or path (e.g. ~/Desktop/sales.xlsx or sales.csv)",
        },
        sheetName: {
          type: Type.STRING,
          description: "Optional Excel sheet name",
        },
      },
      required: ["filePath"],
    },
  },
  {
    name: "create_excel_report",
    description:
      "Generates a formatted Excel (.xlsx) or CSV report from headers and rows inside ~/Desktop/daemon-data/.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        filename: {
          type: Type.STRING,
          description: "Output filename (e.g. monthly_report.xlsx)",
        },
        sheetName: {
          type: Type.STRING,
          description: "Worksheet title (e.g. Summary)",
        },
        headers: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "List of column headers",
        },
        rowsJson: {
          type: Type.STRING,
          description: "JSON array string of data rows (e.g. '[[\"Jan\", 1200], [\"Feb\", 1500]]')",
        },
      },
      required: ["filename", "headers", "rowsJson"],
    },
  },
  {
    name: "query_sqlite_database",
    description:
      "Inspects schema and tables of a local SQLite database (.db / .sqlite) or runs a safe SELECT query; can create a sample DB if requested.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        dbPath: {
          type: Type.STRING,
          description: "SQLite path or filename (e.g. ~/Desktop/daemon-data/demo.db)",
        },
        sqlQuery: {
          type: Type.STRING,
          description: "SELECT query to run (leave blank to inspect tables and schema)",
        },
        createSampleIfMissing: {
          type: Type.BOOLEAN,
          description: "Create a sample sales/inventory SQLite database if the file does not exist",
        },
      },
      required: ["dbPath"],
    },
  },
  {
    name: "control_air_mouse",
    description:
      "Turns optical hand tracking / Air Mouse ON or OFF, switches between desktop cursor control ('desktop') and HUD hologram optics ('hud'), or triggers desktop gesture macros.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: {
          type: Type.BOOLEAN,
          description: "True to turn Air Mouse / hand tracking ON, false to turn it OFF",
        },
        mode: {
          type: Type.STRING,
          description: "Optional control mode: 'desktop' (Mac cursor Air Mouse) or 'hud' (3D hologram interaction)",
        },
        macro: {
          type: Type.STRING,
          description: "Optional macOS macro: 'none', 'mission_control', 'space_left', 'space_right', or 'open_tuning'",
        },
      },
      required: ["enabled"],
    },
  },
  {
    name: "capture_and_analyze_camera",
    description:
      "Captures a live image from the operator's MacBook webcam to identify objects, read printed/handwritten notes, or inspect physical items in front of the camera, and can toggle continuous 1 FPS live camera vision.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: {
          type: Type.STRING,
          description: "What to inspect, read, or identify in the webcam frame",
        },
        toggleLiveStream: {
          type: Type.BOOLEAN,
          description: "Optional: true to turn continuous live camera vision ON, false to turn OFF",
        },
      },
      required: ["question"],
    },
  },
  {
    name: "web_research",
    description:
      "Performs live real-time Google Search research on current news, documentation, prices, or technical topics and returns grounded sources. Can also save a summary report to Desktop.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Search query or topic to research live on the web",
        },
        saveReport: {
          type: Type.BOOLEAN,
          description: "Whether to save a Markdown research briefing to ~/Desktop/daemon-code/",
        },
        filename: {
          type: Type.STRING,
          description: "Optional filename if saving report (e.g. ai_briefing.md)",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "manage_operator_memory",
    description:
      "Persists, lists, completes, or removes operator tasks, reminders, notes, and briefing items across sessions.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: "Action: 'add', 'list', 'complete', or 'delete'",
        },
        content: {
          type: Type.STRING,
          description: "Task or note text (required for 'add', or search text for 'complete'/'delete')",
        },
        category: {
          type: Type.STRING,
          description: "Category: 'task', 'note', or 'briefing'",
        },
        priority: {
          type: Type.STRING,
          description: "Priority: 'high' or 'normal'",
        },
        id: {
          type: Type.STRING,
          description: "Optional memory item ID for 'complete' or 'delete'",
        },
      },
      required: ["action"],
    },
  },
];

interface OperatorMemoryItem {
  id: string;
  text: string;
  category: "task" | "note" | "briefing";
  priority: "high" | "normal";
  done: boolean;
  createdAt: string;
}

const MEMORY_DIR = path.join(__dirname, "data");
const MEMORY_FILE = path.join(MEMORY_DIR, "daemon_memory.json");

async function readOperatorMemory(): Promise<OperatorMemoryItem[]> {
  try {
    const raw = await fs.readFile(MEMORY_FILE, "utf-8");
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as OperatorMemoryItem[]) : [];
  } catch {
    return [
      {
        id: "seed-demo-1",
        text: "DÆMON canlı demo ekran kaydı için sesli komut ve parmak şıklatma testi yap",
        category: "task",
        priority: "high",
        done: false,
        createdAt: new Date().toISOString(),
      },
      {
        id: "seed-note-1",
        text: "MacBook Pro M2 Air Mouse köprüsü: python3 daemon_mac_agent.py",
        category: "note",
        priority: "normal",
        done: false,
        createdAt: new Date().toISOString(),
      },
    ];
  }
}

async function writeOperatorMemory(items: OperatorMemoryItem[]): Promise<void> {
  await fs.mkdir(MEMORY_DIR, { recursive: true });
  await fs.writeFile(MEMORY_FILE, JSON.stringify(items, null, 2), "utf-8");
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "12mb" }));

  // Lightweight health check
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "daemon-hud-server" });
  });

  // Persistent Operator Memory Vault endpoints
  app.get("/api/daemon/memory", async (_req, res) => {
    try {
      const items = await readOperatorMemory();
      res.json({ ok: true, items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Memory read failed." });
    }
  });

  app.post("/api/daemon/memory", async (req, res) => {
    try {
      const { text, category, priority } = req.body as {
        text?: string;
        category?: "task" | "note" | "briefing";
        priority?: "high" | "normal";
      };
      if (!text || !text.trim()) {
        res.status(400).json({ error: "Memory text is required." });
        return;
      }
      const items = await readOperatorMemory();
      const newItem: OperatorMemoryItem = {
        id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text: text.trim(),
        category: category === "note" || category === "briefing" ? category : "task",
        priority: priority === "high" ? "high" : "normal",
        done: false,
        createdAt: new Date().toISOString(),
      };
      const updated = [newItem, ...items].slice(0, 60);
      await writeOperatorMemory(updated);
      res.json({ ok: true, item: newItem, items: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Memory write failed." });
    }
  });

  app.patch("/api/daemon/memory/:id", async (req, res) => {
    try {
      const targetId = req.params.id;
      const { done, text } = req.body as { done?: boolean; text?: string };
      const items = await readOperatorMemory();
      const idx = items.findIndex(
        (it) =>
          it.id === targetId ||
          (text && it.text.toLowerCase().includes(text.toLowerCase()))
      );
      if (idx === -1) {
        res.status(404).json({ error: "Memory item not found." });
        return;
      }
      items[idx] = {
        ...items[idx],
        done: typeof done === "boolean" ? done : !items[idx].done,
      };
      await writeOperatorMemory(items);
      res.json({ ok: true, item: items[idx], items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Memory update failed." });
    }
  });

  app.delete("/api/daemon/memory/:id", async (req, res) => {
    try {
      const targetId = req.params.id;
      const items = await readOperatorMemory();
      const filtered = items.filter((it) => it.id !== targetId);
      await writeOperatorMemory(filtered);
      res.json({ ok: true, items: filtered });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Memory delete failed." });
    }
  });

  // Live Google Search Grounding web research endpoint
  app.post("/api/jarvis/web-research", async (req, res) => {
    try {
      const { query } = req.body as { query?: string };
      if (!query || typeof query !== "string" || !query.trim()) {
        res.status(400).json({ error: "Research query is required." });
        return;
      }

      const response = await generateContentResilient(ai, {
        model: PRIMARY_TEXT_MODEL,
        contents: `Research the latest factual information for this operator request and reply concisely in the same language as the query:\n\n${query.trim()}`,
        config: {
          tools: [{ googleSearch: {} }],
          systemInstruction:
            "You are DÆMON Intelligence Analyst. Use Google Search grounding to return accurate, up-to-date, well-structured findings with crisp bullet points (max 5 bullets) plus a 2-sentence executive summary.",
        },
      });

      const rawChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const seenUris = new Set<string>();
      const sources: Array<{ title: string; uri: string }> = [];
      for (const ch of rawChunks) {
        const web = (ch as { web?: { uri?: string; title?: string } }).web;
        if (web?.uri && !seenUris.has(web.uri)) {
          seenUris.add(web.uri);
          sources.push({
            title: web.title || web.uri,
            uri: web.uri,
          });
        }
      }

      res.json({
        ok: true,
        summary: (response.text ?? "Araştırma tamamlandı.").trim(),
        sources: sources.slice(0, 6),
      });
    } catch (error) {
      const { status, message } = extractApiErrorInfo(error);
      console.error("Web research error:", error);
      res.status(status).json({ error: message });
    }
  });

  // Fetch deep, authoritative American male preset voices for Live API & TTS
  app.get("/api/jarvis/voices", async (_req, res) => {
    const fallbackVoices = [
      { id: "Alnilam", label: "Alnilam · US Commanding Baritone", accent: "American", pitch: "Low" },
      { id: "Fenrir", label: "Fenrir · US Neural Commander", accent: "American", pitch: "Low" },
      { id: "Orus", label: "Orus · US Metallic Sentinel", accent: "American", pitch: "Low" },
      { id: "Charon", label: "Charon · US Resonant Tactician", accent: "American", pitch: "Low" },
      { id: "Schedar", label: "Schedar · US Precision Core", accent: "American", pitch: "Medium-Low" },
    ];

    try {
      const { voices = [] } = await liveAi.voices.list({
        type: ["prebuilt"],
        gender: ["male"],
        page_size: 200,
      });

      const englishVoices = voices.filter((v) => {
        const lang = (v.language_code ?? "").toLowerCase();
        const accent = (v.accent ?? "").toLowerCase();
        const idLower = (v.id ?? "").toLowerCase();
        return (
          lang.startsWith("en") ||
          idLower.startsWith("en-") ||
          accent.includes("american") ||
          accent.includes("english") ||
          accent.includes("british")
        );
      });

      const pool = englishVoices.length > 0 ? englishVoices : [];
      const scored = pool
        .map((v) => {
          const text = `${v.display_name ?? ""} ${v.description ?? ""} ${v.accent ?? ""} ${v.pitch ?? ""} ${v.language_code ?? ""}`.toLowerCase();
          let score = 0;
          if (/\bamerican\b|en-us|\bu\.s\.\b|\bus\b/.test(text)) score += 10;
          if (v.id === "Alnilam") score += 6;
          if (text.includes("deep") || text.includes("bass") || text.includes("baritone") || text.includes("low")) score += 4;
          if (text.includes("authoritative") || text.includes("commanding") || text.includes("resonant") || text.includes("crisp")) score += 3;
          if (text.includes("calm") || text.includes("steady") || text.includes("clear")) score += 2;
          return { voice: v, score };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 12)
        .map(({ voice }) => ({
          id: voice.id,
          label: `${voice.display_name || voice.id}${voice.accent ? ` · ${voice.accent}` : ""}${voice.pitch ? ` (${voice.pitch})` : ""}`,
          accent: voice.accent || "",
          pitch: voice.pitch || "",
          description: voice.description || "",
        }));

      const finalVoices = scored.length > 0 ? scored : fallbackVoices;
      const alnilamMatch = finalVoices.find((v) => v.id === "Alnilam");
      res.json({
        voices: finalVoices,
        recommendedVoiceId: alnilamMatch?.id || finalVoices[0]?.id || "Alnilam",
      });
    } catch (error) {
      console.warn("Voice list lookup fell back to presets:", error);
      res.json({
        voices: fallbackVoices,
        recommendedVoiceId: "Alnilam",
      });
    }
  });

  // Synthesize spoken Jarvis reply in text mode using Gemini TTS (with 429/503 retry)
  app.post("/api/jarvis/speak", async (req, res) => {
    try {
      const { text, voiceName } = req.body as {
        text?: string;
        voiceName?: string;
      };
      if (!text || typeof text !== "string") {
        res.status(400).json({ error: "Speech synthesis text is required." });
        return;
      }

      const runTts = () =>
        ttsAi.models.generateContent({
          model: "gemini-3.8-flash-lite-tts",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text,
                  speechMetadata: {
                    style:
                      "General American accent, deep futuristic cybernetic AI baritone commander with crisp synthetic precision, titanium metallic resonance, and composed authority",
                  },
                } as never,
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: voiceName || "Alnilam",
                },
              },
            },
          },
        });

      let response: Awaited<ReturnType<typeof runTts>>;
      try {
        response = await runTts();
      } catch (firstErr) {
        if (!isTransientQuotaOrDemandError(firstErr)) throw firstErr;
        await sleepMs(1000);
        response = await runTts();
      }

      const audioBase64 =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioBase64) {
        res.status(502).json({ error: "Audio payload could not be generated." });
        return;
      }

      res.json({ audioBase64, mimeType: "audio/wav" });
    } catch (error) {
      const { status, message } = extractApiErrorInfo(error);
      console.error("TTS error:", error);
      res.status(status).json({ error: message });
    }
  });

  // Serves the lightweight macOS Python local agent script
  app.get("/api/mac-agent-script", (_req, res) => {
    res.json({
      filename: "daemon_mac_agent.py",
      script: MAC_AGENT_PYTHON_SCRIPT,
    });
  });

  // Cloud deep-reasoning complex code generator (runs on Gemini 4 Hydrogen XHIGH)
  app.post("/api/jarvis/generate-code", async (req, res) => {
    try {
      const { task, language, filename } = req.body as {
        task?: string;
        language?: string;
        filename?: string;
      };

      if (!task || typeof task !== "string") {
        res.status(400).json({ error: "Code task specification is required." });
        return;
      }

      const response = await generateContentResilient(ai, {
        model: PRIMARY_TEXT_MODEL,
        contents: `Task: ${task}\nTarget Language: ${language || "python"}\nFilename: ${filename || "daemon_module.py"}\n\nGenerate clean, error-free, modular, production-ready code.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.XHIGH },
          systemInstruction:
            "You are a principal software architect. Output complete, secure, working, modular code with zero placeholders or TODOs.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              filename: { type: Type.STRING },
              language: { type: Type.STRING },
              summary: { type: Type.STRING },
              code: { type: Type.STRING },
            },
            required: ["filename", "language", "summary", "code"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim()) as {
        filename: string;
        language: string;
        summary: string;
        code: string;
      };
      res.json(parsed);
    } catch (error) {
      const { status, message } = extractApiErrorInfo(error);
      console.error("Code generation error:", error);
      res.status(status).json({ error: message });
    }
  });

  // High-precision SVG vector artwork / architectural diagram generator
  app.post("/api/jarvis/generate-svg", async (req, res) => {
    try {
      const { prompt, style, filename } = req.body as {
        prompt?: string;
        style?: string;
        filename?: string;
      };

      if (!prompt || typeof prompt !== "string") {
        res.status(400).json({ error: "Visual prompt is required." });
        return;
      }

      const response = await generateContentResilient(ai, {
        model: PRIMARY_TEXT_MODEL,
        contents: `Design a high-detail, layered tactical sci-fi SVG schematic (viewBox="0 0 1200 750") for the specification below.
Prompt: ${prompt}
Style: ${style || "illustration"}
Rules:
- Return a valid standalone <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750" width="1200" height="750">.
- Use deep obsidian #050507 background with Crimson Red (#FF2E4C) and Platinum White (#F4F4F6) tactical circuit lines (strictly zero yellow or amber), <defs> gradients/glow filters, and crisp HUD labels.
- Never include external URLs or <script> tags.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          systemInstruction:
            "You are an award-winning technical illustrator and sci-fi HUD vector architect creating high-contrast multi-layered dark-ground SVG schematics.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              filename: { type: Type.STRING },
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              svg: { type: Type.STRING },
            },
            required: ["filename", "title", "summary", "svg"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim()) as {
        filename: string;
        title: string;
        summary: string;
        svg: string;
      };

      res.json({
        filename: filename || parsed.filename || "daemon_visual",
        title: parsed.title || "DÆMON Schematic",
        summary: parsed.summary || "Vector schematic synthesized.",
        svg: parsed.svg,
      });
    } catch (error) {
      const { status, message } = extractApiErrorInfo(error);
      console.error("SVG generation error:", error);
      res.status(status).json({ error: message });
    }
  });

  // Dedicated AI Image & Silhouette Generator Endpoint
  app.post("/api/jarvis/generate-image", async (req, res) => {
    try {
      const { prompt, style, isSilhouette, filename } = req.body as {
        prompt?: string;
        style?: string;
        isSilhouette?: boolean;
        filename?: string;
      };

      if (!prompt || typeof prompt !== "string") {
        res.status(400).json({ error: "Visual prompt is required." });
        return;
      }

      const silhouetteInstruction = isSilhouette
        ? "Focus: On a deep obsidian background (#050507), an anatomically accurate cybernetic human head and shoulders silhouette featuring Crimson Red (#FF2E4C) and Platinum White (#F4F4F6) optical glitch visor bands, wireframe traces, and HUD scanlines. Strictly no yellow, amber, or gold."
        : "Focus: Futuristic tactical HUD composition with obsidian ground (#050507), Crimson Red (#FF2E4C), and Platinum White (#F4F4F6) circuitry. Strictly no yellow or amber.";

      const response = await generateContentResilient(ai, {
        model: PRIMARY_TEXT_MODEL,
        contents: `Generate a high-detail tactical cyberpunk vector artwork (viewBox="0 0 1000 1000").
Prompt: ${prompt}
Style: ${style || "cyberpunk-silhouette"}
${silhouetteInstruction}

Requirements:
- Return a valid standalone <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" width="1000" height="1000">.
- Include <defs> linearGradient, radialGradient, and glow filters (feDropShadow, feGaussianBlur) with #050507 background, #FF2E4C crimson, and #F4F4F6 platinum accents. Strictly zero yellow or gold tones.
- No external URLs or <script> tags.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          systemInstruction:
            "You are a world-class tactical sci-fi concept artist and vector architect designing iconic crimson-and-obsidian cyber-optic silhouettes and HUD assets.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              svg: { type: Type.STRING },
            },
            required: ["title", "summary", "svg"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim()) as {
        title: string;
        summary: string;
        svg: string;
      };

      const base64Svg = Buffer.from(parsed.svg, "utf-8").toString("base64");
      const dataUrl = `data:image/svg+xml;base64,${base64Svg}`;

      res.json({
        ok: true,
        title: parsed.title || "Tactical Chrome Asset",
        summary: parsed.summary || "Monochrome HUD asset synthesized successfully.",
        filename: filename || "cyber_asset.svg",
        svg: parsed.svg,
        dataUrl,
      });
    } catch (error) {
      const { status, message } = extractApiErrorInfo(error);
      console.error("Image generation error:", error);
      res.status(status).json({ error: message });
    }
  });

  // Free Zero-Key AI Visual Test Endpoint (Pollinations.ai Flux -> base64 Data URL for CORS-free WebGL visor mapping)
  app.post("/api/jarvis/free-visual", async (req, res) => {
    try {
      const { prompt, seed } = req.body as {
        prompt?: string;
        seed?: number;
      };

      if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
        res.status(400).json({ error: "Visual prompt is required for free AI test." });
        return;
      }

      const safeSeed =
        typeof seed === "number" && Number.isFinite(seed)
          ? Math.abs(Math.floor(seed)) % 1000000
          : Math.floor(Math.random() * 900000) + 1000;

      const enhancedPrompt = `${prompt.trim()}, dark obsidian black background, crimson red #FF2E4C and platinum cybernetic glitch visor, high contrast scanlines, zero yellow, cinema VFX`;
      const pollinationsKey = process.env.POLLINATIONS_API_KEY?.trim();

      // 1) Try Pollinations (authenticated if POLLINATIONS_API_KEY is present, otherwise legacy anonymous endpoint)
      const pollinationsUrl = pollinationsKey
        ? `https://gen.pollinations.ai/image/${encodeURIComponent(enhancedPrompt)}?model=flux&width=1024&height=512&nologo=true&seed=${safeSeed}`
        : `https://image.pollinations.ai/prompt/${encodeURIComponent(enhancedPrompt)}?width=1024&height=512&model=flux&nologo=true&seed=${safeSeed}`;

      const pollinationsHeaders: Record<string, string> = {
        Accept: "image/*,*/*;q=0.8",
      };
      if (pollinationsKey) {
        pollinationsHeaders.Authorization = `Bearer ${pollinationsKey}`;
      }

      const upstream = await fetch(pollinationsUrl, {
        method: "GET",
        signal: AbortSignal.timeout(18000),
        headers: pollinationsHeaders,
      }).catch(() => null);

      if (upstream && upstream.ok) {
        const contentType = upstream.headers.get("content-type") || "image/jpeg";
        if (contentType.toLowerCase().startsWith("image/")) {
          const arrayBuf = await upstream.arrayBuffer();
          if (arrayBuf.byteLength >= 256) {
            const base64 = Buffer.from(arrayBuf).toString("base64");
            const mime = contentType.split(";")[0].trim();
            res.json({
              ok: true,
              provider: pollinationsKey
                ? "Pollinations.ai (Flux)"
                : "Pollinations.ai (Flux · Free)",
              seed: safeSeed,
              title: `FREE_AI_VISOR // #${safeSeed}`,
              summary: "Generated via Pollinations Flux API and ready for 3D visor projection.",
              dataUrl: `data:${mime};base64,${base64}`,
            });
            return;
          }
        }
      }

      // 2) Fallback: AI Horde anonymous crowdsourced GPU cluster (fast-check up to ~12s)
      const hordeSubmit = await fetch("https://aihorde.net/api/v2/generate/async", {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: {
          "Content-Type": "application/json",
          apikey: "0000000000",
        },
        body: JSON.stringify({
          prompt: enhancedPrompt,
          params: { width: 512, height: 512, steps: 14, n: 1 },
        }),
      }).catch(() => null);

      let hordeWaitHint = "";
      if (hordeSubmit && hordeSubmit.ok) {
        const { id } = (await hordeSubmit.json()) as { id?: string };
        if (id) {
          for (let attempt = 0; attempt < 4; attempt++) {
            await new Promise((r) => setTimeout(r, 2500));
            const statusRes = await fetch(
              `https://aihorde.net/api/v2/generate/status/${encodeURIComponent(id)}`,
              { signal: AbortSignal.timeout(8000) }
            ).catch(() => null);
            if (!statusRes || !statusRes.ok) break;
            const statusJson = (await statusRes.json()) as {
              done?: boolean;
              wait_time?: number;
              queue_position?: number;
              generations?: Array<{ img?: string }>;
            };
            if (statusJson.done && statusJson.generations?.[0]?.img) {
              const imgVal = statusJson.generations[0].img;
              if (imgVal.startsWith("http")) {
                const imgRes = await fetch(imgVal, { signal: AbortSignal.timeout(10000) });
                if (imgRes.ok) {
                  const buf = await imgRes.arrayBuffer();
                  const ct = (imgRes.headers.get("content-type") || "image/webp").split(";")[0];
                  res.json({
                    ok: true,
                    provider: "AI Horde (Anonymous GPU Cluster)",
                    seed: safeSeed,
                    title: `FREE_AI_VISOR // #${safeSeed}`,
                    summary: "Generated via zero-key AI Horde volunteer cluster and ready for 3D visor projection.",
                    dataUrl: `data:${ct};base64,${Buffer.from(buf).toString("base64")}`,
                  });
                  return;
                }
              } else {
                res.json({
                  ok: true,
                  provider: "AI Horde (Anonymous GPU Cluster)",
                  seed: safeSeed,
                  title: `FREE_AI_VISOR // #${safeSeed}`,
                  summary: "Generated via zero-key AI Horde volunteer cluster and ready for 3D visor projection.",
                  dataUrl: `data:image/webp;base64,${imgVal}`,
                });
                return;
              }
            }
            if (typeof statusJson.wait_time === "number" && statusJson.wait_time > 45) {
              hordeWaitHint = ` AI Horde anonymous queue wait is currently ~${Math.ceil(statusJson.wait_time / 60)} min.`;
              break;
            }
          }
        }
      }

      const pollinationsStatus = upstream ? `HTTP ${upstream.status}` : "unreachable";
      res.status(502).json({
        error: `Free zero-key image providers are currently gated or queued (Pollinations ${pollinationsStatus};${hordeWaitHint || " AI Horde busy"}). Use GEMINI VECTOR or UPLOAD TEXTURE, or configure POLLINATIONS_API_KEY.`,
      });
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "Free AI image service request timed out or failed.";
      console.error("Free visual endpoint error:", error);
      res.status(502).json({ error: msg });
    }
  });

  // Text & Vision command endpoint (Resilient Gemini + Function Calling)
  app.post("/api/jarvis/command", async (req, res) => {
    try {
      const { prompt, imageBase64, imageMimeType, history } = req.body as {
        prompt: string;
        imageBase64?: string;
        imageMimeType?: string;
        history?: Array<{ role: string; parts: Array<Record<string, unknown>> }>;
      };

      if (!prompt || typeof prompt !== "string") {
        res.status(400).json({ error: "Command prompt is required." });
        return;
      }

      const userParts: Array<Record<string, unknown>> = [];
      if (imageBase64) {
        userParts.push({
          inlineData: {
            mimeType: imageMimeType || "image/jpeg",
            data: imageBase64,
          },
        });
      }
      userParts.push({ text: prompt });

      const contents = [
        ...(Array.isArray(history) ? history.slice(-8) : []),
        { role: "user", parts: userParts },
      ];

      const response = await generateContentResilient(ai, {
        model: PRIMARY_TEXT_MODEL,
        contents: contents as never,
        config: {
          systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
          tools: [{ functionDeclarations: JARVIS_TOOLS }],
        },
      });

      const modelContent = response.candidates?.[0]?.content ?? null;
      const functionCalls = response.functionCalls ?? [];

      res.json({
        replyText: response.text ?? "",
        functionCalls,
        modelContent,
        userContent: { role: "user", parts: userParts },
      });
    } catch (error) {
      const { status, message } = extractApiErrorInfo(error);
      console.error("Command error:", error);
      res.status(status).json({ error: message });
    }
  });

  // Follow-up endpoint after client executes tools (Mac local or Preview)
  app.post("/api/jarvis/tool-followup", async (req, res) => {
    try {
      const { contents, functionResponses } = req.body as {
        contents: Array<Record<string, unknown>>;
        functionResponses: Array<{
          id?: string;
          name: string;
          response: Record<string, unknown>;
          imageBase64?: string;
        }>;
      };

      const responseParts: Array<Record<string, unknown>> = [];
      for (const fr of functionResponses) {
        responseParts.push({
          functionResponse: {
            id: fr.id,
            name: fr.name,
            response: fr.response,
          },
        });
        if (fr.imageBase64) {
          responseParts.push({
            inlineData: {
              mimeType: "image/jpeg",
              data: fr.imageBase64,
            },
          });
        }
      }

      const nextContents = [
        ...contents,
        {
          role: "user",
          parts: responseParts,
        },
      ];

      const response = await generateContentResilient(ai, {
        model: PRIMARY_TEXT_MODEL,
        contents: nextContents as never,
        config: {
          systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
          tools: [{ functionDeclarations: JARVIS_TOOLS }],
        },
      });

      res.json({
        replyText: response.text ?? "Execution complete, Operator.",
        modelContent: response.candidates?.[0]?.content ?? null,
      });
    } catch (error) {
      const { status, message } = extractApiErrorInfo(error);
      console.error("Tool followup error:", error);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === "production") {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);

  // Dedicated WebSocket server for Gemini Live API (/ws/jarvis-live)
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (request, socket, head) => {
    try {
      const url = new URL(
        request.url || "/",
        `http://${request.headers.host || "localhost"}`
      );
      if (url.pathname === "/ws/jarvis-live") {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit("connection", ws, request);
        });
      } else {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on("connection", async (clientWs: WebSocket, req) => {
    const url = new URL(
      req.url || "/",
      `http://${req.headers.host || "localhost"}`
    );
    const voiceName = url.searchParams.get("voice") || "Alnilam";

    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null =
      null;
    let isClosed = false;
    const pendingClientMessages: string[] = [];

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const dispatchClientMessage = (rawStr: string) => {
      if (!liveSession || isClosed) return;
      try {
        const msg = JSON.parse(rawStr) as {
          type: string;
          data?: string;
          mimeType?: string;
          text?: string;
          responses?: Array<{
            id?: string;
            name: string;
            response: Record<string, unknown>;
            imageBase64?: string;
          }>;
        };

        if (msg.type === "audio" && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (msg.type === "video" && msg.data) {
          liveSession.sendRealtimeInput({
            video: {
              data: msg.data,
              mimeType: msg.mimeType || "image/jpeg",
            },
          });
        } else if (msg.type === "text" && msg.text) {
          liveSession.sendRealtimeInput({ text: msg.text });
        } else if (msg.type === "tool_response" && Array.isArray(msg.responses)) {
          for (const resp of msg.responses) {
            if (resp.imageBase64) {
              liveSession.sendRealtimeInput({
                video: { data: resp.imageBase64, mimeType: "image/jpeg" },
              });
            }
          }
          liveSession.sendToolResponse({
            functionResponses: msg.responses.map((r) => ({
              id: r.id,
              name: r.name,
              response: r.response,
            })),
          });
        }
      } catch (parseErr) {
        console.error("WS client message error:", parseErr);
      }
    };

    clientWs.on("message", (raw) => {
      if (isClosed) return;
      const rawStr = raw.toString();
      if (!liveSession) {
        if (pendingClientMessages.length < 32) {
          pendingClientMessages.push(rawStr);
        }
        return;
      }
      dispatchClientMessage(rawStr);
    });

    clientWs.on("close", () => {
      isClosed = true;
      try {
        liveSession?.close();
      } catch {
        // ignore close errors
      }
    });

    try {
      liveSession = await liveAi.live.connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: JARVIS_TOOLS }],
          systemInstruction: JARVIS_SYSTEM_INSTRUCTION,
        },
        callbacks: {
          onopen: () => {
            if (!isClosed) {
              safeSend({ type: "ready", voiceName });
            }
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;

            if (content?.inputTranscription?.text) {
              safeSend({
                type: "input_transcript",
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              safeSend({
                type: "output_transcript",
                text: content.outputTranscription.text,
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({
                  type: "audio",
                  data: part.inlineData.data,
                });
              }
            }

            if (content?.interrupted) {
              safeSend({ type: "interrupted" });
            }

            if (content?.turnComplete) {
              safeSend({ type: "turn_complete" });
            }

            const calls = message.toolCall?.functionCalls ?? [];
            if (calls.length > 0) {
              safeSend({ type: "tool_call", calls });
            }
          },
          onerror: (err: unknown) => {
            const errMsg =
              err instanceof Error ? err.message : "Gemini Live session error.";
            safeSend({ type: "error", message: errMsg });
          },
          onclose: (ev?: { code?: number; reason?: string }) => {
            if (!isClosed) {
              safeSend({
                type: "session_closed",
                code: ev?.code,
                reason: ev?.reason,
              });
            }
          },
        },
      });

      if (isClosed) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        return;
      }

      while (pendingClientMessages.length > 0) {
        const queued = pendingClientMessages.shift();
        if (queued) dispatchClientMessage(queued);
      }
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : "Unable to establish Gemini Live link. Check API key configuration.";
      safeSend({ type: "error", message: errMsg });
      clientWs.close();
      return;
    }
  });

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`DÆMON HUD server listening on http://localhost:${PORT}`);
  });
}

startServer();
