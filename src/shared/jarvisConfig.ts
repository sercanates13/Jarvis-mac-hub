export interface SystemMetrics {
  cpuPercent: number;
  memoryUsedGb: number;
  memoryTotalGb: number;
  memoryPercent: number;
  batteryPercent: number | null;
  isCharging: boolean;
  volumePercent: number;
  activeApp: string;
  chipModel: string;
  uptimeText: string;
  source: "mac-local" | "preview";
}

export interface ToolExecutionLog {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: "running" | "success" | "error";
  mode: "mac-local" | "preview";
  resultSummary: string;
  timestamp: string;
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
  cameraSnapshotUrl?: string;
  researchSources?: Array<{
    title: string;
    uri: string;
  }>;
}

export interface ChatTimelineItem {
  id: string;
  role: "user" | "jarvis" | "tool";
  text: string;
  timestamp: string;
  toolLog?: ToolExecutionLog;
  attachmentPreview?: string;
}

export type JarvisCoreState =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "executing"
  | "error";

export interface DemoScenario {
  id: string;
  title: string;
  durationSec: number;
  spokenPrompt: string;
  expectedTools: string[];
  cameraTip: string;
}

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "system-brief",
    title: "01. M2 Hardware & Memory Telemetry",
    durationSec: 12,
    spokenPrompt: "DÆMON, run a full diagnostic on CPU load and 8 GB unified memory.",
    expectedTools: ["get_system_status"],
    cameraTip: "Show the left PCB processor panel updating live CPU and RAM gauges while DÆMON responds.",
  },
  {
    id: "work-mode",
    title: "02. Tactical Coding Workspace",
    durationSec: 15,
    spokenPrompt: "DÆMON, initialize coding mode. Launch VS Code and Terminal.",
    expectedTools: ["launch_work_mode"],
    cameraTip: "Capture VS Code and Terminal launching simultaneously on macOS within 2 seconds.",
  },
  {
    id: "folder-scaffold",
    title: "03. Desktop Project Scaffold",
    durationSec: 12,
    spokenPrompt: "Create a new project directory named daemon-demo on my Desktop.",
    expectedTools: ["create_project_folder"],
    cameraTip: "Highlight the new folder appearing immediately on the macOS Desktop.",
  },
  {
    id: "volume-media",
    title: "04. Audio & Media Routing",
    durationSec: 10,
    spokenPrompt: "Set system volume to 35 percent and launch Spotify.",
    expectedTools: ["set_system_volume", "open_application"],
    cameraTip: "Show the macOS menu bar volume indicator adjusting in sync with the HUD energy bar.",
  },
  {
    id: "screen-vision",
    title: "05. Optical Screen Analysis",
    durationSec: 18,
    spokenPrompt: "Analyze my current screen, summarize active windows, and recommend the next step.",
    expectedTools: ["capture_and_analyze_screen"],
    cameraTip: "Have code or a repository open on screen while DÆMON inspects and briefs you aloud.",
  },
];

