import type { SystemMetrics } from "../shared/jarvisConfig.ts";

export const MAC_AGENT_URL = "http://127.0.0.1:8765";

export const DEFAULT_PREVIEW_METRICS: SystemMetrics = {
  cpuPercent: 14.2,
  memoryUsedGb: 4.68,
  memoryTotalGb: 8.0,
  memoryPercent: 58.5,
  batteryPercent: 86,
  isCharging: true,
  volumePercent: 45,
  activeApp: "DÆMON Cyber HUD",
  chipModel: "Apple M2",
  uptimeText: "3h 42m",
  source: "preview",
};

export async function checkMacAgentHealth(): Promise<{
  connected: boolean;
  metrics?: SystemMetrics;
  reason?: string;
}> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1200);
  const inIframe = window.self !== window.top;

  try {
    const res = await fetch(`${MAC_AGENT_URL}/health`, {
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        connected: false,
        reason: `Local agent returned HTTP ${res.status}.`,
      };
    }
    const data = (await res.json()) as {
      status?: string;
      metrics?: SystemMetrics;
    };
    return {
      connected: data.status === "ok",
      metrics: data.metrics,
    };
  } catch {
    return {
      connected: false,
      reason: inIframe
        ? "Preview iframe may block local 127.0.0.1 access, or the Python bridge is offline. Open in a new tab to connect."
        : "127.0.0.1:8765 did not respond. Verify daemon_mac_agent.py is running in Terminal.",
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export interface AirControlPayload {
  action:
    | "move"
    | "mouse_down"
    | "mouse_up"
    | "click"
    | "double_click"
    | "right_click"
    | "scroll"
    | "space_left"
    | "space_right"
    | "mission_control"
    | "volume_set";
  nx?: number;
  ny?: number;
  dx?: number;
  dy?: number;
  dragging?: boolean;
  level?: number;
}

let airMoveInFlight = false;
let pendingMovePayload: AirControlPayload | null = null;

export function sendAirControlEvent(payload: AirControlPayload): void {
  const isStreamEvent =
    payload.action === "move" || payload.action === "scroll";

  if (isStreamEvent && airMoveInFlight) {
    pendingMovePayload = payload;
    return;
  }

  const dispatch = (bodyPayload: AirControlPayload) => {
    if (bodyPayload.action === "move" || bodyPayload.action === "scroll") {
      airMoveInFlight = true;
    }

    void fetch(`${MAC_AGENT_URL}/air-control`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bodyPayload),
    })
      .catch(() => {
        // Ignore transient local agent disconnects during high-frequency tracking
      })
      .finally(() => {
        if (bodyPayload.action === "move" || bodyPayload.action === "scroll") {
          airMoveInFlight = false;
          if (pendingMovePayload) {
            const next = pendingMovePayload;
            pendingMovePayload = null;
            dispatch(next);
          }
        }
      });
  };

  dispatch(payload);
}

