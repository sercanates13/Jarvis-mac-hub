# JARVIS — 3D Particle Visor HUD & Interactive AI Command Center

**An Iron Man-inspired personal AI command center — currently under active development.**

JARVIS is an experimental AI assistant project focused on combining conversational AI, tool execution, system monitoring, voice interaction, and an immersive 3D interface into a unified command center.

The goal is to move beyond a conventional chatbot and build a functional personal AI system with a distinctive sci-fi interface and a modular architecture.

**Project Status:** Active Development · Work in Progress

---

## 1. Vision & Core Architecture

JARVIS is designed around a central AI assistant that can interact with different tools and services through a unified interface.

The long-term architecture aims to bring together:

- **AI Orchestration:** A central assistant coordinating requests and tool execution.
- **Conversational AI:** Context-aware interactions with support for conversation history.
- **Persistent Memory:** A memory layer designed to retain useful information across sessions.
- **Tool Execution:** The ability to interact with system utilities and external capabilities.
- **Research & Information Retrieval:** Web research and information gathering.
- **File Operations:** Working with local files and supported data formats.
- **Voice Interaction:** Natural voice-based communication.
- **Specialist Agents:** A future multi-agent structure involving researcher, developer, designer, and reviewer roles.
- **Automation:** A foundation for executing repeatable tasks through the assistant.

These represent the broader product direction. Individual capabilities are being developed and integrated progressively.

## 2. Cybernetic HUD & Visual Identity

The interface is designed as a dark, futuristic tactical command center rather than a conventional chat application.

**Visual identity:**
- Crimson Red: `#FF1E2D`
- Obsidian Black: `#040406`
- Platinum White: `#F4F4F6`

**Interface direction:**
- Three-column command-center layout.
- Central 3D particle visor / face visualization.
- System status and connection panels.
- Interactive visual elements and audio-reactive effects.
- Glitch-inspired visual details and transitions.
- Boot-up and shutdown animation concepts.
- Functional controls rather than decorative interface elements.

## 3. 3D Particle Visor Engine

The visual centerpiece is a Three.js / WebGL particle-based face visualization.

Key elements described in the current showcase implementation:

- Approximately 23,700+ particles sampled from video frames.
- A depth-like particle structure forming a three-dimensional face.
- Magnetic curl-noise behavior influencing particle movement.
- Mouse interaction for particle attraction and dispersion.
- MediaPipe-based hand tracking for Air Mouse interaction.
- Spring-damper behavior for particle reconstruction.
- Adaptive particle density for mobile devices and software-rendering environments.

The particle system is intended to function as an interactive visual representation of the assistant's state.

## 4. Interactive Audio-Reactive System

JARVIS incorporates audio-driven visual feedback.

- Microphone input can influence face contours and particle behavior.
- Gemini Live output audio can drive visual reactions.
- Audio intensity can affect brightness and Z-axis movement.
- Magnetic particle behavior can respond to both audio and pointer interaction.

The objective is to make voice interaction feel connected to the visual identity of the assistant.

## 5. Interactive LED Matrix & Showcase Mode

**Pixel LED Matrix**
- Full-width pixel-style LED display.
- Editable text content.
- Audio-reactive visual behavior.
- Text persistence through browser `localStorage`.

**Showcase Mode**
- Press `H` to hide side and bottom HUD panels.
- Designed to create a cleaner presentation view for recordings and demonstrations.

## 6. AI Capabilities & Backend

The project includes a collection of JARVIS API endpoints and tool definitions.

The indexed codebase includes:

| Endpoint | Purpose |
|---|---|
| `/api/jarvis/command` | Process assistant commands and tool calls |
| `/api/jarvis/tool-followup` | Return tool execution results to the AI |
| `/api/jarvis/generate-code` | AI-assisted code generation |
| `/api/jarvis/generate-svg` | Generate SVG-based tactical schematics |
| `/api/jarvis/generate-image` | Generate visual assets |
| `/api/jarvis/free-visual` | Attempt image generation through free external services |

The assistant's tool definitions include a `get_system_status` capability intended to retrieve Mac system information such as CPU load, memory usage, battery status, audio volume, and the active application.

The codebase also defines assistant states:

`idle` · `connecting` · `listening` · `thinking` · `speaking` · `executing` · `error`

These are code-level capabilities and structures; complete end-to-end behavior is still subject to ongoing integration and testing.

## 7. Local Mac Integration

JARVIS is designed to connect its AI interface with a local Python agent running on macOS.

The local agent concept provides a bridge between the cloud-based AI layer and selected Mac system operations.

The project currently references:

- Python-based local agent: `jarvis_mac_agent.py`
- FastAPI and Uvicorn for local API services.
- `psutil` for system monitoring.
- `openpyxl` for spreadsheet-related operations.

This hybrid approach aims to keep demanding AI computation in the cloud while allowing controlled interaction with the local machine.

## 8. Technology Stack

| Area | Technologies |
|---|---|
| 3D Graphics | Three.js, WebGL |
| Frontend | TypeScript, React, Vite, JavaScript |
| AI Integration | Gemini API, Gemini Live API |
| Computer Vision | MediaPipe |
| Backend | Python, FastAPI, Uvicorn |
| System Monitoring | psutil |
| Data & Files | openpyxl |
| Browser Persistence | localStorage |
| Visual Generation | SVG, Pollinations.ai, AI Horde |

## 9. Installation & Local Development

### Frontend

```bash
npm install
npm run dev
```

### Python Environment

```bash
python3 -m venv ~/Downloads/jarvis-env

~/Downloads/jarvis-env/bin/pip install fastapi uvicorn psutil openpyxl
```

### Local Mac Agent

If `jarvis_mac_agent.py` is located in your Downloads folder:

```bash
~/Downloads/jarvis-env/bin/python3 ~/Downloads/jarvis_mac_agent.py
```

**Configuration:** Required API credentials and environment variables must be configured according to the project's current implementation. Make sure the local agent path matches your actual file location.

## 10. Development Roadmap

The broader development direction includes:

- [ ] Strengthen the central AI orchestration layer.
- [ ] Expand persistent memory and context management.
- [ ] Improve reliable tool execution and result handling.
- [ ] Integrate voice interaction more deeply into the HUD.
- [ ] Expand local Mac system integration.
- [ ] Develop a modular multi-agent architecture.
- [ ] Add web research and file-operation workflows.
- [ ] Improve error handling, testing, and runtime reliability.
- [ ] Connect the visual interface more closely to the assistant's internal states.

## 11. Project Philosophy

JARVIS is an ongoing attempt to build a personal AI operating environment rather than another chatbot wrapper.

The central idea is simple:

**One assistant. Multiple capabilities. One unified command center.**

The project is being developed incrementally, with an emphasis on practical functionality, modular architecture, visual identity, and experimentation with modern AI tools.

---

**Repository:** [sercanates13/Jarvis-mac-hub](https://github.com/sercanates13/Jarvis-mac-hub)

*Built as an independent experimental project. Work in progress.*