export const MAC_AGENT_PYTHON_SCRIPT = `"""
DÆMON macOS Yerel Ajanı (2022 MacBook Pro M2 / 8 GB RAM için optimize)
Hafif FastAPI köprüsü (~35 MB RAM). Yapay zeka modeli içermez, sadece güvenli macOS araçlarını çalıştırır.

Kurulum:
  pip3 install fastapi uvicorn psutil openpyxl

Çalıştırma:
  python3 daemon_mac_agent.py
"""

import ctypes
import os
import subprocess
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional

import psutil
from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import uvicorn

app = FastAPI(title="DÆMON macOS Local Agent", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_private_network_header(request, call_next):
    if request.method == "OPTIONS":
        return Response(
            status_code=204,
            headers={
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": "*",
                "Access-Control-Allow-Private-Network": "true",
            },
        )
    response = await call_next(request)
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response

ALLOWED_APPS = {
    "Visual Studio Code",
    "Google Chrome",
    "Safari",
    "Spotify",
    "Terminal",
    "Finder",
    "Notes",
    "System Settings",
}


class ExecuteRequest(BaseModel):
    tool: str
    args: Dict[str, Any] = {}


class AirControlRequest(BaseModel):
    action: str
    nx: Optional[float] = None
    ny: Optional[float] = None
    dx: Optional[float] = 0
    dy: Optional[float] = 0
    dragging: bool = False
    level: Optional[int] = None


class CGPoint(ctypes.Structure):
    _fields_ = [("x", ctypes.c_double), ("y", ctypes.c_double)]


class CGSize(ctypes.Structure):
    _fields_ = [("width", ctypes.c_double), ("height", ctypes.c_double)]


class CGRect(ctypes.Structure):
    _fields_ = [("origin", CGPoint), ("size", CGSize)]


_cg = ctypes.CDLL("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics")
_cf = ctypes.CDLL("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")

_cg.CGMainDisplayID.restype = ctypes.c_uint32
_cg.CGDisplayPixelsWide.argtypes = [ctypes.c_uint32]
_cg.CGDisplayPixelsWide.restype = ctypes.c_size_t
_cg.CGDisplayPixelsHigh.argtypes = [ctypes.c_uint32]
_cg.CGDisplayPixelsHigh.restype = ctypes.c_size_t
_cg.CGGetActiveDisplayList.argtypes = [
    ctypes.c_uint32,
    ctypes.POINTER(ctypes.c_uint32),
    ctypes.POINTER(ctypes.c_uint32),
]
_cg.CGGetActiveDisplayList.restype = ctypes.c_int32
_cg.CGDisplayBounds.argtypes = [ctypes.c_uint32]
_cg.CGDisplayBounds.restype = CGRect
_cg.CGEventCreate.argtypes = [ctypes.c_void_p]
_cg.CGEventCreate.restype = ctypes.c_void_p
_cg.CGEventCreateMouseEvent.argtypes = [ctypes.c_void_p, ctypes.c_uint32, CGPoint, ctypes.c_uint32]
_cg.CGEventCreateMouseEvent.restype = ctypes.c_void_p
_cg.CGEventSetType.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
_cg.CGEventSetIntegerValueField.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_int64]
_cg.CGEventPost.argtypes = [ctypes.c_uint32, ctypes.c_void_p]
_cf.CFRelease.argtypes = [ctypes.c_void_p]

_last_cursor_pos = CGPoint(400.0, 300.0)
_display_cache = {"t": 0.0, "rects": [], "bbox": (0.0, 0.0, 1440.0, 900.0)}


def _get_display_geometry():
    now = time.time()
    if now - _display_cache["t"] < 4.0 and _display_cache["rects"]:
        return _display_cache["rects"], _display_cache["bbox"]

    rects = []
    try:
        max_displays = 16
        arr = (ctypes.c_uint32 * max_displays)()
        count = ctypes.c_uint32(0)
        err = _cg.CGGetActiveDisplayList(max_displays, arr, ctypes.byref(count))
        if err == 0 and count.value > 0:
            for i in range(int(count.value)):
                r = _cg.CGDisplayBounds(arr[i])
                if r.size.width > 0 and r.size.height > 0:
                    rects.append((float(r.origin.x), float(r.origin.y), float(r.size.width), float(r.size.height)))
    except Exception:
        rects = []

    if not rects:
        did = _cg.CGMainDisplayID()
        w = max(1.0, float(_cg.CGDisplayPixelsWide(did)))
        h = max(1.0, float(_cg.CGDisplayPixelsHigh(did)))
        rects = [(0.0, 0.0, w, h)]

    min_x = min(r[0] for r in rects)
    min_y = min(r[1] for r in rects)
    max_x = max(r[0] + r[2] for r in rects)
    max_y = max(r[1] + r[3] for r in rects)
    bbox = (min_x, min_y, max_x, max_y)
    _display_cache["t"] = now
    _display_cache["rects"] = rects
    _display_cache["bbox"] = bbox
    return rects, bbox


def _clamp_to_displays(x: float, y: float, rects) -> CGPoint:
    for rx, ry, rw, rh in rects:
        if rx <= x <= rx + rw - 1 and ry <= y <= ry + rh - 1:
            return CGPoint(x, y)
    # Snap to nearest display rectangle if monitors have different widths/offsets
    best_pt = CGPoint(x, y)
    best_dist = float("inf")
    for rx, ry, rw, rh in rects:
        cx = max(rx, min(rx + rw - 1, x))
        cy = max(ry, min(ry + rh - 1, y))
        d = (cx - x) ** 2 + (cy - y) ** 2
        if d < best_dist:
            best_dist = d
            best_pt = CGPoint(cx, cy)
    return best_pt


def _norm_to_point(nx: Optional[float], ny: Optional[float]) -> CGPoint:
    global _last_cursor_pos
    if nx is None or ny is None:
        return _last_cursor_pos
    rects, (min_x, min_y, max_x, max_y) = _get_display_geometry()
    # Map comfortable inner 12%..88% camera box across ALL connected displays
    cx = max(0.0, min(1.0, (float(nx) - 0.12) / 0.76))
    cy = max(0.0, min(1.0, (float(ny) - 0.12) / 0.76))
    raw_x = min_x + cx * max(1.0, (max_x - min_x) - 1.0)
    raw_y = min_y + cy * max(1.0, (max_y - min_y) - 1.0)
    pt = _clamp_to_displays(raw_x, raw_y, rects)
    _last_cursor_pos = pt
    return pt


def _post_mouse_event(ev_type: int, pt: CGPoint, button: int = 0, click_state: int = 1) -> None:
    ev = _cg.CGEventCreateMouseEvent(None, ev_type, pt, button)
    if ev:
        if click_state > 1:
            _cg.CGEventSetIntegerValueField(ev, 1, click_state)
        _cg.CGEventPost(0, ev)
        _cf.CFRelease(ev)


def _post_scroll_event(dy_px: int, dx_px: int = 0) -> None:
    ev = _cg.CGEventCreate(None)
    if ev:
        _cg.CGEventSetType(ev, 22)
        _cg.CGEventSetIntegerValueField(ev, 88, 1)
        _cg.CGEventSetIntegerValueField(ev, 96, int(dy_px))
        _cg.CGEventSetIntegerValueField(ev, 97, int(dx_px))
        _cg.CGEventSetIntegerValueField(ev, 11, int(dy_px / 10))
        _cg.CGEventSetIntegerValueField(ev, 12, int(dx_px / 10))
        _cg.CGEventPost(0, ev)
        _cf.CFRelease(ev)


def run_osascript(script: str) -> str:
    res = subprocess.run(
        ["osascript", "-e", script],
        capture_output=True,
        text=True,
        timeout=8,
    )
    if res.returncode != 0:
        raise RuntimeError(res.stderr.strip() or "osascript error")
    return res.stdout.strip()


def get_system_metrics() -> Dict[str, Any]:
    mem = psutil.virtual_memory()
    cpu = psutil.cpu_percent(interval=0.2)
    battery = psutil.sensors_battery()
    uptime_sec = int(time.time() - psutil.boot_time())
    hours, rem = divmod(uptime_sec, 3600)
    mins, _ = divmod(rem, 60)

    try:
        vol_out = run_osascript("output volume of (get volume settings)")
        volume_percent = int(vol_out)
    except Exception:
        volume_percent = 50

    try:
        active_app = run_osascript(
            'tell application "System Events" to get name of first application process whose frontmost is true'
        )
    except Exception:
        active_app = "macOS"

    return {
        "cpuPercent": round(cpu, 1),
        "memoryUsedGb": round(mem.used / (1024 ** 3), 2),
        "memoryTotalGb": round(mem.total / (1024 ** 3), 2),
        "memoryPercent": round(mem.percent, 1),
        "batteryPercent": round(battery.percent) if battery else None,
        "isCharging": bool(battery.power_plugged) if battery else True,
        "volumePercent": volume_percent,
        "activeApp": active_app,
        "chipModel": "Apple M2",
        "uptimeText": f"{hours}s {mins}dk",
        "source": "mac-local",
    }


ANSI_CYAN = "\\033[96m"
ANSI_GREEN = "\\033[92m"
ANSI_AMBER = "\\033[93m"
ANSI_RED = "\\033[91m"
ANSI_DIM = "\\033[2m"
ANSI_RESET = "\\033[0m"


def format_compact_args(args: Dict[str, Any]) -> str:
    if not args:
        return "-"
    parts = []
    for k, v in list(args.items())[:3]:
        raw = str(v)
        if k in ("code", "pngBase64", "svgText", "rowsJson") and len(raw) > 24:
            val_str = f"<{len(raw)} chars>"
        elif len(raw) > 36:
            val_str = raw[:33] + "..."
        else:
            val_str = raw
        parts.append(f"{k}={val_str}")
    text = ", ".join(parts)
    return text[:96] + ("..." if len(text) > 96 else "")


def log_agent_event(tool: str, args: Dict[str, Any], ok: bool, elapsed_ms: float, detail: str = "") -> None:
    ts = datetime.now().strftime("%H:%M:%S")
    status_color = ANSI_GREEN if ok else ANSI_RED
    status_label = "OK " if ok else "ERR"
    compact_args = format_compact_args(args)
    short_detail = (detail[:76] + "...") if len(detail) > 79 else detail
    print(
        f"{ANSI_DIM}[{ts}]{ANSI_RESET} {ANSI_CYAN}-> {tool}{ANSI_RESET} ({compact_args}) | "
        f"{status_color}{status_label}{ANSI_RESET} | {ANSI_AMBER}{elapsed_ms:.0f}ms{ANSI_RESET} | {short_detail}",
        flush=True,
    )


@app.get("/health")
def health():
    return {"status": "ok", "platform": "macOS", "metrics": get_system_metrics()}


@app.post("/air-control")
def air_control(req: AirControlRequest):
    act = req.action
    if act == "move":
        pt = _norm_to_point(req.nx, req.ny)
        _post_mouse_event(6 if req.dragging else 5, pt, 0)
        return {"ok": True}

    if act == "mouse_down":
        pt = _norm_to_point(req.nx, req.ny)
        _post_mouse_event(1, pt, 0)
        log_agent_event("air_mouse_down", {"x": round(pt.x), "y": round(pt.y)}, True, 1.0, "Sol basılı tutuldu")
        return {"ok": True}

    if act == "mouse_up":
        pt = _norm_to_point(req.nx, req.ny)
        _post_mouse_event(2, pt, 0)
        log_agent_event("air_mouse_up", {"x": round(pt.x), "y": round(pt.y)}, True, 1.0, "Sol bırakıldı")
        return {"ok": True}

    if act == "click":
        pt = _norm_to_point(req.nx, req.ny)
        _post_mouse_event(1, pt, 0)
        _post_mouse_event(2, pt, 0)
        log_agent_event("air_click", {"x": round(pt.x), "y": round(pt.y)}, True, 2.0, "Sol tık")
        return {"ok": True}

    if act == "double_click":
        pt = _norm_to_point(req.nx, req.ny)
        _post_mouse_event(1, pt, 0, 1)
        _post_mouse_event(2, pt, 0, 1)
        _post_mouse_event(1, pt, 0, 2)
        _post_mouse_event(2, pt, 0, 2)
        log_agent_event("air_double_click", {"x": round(pt.x), "y": round(pt.y)}, True, 3.0, "Çift tık")
        return {"ok": True}

    if act == "right_click":
        pt = _norm_to_point(req.nx, req.ny)
        _post_mouse_event(3, pt, 1)
        _post_mouse_event(4, pt, 1)
        log_agent_event("air_right_click", {"x": round(pt.x), "y": round(pt.y)}, True, 2.0, "Sağ tık")
        return {"ok": True}

    if act == "scroll":
        _post_scroll_event(int(req.dy or 0), int(req.dx or 0))
        return {"ok": True}

    t0 = time.perf_counter()
    if act == "space_left":
        run_osascript('tell application "System Events" to key code 123 using control down')
        log_agent_event("air_space_left", {}, True, (time.perf_counter() - t0) * 1000, "Önceki masaüstü")
        return {"ok": True}

    if act == "space_right":
        run_osascript('tell application "System Events" to key code 124 using control down')
        log_agent_event("air_space_right", {}, True, (time.perf_counter() - t0) * 1000, "Sonraki masaüstü")
        return {"ok": True}

    if act == "mission_control":
        subprocess.Popen(["open", "-a", "Mission Control"])
        log_agent_event("air_mission_control", {}, True, (time.perf_counter() - t0) * 1000, "Mission Control açıldı")
        return {"ok": True}

    if act == "volume_set":
        level = max(0, min(100, int(req.level if req.level is not None else 50)))
        run_osascript(f"set volume output volume {level}")
        log_agent_event("air_volume", {"level": level}, True, (time.perf_counter() - t0) * 1000, f"Ses %{level}")
        return {"ok": True}

    raise HTTPException(status_code=400, detail=f"Bilinmeyen air-control komutu: {act}")


@app.post("/execute")
def execute_tool(req: ExecuteRequest):
    tool = req.tool
    args = req.args or {}
    t0 = time.perf_counter()
    try:
        result = _dispatch_tool(tool, args)
        elapsed_ms = (time.perf_counter() - t0) * 1000
        log_agent_event(tool, args, True, elapsed_ms, str(result.get("summary", "Tamamlandı")))
        return result
    except HTTPException as exc:
        elapsed_ms = (time.perf_counter() - t0) * 1000
        log_agent_event(tool, args, False, elapsed_ms, str(exc.detail))
        raise
    except Exception as exc:
        elapsed_ms = (time.perf_counter() - t0) * 1000
        log_agent_event(tool, args, False, elapsed_ms, str(exc))
        raise HTTPException(status_code=500, detail=str(exc))


def _dispatch_tool(tool: str, args: Dict[str, Any]) -> Dict[str, Any]:
    if tool == "get_system_status":
        metrics = get_system_metrics()
        return {"ok": True, "summary": "Gerçek macOS sistem metrikleri alındı.", "metrics": metrics}

    if tool == "open_application":
        app_name = str(args.get("appName", "")).strip()
        if app_name not in ALLOWED_APPS:
            raise HTTPException(
                status_code=400,
                detail=f"Güvenlik listesi dışında uygulama: {app_name}",
            )
        subprocess.Popen(["open", "-a", app_name])
        return {"ok": True, "summary": f"{app_name} başlatıldı.", "appName": app_name}

    if tool == "launch_work_mode":
        mode = str(args.get("mode", "coding"))
        presets = {
            "coding": ["Visual Studio Code", "Terminal", "Google Chrome"],
            "demo": ["Google Chrome", "Visual Studio Code"],
            "focus": ["Notes", "Spotify"],
        }
        apps = presets.get(mode, ["Visual Studio Code", "Terminal"])
        for app_name in apps:
            subprocess.Popen(["open", "-a", app_name])
        return {"ok": True, "summary": f"{mode} modu için {', '.join(apps)} açıldı.", "apps": apps}

    if tool == "set_system_volume":
        level = max(0, min(100, int(args.get("level", 40))))
        run_osascript(f"set volume output volume {level}")
        return {"ok": True, "summary": f"Sistem sesi %{level} olarak ayarlandı.", "volumePercent": level}

    if tool == "create_project_folder":
        raw_name = str(args.get("folderName", "daemon-project")).strip()
        safe_name = "".join(c for c in raw_name if c.isalnum() or c in ("-", "_")) or "daemon-project"
        desktop = Path.home() / "Desktop"
        target = desktop / safe_name
        target.mkdir(parents=True, exist_ok=True)
        readme = target / "README.md"
        if not readme.exists():
            readme.write_text(f"# {safe_name}\\n\\nDÆMON macOS ajanı tarafından oluşturuldu.\\n", encoding="utf-8")
        return {"ok": True, "summary": f"Masaüstünde '{safe_name}' klasörü oluşturuldu.", "path": str(target)}

    if tool == "media_control":
        action = str(args.get("action", "play_pause"))
        if action == "next":
            run_osascript('tell application "Spotify" to next track')
        elif action == "previous":
            run_osascript('tell application "Spotify" to previous track')
        else:
            run_osascript('tell application "Spotify" to playpause')
        return {"ok": True, "summary": f"Medya komutu uygulandı: {action}"}

    if tool == "capture_and_analyze_screen":
        import base64
        import tempfile
        with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as tmp:
            tmp_path = tmp.name
        subprocess.run(["screencapture", "-x", "-t", "jpg", tmp_path], check=True, timeout=6)
        data = Path(tmp_path).read_bytes()
        os.unlink(tmp_path)
        b64 = base64.b64encode(data).decode("ascii")
        return {
            "ok": True,
            "summary": "Ekran görüntüsü alındı ve Gemini'ye iletildi.",
            "imageBase64": b64,
            "mimeType": "image/jpeg",
        }

    if tool == "save_code_file":
        raw_name = Path(str(args.get("filename", "daemon_module.py"))).name
        safe_name = "".join(c for c in raw_name if c.isalnum() or c in ("-", "_", ".")) or "daemon_module.py"
        code_dir = Path.home() / "Desktop" / "daemon-code"
        code_dir.mkdir(parents=True, exist_ok=True)
        target = code_dir / safe_name
        target.write_text(str(args.get("code", "")), encoding="utf-8")
        if args.get("openInVsCode", True):
            subprocess.Popen(["open", "-a", "Visual Studio Code", str(target)])
        return {
            "ok": True,
            "summary": f"Kod MacBook'a kaydedildi ve VS Code'da açıldı: ~/Desktop/daemon-code/{safe_name}",
            "path": str(target),
        }

    if tool == "save_visual_file":
        import base64
        raw_name = Path(str(args.get("filename", "daemon_visual.png"))).name
        safe_stem = "".join(c for c in Path(raw_name).stem if c.isalnum() or c in ("-", "_")) or "daemon_visual"
        art_dir = Path.home() / "Desktop" / "daemon-art"
        art_dir.mkdir(parents=True, exist_ok=True)
        png_b64 = args.get("pngBase64")
        svg_text = args.get("svgText")
        opened_target = None
        if png_b64:
            png_target = art_dir / f"{safe_stem}.png"
            png_target.write_bytes(base64.b64decode(str(png_b64)))
            opened_target = png_target
        if svg_text:
            svg_target = art_dir / f"{safe_stem}.svg"
            svg_target.write_text(str(svg_text), encoding="utf-8")
            if not opened_target:
                opened_target = svg_target
        if opened_target:
            subprocess.Popen(["open", "-a", "Preview", str(opened_target)])
        return {
            "ok": True,
            "summary": f"Görsel Masaüstüne kaydedildi ve Preview ile açıldı: ~/Desktop/daemon-art/{opened_target.name if opened_target else safe_stem}",
            "path": str(opened_target) if opened_target else str(art_dir),
        }

    if tool == "open_web_url":
        from urllib.parse import quote_plus
        raw_input = str(args.get("urlOrQuery", "")).strip()
        browser = str(args.get("browser", "Google Chrome")).strip()
        if browser not in ("Google Chrome", "Safari"):
            browser = "Google Chrome"
        if raw_input.startswith("http://") or raw_input.startswith("https://"):
            target_url = raw_input
        elif "." in raw_input and " " not in raw_input:
            target_url = f"https://{raw_input}"
        elif "youtube" in raw_input.lower():
            q = raw_input.lower().replace("youtube", "").strip() or raw_input
            target_url = f"https://www.youtube.com/results?search_query={quote_plus(q)}"
        else:
            target_url = f"https://www.google.com/search?q={quote_plus(raw_input)}"
        subprocess.Popen(["open", "-a", browser, target_url])
        return {
            "ok": True,
            "summary": f"{browser} üzerinde açıldı: {target_url}",
            "url": target_url,
        }

    if tool == "list_data_files":
        roots = [Path.home() / "Desktop", Path.home() / "Downloads", Path.home() / "Documents"]
        exts = {".xlsx", ".xls", ".csv", ".db", ".sqlite", ".sqlite3", ".sql"}
        found = []
        for root in roots:
            if not root.exists():
                continue
            for item in root.iterdir():
                if item.is_file() and item.suffix.lower() in exts:
                    found.append({"name": item.name, "path": str(item), "ext": item.suffix.lower(), "sizeKb": round(item.stat().st_size / 1024, 1)})
                elif item.is_dir() and not item.name.startswith("."):
                    try:
                        for sub in item.iterdir():
                            if sub.is_file() and sub.suffix.lower() in exts:
                                found.append({"name": sub.name, "path": str(sub), "ext": sub.suffix.lower(), "sizeKb": round(sub.stat().st_size / 1024, 1)})
                    except PermissionError:
                        pass
                if len(found) >= 40:
                    break
        return {"ok": True, "summary": f"{len(found)} adet SQL/Excel/CSV dosyası bulundu.", "files": found[:40]}

    if tool == "inspect_excel_or_csv":
        import csv
        raw_path = str(args.get("filePath", "")).strip()
        candidate = Path(raw_path).expanduser()
        if not candidate.is_absolute():
            for base in [Path.home() / "Desktop", Path.home() / "Desktop" / "daemon-data", Path.home() / "Downloads", Path.home() / "Documents"]:
                if (base / raw_path).exists():
                    candidate = base / raw_path
                    break
        allowed_roots = [(Path.home() / d).resolve() for d in ("Desktop", "Downloads", "Documents")]
        resolved = candidate.resolve()
        if not any(str(resolved).startswith(str(r)) for r in allowed_roots):
            raise HTTPException(status_code=403, detail="Güvenlik: Yalnızca Desktop, Downloads veya Documents içindeki dosyalar okunabilir.")
        if not resolved.exists():
            raise HTTPException(status_code=404, detail=f"Dosya bulunamadı: {resolved}")

        if resolved.suffix.lower() == ".csv":
            with resolved.open("r", encoding="utf-8-sig", errors="replace") as f:
                reader = list(csv.reader(f))
            headers = reader[0] if reader else []
            sample = reader[1:16]
            return {
                "ok": True,
                "summary": f"CSV okundu ({resolved.name}): {max(0, len(reader)-1)} satır, {len(headers)} sütun.",
                "headers": headers,
                "rowCount": max(0, len(reader) - 1),
                "sampleRows": sample,
            }

        try:
            import openpyxl
        except ImportError:
            raise HTTPException(status_code=500, detail="Excel okumak için Terminal'de 'pip install openpyxl' çalıştırın.")

        wb = openpyxl.load_workbook(resolved, read_only=True, data_only=True)
        sheet_names = wb.sheetnames
        target_sheet = str(args.get("sheetName") or sheet_names[0])
        ws = wb[target_sheet] if target_sheet in sheet_names else wb[sheet_names[0]]
        rows = []
        for idx, row in enumerate(ws.iter_rows(values_only=True)):
            if idx >= 16:
                break
            rows.append(["" if v is None else str(v) for v in row])
        wb.close()
        headers = rows[0] if rows else []
        return {
            "ok": True,
            "summary": f"Excel okundu ({resolved.name} · {ws.title}): {len(sheet_names)} sayfa, {len(headers)} sütun.",
            "sheets": sheet_names,
            "activeSheet": ws.title,
            "headers": headers,
            "sampleRows": rows[1:],
        }

    if tool == "create_excel_report":
        import csv
        import json
        raw_name = Path(str(args.get("filename", "daemon_rapor.xlsx"))).name
        safe_stem = "".join(c for c in Path(raw_name).stem if c.isalnum() or c in ("-", "_")) or "daemon_rapor"
        data_dir = Path.home() / "Desktop" / "daemon-data"
        data_dir.mkdir(parents=True, exist_ok=True)
        headers = [str(h) for h in (args.get("headers") or [])]
        try:
            rows = json.loads(str(args.get("rowsJson") or "[]"))
        except Exception:
            rows = []

        try:
            import openpyxl
            wb = openpyxl.Workbook()
            ws = wb.active
            ws.title = str(args.get("sheetName") or "Rapor")[:31]
            if headers:
                ws.append(headers)
            for r in rows:
                ws.append(list(r) if isinstance(r, (list, tuple)) else [r])
            target = data_dir / f"{safe_stem}.xlsx"
            wb.save(target)
            subprocess.Popen(["open", str(target)])
            return {"ok": True, "summary": f"Excel raporu oluşturuldu ve açıldı: ~/Desktop/daemon-data/{target.name}", "path": str(target)}
        except ImportError:
            target = data_dir / f"{safe_stem}.csv"
            with target.open("w", newline="", encoding="utf-8") as f:
                writer = csv.writer(f)
                if headers:
                    writer.writerow(headers)
                for r in rows:
                    writer.writerow(list(r) if isinstance(r, (list, tuple)) else [r])
            subprocess.Popen(["open", str(target)])
            return {"ok": True, "summary": f"openpyxl kurulu olmadığı için CSV raporu oluşturuldu: ~/Desktop/daemon-data/{target.name}", "path": str(target)}

    if tool == "query_sqlite_database":
        import sqlite3
        raw_path = str(args.get("dbPath", "daemon_demo.db")).strip()
        candidate = Path(raw_path).expanduser()
        if not candidate.is_absolute():
            data_dir = Path.home() / "Desktop" / "daemon-data"
            data_dir.mkdir(parents=True, exist_ok=True)
            for base in [data_dir, Path.home() / "Desktop", Path.home() / "Downloads", Path.home() / "Documents"]:
                if (base / raw_path).exists():
                    candidate = base / raw_path
                    break
            else:
                candidate = data_dir / Path(raw_path).name

        allowed_roots = [(Path.home() / d).resolve() for d in ("Desktop", "Downloads", "Documents")]
        resolved = candidate.resolve()
        if not any(str(resolved).startswith(str(r)) for r in allowed_roots):
            raise HTTPException(status_code=403, detail="Güvenlik: Yalnızca Desktop, Downloads veya Documents içindeki veritabanlarına erişilebilir.")

        if not resolved.exists():
            if args.get("createSampleIfMissing"):
                resolved.parent.mkdir(parents=True, exist_ok=True)
                conn = sqlite3.connect(resolved)
                conn.execute("CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY, name TEXT, status TEXT, budget INTEGER)")
                conn.executemany(
                    "INSERT INTO projects (name, status, budget) VALUES (?, ?, ?)",
                    [("DÆMON Core", "Active", 12000), ("Mark VII HUD", "Testing", 8500), ("Vision Pipeline", "Planned", 6400)],
                )
                conn.commit()
                conn.close()
            else:
                raise HTTPException(status_code=404, detail=f"Veritabanı bulunamadı: {resolved}")

        sql = str(args.get("sqlQuery") or "").strip()
        conn = sqlite3.connect(resolved)
        cur = conn.cursor()
        if not sql:
            tables = [r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
            schema = {}
            for t in tables:
                cols = cur.execute(f'PRAGMA table_info("{t}")').fetchall()
                schema[t] = [{"name": c[1], "type": c[2]} for c in cols]
            conn.close()
            return {"ok": True, "summary": f"{resolved.name} şeması okundu ({len(tables)} tablo).", "path": str(resolved), "tables": schema}

        lowered = sql.lower().lstrip()
        if not (lowered.startswith("select") or lowered.startswith("pragma") or lowered.startswith("with")):
            conn.close()
            raise HTTPException(status_code=400, detail="Güvenlik: Şimdilik yalnızca SELECT / WITH / PRAGMA okuma sorguları çalıştırılabilir.")

        cur.execute(sql)
        columns = [d[0] for d in cur.description] if cur.description else []
        rows = [list(r) for r in cur.fetchmany(25)]
        conn.close()
        return {"ok": True, "summary": f"SQL sorgusu çalıştırıldı ({len(rows)} satır döndü).", "columns": columns, "rows": rows}

    raise HTTPException(status_code=404, detail=f"Tanımsız araç: {tool}")


if __name__ == "__main__":
    rects, bbox = _get_display_geometry()
    print(f"{ANSI_CYAN}============================================================{ANSI_RESET}", flush=True)
    print(f"{ANSI_CYAN}  DÆMON macOS Yerel Ajanı · Hazır -> http://127.0.0.1:8765{ANSI_RESET}", flush=True)
    print(f"{ANSI_DIM}  Algılanan Ekran: {len(rects)} adet · Alan: {int(bbox[0])},{int(bbox[1])} -> {int(bbox[2])},{int(bbox[3])}{ANSI_RESET}", flush=True)
    print(f"{ANSI_DIM}  Modüller: Çoklu Ekran Hava Faresi · macOS · SQLite · Excel · Kod · Görsel{ANSI_RESET}", flush=True)
    print(f"{ANSI_CYAN}============================================================{ANSI_RESET}", flush=True)
    uvicorn.run(app, host="127.0.0.1", port=8765, log_level="warning")
`;