export async function executeJarvisTool(
  toolName: string,
  args: Record<string, unknown>,
  currentMetrics: SystemMetrics,
  preferMacLocal: boolean
): Promise<{
  mode: "mac-local" | "preview";
  ok: boolean;
  summary: string;
  responsePayload: Record<string, unknown>;
  updatedMetrics?: Partial<SystemMetrics>;
  imageBase64?: string;
  cameraSnapshotUrl?: string;
  researchSources?: Array<{
    title: string;
    uri: string;
  }>;
  codePreview?: {
    filename: string;
    language: string;
    code: string;
  };
  visualPreview?: {
    filename: string;
    title: string;
    svgDataUrl: string;
    pngBase64?: string;
  };
}> {
  if (toolName === "write_complex_code") {
    const res = await fetch("/api/jarvis/generate-code", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        task: args.task,
        language: args.language,
        filename: args.filename,
      }),
    });

    const data = (await res.json()) as {
      error?: string;
      filename?: string;
      language?: string;
      summary?: string;
      code?: string;
    };

    if (!res.ok || !data.code) {
      throw new Error(data.error || "Code synthesis failed.");
    }

    const filename = data.filename || String(args.filename || "daemon_module.py");
    const language = data.language || String(args.language || "python");
    const code = data.code;

    if (preferMacLocal) {
      try {
        const macRes = await fetch(`${MAC_AGENT_URL}/execute`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tool: "save_code_file",
            args: {
              filename,
              code,
              openInVsCode: args.openInVsCode ?? true,
            },
          }),
        });
        if (macRes.ok) {
          const macData = (await macRes.json()) as { summary: string; path?: string };
          return {
            mode: "mac-local",
            ok: true,
            summary: `${data.summary || "Code generated."} ${macData.summary}`,
            responsePayload: {
              ok: true,
              filename,
              language,
              savedPath: macData.path,
              summary: data.summary,
            },
            updatedMetrics: { activeApp: "Visual Studio Code", source: "mac-local" },
            codePreview: { filename, language, code },
          };
        }
      } catch {
        // Fallback to HUD preview below
      }
    }

    return {
      mode: "preview",
      ok: true,
      summary: `${data.summary || "Code synthesized on cloud node."} (${filename})`,
      responsePayload: {
        mode: "preview",
        filename,
        language,
        summary: data.summary,
      },
      codePreview: { filename, language, code },
    };
  }

  if (toolName === "generate_visual_asset") {
    const res = await fetch("/api/jarvis/generate-svg", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: args.prompt,
        style: args.style,
        filename: args.filename,
      }),
    });

    const data = (await res.json()) as {
      error?: string;
      filename?: string;
      title?: string;
      summary?: string;
      svg?: string;
    };

    if (!res.ok || !data.svg) {
      throw new Error(data.error || "Visual synthesis failed.");
    }

    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data.svg)}`;
    const pngBase64 = await renderSvgDataUrlToPngBase64(svgDataUrl);
    const filename = data.filename || String(args.filename || "daemon_visual");
    const title = data.title || "DÆMON Schematic";

    if (preferMacLocal) {
      try {
        const macRes = await fetch(`${MAC_AGENT_URL}/execute`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tool: "save_visual_file",
            args: {
              filename,
              svgText: data.svg,
              pngBase64,
            },
          }),
        });
        if (macRes.ok) {
          const macData = (await macRes.json()) as { summary: string; path?: string };
          return {
            mode: "mac-local",
            ok: true,
            summary: `${data.summary || title} ${macData.summary}`,
            responsePayload: {
              ok: true,
              title,
              savedPath: macData.path,
            },
            updatedMetrics: { activeApp: "Preview", source: "mac-local" },
            visualPreview: { filename, title, svgDataUrl, pngBase64 },
          };
        }
      } catch {
        // Fallback to HUD preview below
      }
    }

    return {
      mode: "preview",
      ok: true,
      summary: `${title} · ${data.summary || "Vector schematic generated."}`,
      responsePayload: {
        mode: "preview",
        title,
        filename,
      },
      visualPreview: { filename, title, svgDataUrl, pngBase64 },
    };
  }

  if (toolName === "web_research") {
    const query = String(args.query || "").trim();
    const res = await fetch("/api/jarvis/web-research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      summary?: string;
      sources?: Array<{ title: string; uri: string }>;
    };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || "Web research failed.");
    }

    const reportText = data.summary || "Araştırma tamamlandı.";
    const sources = Array.isArray(data.sources) ? data.sources : [];
    let savedPath: string | undefined;

    if (args.saveReport && preferMacLocal) {
      try {
        const mdFilename = String(args.filename || `research_${Date.now()}.md`);
        const mdContent = [
          `# DÆMON Web Research Briefing`,
          `**Query:** ${query}`,
          `**Timestamp:** ${new Date().toISOString()}`,
          ``,
          reportText,
          ``,
          sources.length > 0 ? `## Grounded Sources` : "",
          ...sources.map((s) => `- [${s.title}](${s.uri})`),
        ].join("\n");

        const macRes = await fetch(`${MAC_AGENT_URL}/execute`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tool: "save_code_file",
            args: {
              filename: mdFilename,
              code: mdContent,
              openInVsCode: false,
            },
          }),
        });
        if (macRes.ok) {
          const macData = (await macRes.json()) as { path?: string };
          savedPath = macData.path;
        }
      } catch {
        // Non-fatal if Mac save is unavailable
      }
    }

    return {
      mode: savedPath ? "mac-local" : "preview",
      ok: true,
      summary: savedPath
        ? `${reportText}\n\nRapor kaydedildi: ${savedPath}`
        : reportText,
      responsePayload: {
        ok: true,
        query,
        summary: reportText,
        sources,
        savedPath,
      },
      researchSources: sources,
    };
  }

  if (toolName === "manage_operator_memory") {
    const action = String(args.action || "list").toLowerCase();
    if (action === "add") {
      const content = String(args.content || "").trim();
      const res = await fetch("/api/daemon/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: content,
          category: args.category || "task",
          priority: args.priority || "normal",
        }),
      });
      const data = (await res.json()) as { ok?: boolean; item?: { id: string; text: string }; error?: string };
      if (!res.ok) throw new Error(data.error || "Memory add failed.");
      return {
        mode: "preview",
        ok: true,
        summary: `Operatör hafızasına eklendi: "${data.item?.text || content}"`,
        responsePayload: { ok: true, action: "add", item: data.item },
      };
    }

    if (action === "complete") {
      const targetId = String(args.id || "match");
      const res = await fetch(`/api/daemon/memory/${encodeURIComponent(targetId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ done: true, text: args.content }),
      });
      const data = (await res.json()) as { ok?: boolean; item?: { text: string }; error?: string };
      if (!res.ok) throw new Error(data.error || "Memory update failed.");
      return {
        mode: "preview",
        ok: true,
        summary: `Görev tamamlandı olarak işaretlendi: "${data.item?.text || targetId}"`,
        responsePayload: { ok: true, action: "complete", item: data.item },
      };
    }

    if (action === "delete") {
      let targetId = String(args.id || "");
      if (!targetId && args.content) {
        const listRes = await fetch("/api/daemon/memory");
        const listData = (await listRes.json()) as { items?: Array<{ id: string; text: string }> };
        const q = String(args.content).toLowerCase();
        targetId = listData.items?.find((i) => i.text.toLowerCase().includes(q))?.id || "";
      }
      if (!targetId) throw new Error("Silinecek kayıt bulunamadı.");
      const res = await fetch(`/api/daemon/memory/${encodeURIComponent(targetId)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Memory delete failed.");
      return {
        mode: "preview",
        ok: true,
        summary: "Kayıt operatör hafızasından silindi.",
        responsePayload: { ok: true, action: "delete", id: targetId },
      };
    }

    const res = await fetch("/api/daemon/memory");
    const data = (await res.json()) as { items?: Array<{ id: string; text: string; category: string; priority: string; done: boolean }> };
    const items = data.items || [];
    const pending = items.filter((i) => !i.done);
    return {
      mode: "preview",
      ok: true,
      summary: `Operatör Hafızası: ${pending.length} bekleyen, ${items.length - pending.length} tamamlanan kayıt.`,
      responsePayload: { ok: true, action: "list", pendingCount: pending.length, items },
    };
  }

  if (preferMacLocal) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(`${MAC_AGENT_URL}/execute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: toolName, args }),
        signal: controller.signal,
      });

      if (res.ok) {
        const data = (await res.json()) as {
          ok: boolean;
          summary: string;
          metrics?: SystemMetrics;
          volumePercent?: number;
          appName?: string;
          imageBase64?: string;
          [key: string]: unknown;
        };

        const updatedMetrics: Partial<SystemMetrics> | undefined = data.metrics
          ? data.metrics
          : typeof data.volumePercent === "number"
            ? { volumePercent: data.volumePercent, source: "mac-local" }
            : typeof data.appName === "string"
              ? { activeApp: data.appName, source: "mac-local" }
              : undefined;

        return {
          mode: "mac-local",
          ok: true,
          summary: data.summary,
          responsePayload: data,
          updatedMetrics,
          imageBase64: data.imageBase64,
        };
      }
    } catch {
      // Fall through to preview execution if Mac agent became unreachable
    } finally {
      window.clearTimeout(timer);
    }
  }

  // Preview mode deterministic execution (when local Mac agent isn't running)
  switch (toolName) {
    case "get_system_status": {
      const metrics: SystemMetrics = {
        ...currentMetrics,
        cpuPercent: Number((11 + Math.random() * 9).toFixed(1)),
        memoryUsedGb: Number((4.4 + Math.random() * 0.7).toFixed(2)),
        memoryPercent: Number((55 + Math.random() * 8).toFixed(1)),
        source: "preview",
      };
      return {
        mode: "preview",
        ok: true,
        summary: `Preview diagnostics acquired: CPU ${metrics.cpuPercent}%, RAM ${metrics.memoryUsedGb}/8 GB.`,
        responsePayload: {
          mode: "preview",
          note: "Local Mac Agent offline; returning simulated M2 telemetry.",
          metrics,
        },
        updatedMetrics: metrics,
      };
    }

    case "open_application": {
      const appName = String(args.appName || "Visual Studio Code");
      return {
        mode: "preview",
        ok: true,
        summary: `[Preview] Verified launch sequence for ${appName}.`,
        responsePayload: {
          mode: "preview",
          action: "open_application",
          appName,
          message: `Simulated launching '${appName}'. Start daemon_mac_agent.py for live macOS execution.`,
        },
        updatedMetrics: { activeApp: appName },
      };
    }

    case "launch_work_mode": {
      const mode = String(args.mode || "coding");
      const apps =
        mode === "focus"
          ? ["Notes", "Spotify"]
          : mode === "demo"
            ? ["Google Chrome", "Visual Studio Code"]
            : ["Visual Studio Code", "Terminal", "Google Chrome"];
      return {
        mode: "preview",
        ok: true,
        summary: `[Preview] Initialized '${mode}' workspace (${apps.join(", ")}).`,
        responsePayload: {
          mode: "preview",
          preset: mode,
          apps,
        },
        updatedMetrics: { activeApp: apps[0] },
      };
    }

    case "set_system_volume": {
      const level = Math.max(0, Math.min(100, Number(args.level ?? 40)));
      return {
        mode: "preview",
        ok: true,
        summary: `[Preview] System audio routed to ${level}%.`,
        responsePayload: {
          mode: "preview",
          volumePercent: level,
        },
        updatedMetrics: { volumePercent: level },
      };
    }

    case "create_project_folder": {
      const folderName = String(args.folderName || "daemon-demo");
      return {
        mode: "preview",
        ok: true,
        summary: `[Preview] Prepared directory scaffold: ~/Desktop/${folderName}`,
        responsePayload: {
          mode: "preview",
          path: `~/Desktop/${folderName}`,
          createdFiles: ["README.md"],
        },
      };
    }

    case "media_control": {
      const action = String(args.action || "play_pause");
      return {
        mode: "preview",
        ok: true,
        summary: `[Preview] Media transport dispatched: ${action}`,
        responsePayload: {
          mode: "preview",
          action,
        },
      };
    }

    case "capture_and_analyze_screen": {
      const question = String(args.question || "Summarize screen context.");
      return {
        mode: "preview",
        ok: true,
        summary: `[Preview] Screen inspection queued (${question}).`,
        responsePayload: {
          mode: "preview",
          note: "With the local Mac Agent online, live macOS screencapture is sent directly. In preview mode, attach an image using the console upload button.",
          question,
        },
      };
    }

    case "open_web_url": {
      const urlOrQuery = String(args.urlOrQuery || "");
      return {
        mode: "preview",
        ok: true,
        summary: `[Preview] Verified browser route: ${urlOrQuery}`,
        responsePayload: {
          mode: "preview",
          urlOrQuery,
        },
      };
    }

    case "list_data_files": {
      return {
        mode: "preview",
        ok: true,
        summary: "[Preview] Listed sample datasets (connect Mac Agent for live local scan).",
        responsePayload: {
          mode: "preview",
          files: [
            { name: "sales_report.xlsx", path: "~/Desktop/sales_report.xlsx", ext: ".xlsx" },
            { name: "daemon_demo.db", path: "~/Desktop/daemon-data/daemon_demo.db", ext: ".db" },
          ],
        },
      };
    }

    case "inspect_excel_or_csv": {
      const filePath = String(args.filePath || "sales_report.xlsx");
      return {
        mode: "preview",
        ok: true,
        summary: `[Preview] Queued dataset inspection: ${filePath}`,
        responsePayload: {
          mode: "preview",
          filePath,
          note: "Connect Mac Agent to read local Excel/CSV spreadsheets.",
        },
      };
    }

    case "create_excel_report": {
      const filename = String(args.filename || "daemon_report.xlsx");
      return {
        mode: "preview",
        ok: true,
        summary: `[Preview] Prepared Excel export template: ~/Desktop/daemon-data/${filename}`,
        responsePayload: {
          mode: "preview",
          filename,
          headers: args.headers || [],
        },
      };
    }

    case "query_sqlite_database": {
      const dbPath = String(args.dbPath || "daemon_demo.db");
      return {
        mode: "preview",
        ok: true,
        summary: `[Preview] Verified SQLite query target: ${dbPath}`,
        responsePayload: {
          mode: "preview",
          dbPath,
          sqlQuery: args.sqlQuery || "SCHEMA",
        },
      };
    }

    default:
      return {
        mode: "preview",
        ok: false,
        summary: `Unknown tool: ${toolName}`,
        responsePayload: { error: `Unknown tool: ${toolName}` },
      };
  }
}

async function renderSvgDataUrlToPngBase64(
  svgDataUrl: string
): Promise<string | undefined> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 1200;
        canvas.height = 750;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(undefined);
          return;
        }
        ctx.fillStyle = "#07090E";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/png");
        resolve(dataUrl.split(",")[1]);
      } catch {
        resolve(undefined);
      }
    };
    img.onerror = () => resolve(undefined);
    img.src = svgDataUrl;
  });
}
