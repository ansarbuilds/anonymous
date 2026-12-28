# Deep Research: Live 3D Face Mask Software & Tech Stack

This document captures the market and technical research behind `anonymous`.

---

## 1. The Problem

Faceless gaming streamers (e.g., streaming PS5 Warzone live to YouTube) want a way to stay on-camera and expressive **without showing their real face**. Specifically:
- Covering **only the face** with an animated, expressive 3D mask (e.g., squinting superhero lenses, a vigilante cowl with a live moving mouth, or a tactical skull balaclava).
- Running live at **60 FPS** alongside OBS Studio with minimal CPU/GPU overhead.
- Free, open-source, private (100% local), and customizable.

---

## 2. Competitive Landscape (2025–2026)

| Software | Status | Strengths | Gaps / Limitations |
| :--- | :--- | :--- | :--- |
| **Snap Camera** | Discontinued | Huge lens library, virtual cam | Officially shut down by Snap; legacy workarounds are fragile and unsupported. |
| **Meta Spark AR** | Discontinued (Jan 2025) | Strong 3D face mesh tools | Permanently shut down by Meta. |
| **Streamfog** | Active (Commercial) | Built for OBS/Twitch, chat triggers | Closed-source, subscription pricing, limited custom 3D mask rigging. |
| **FacefxLive / SplitCam / ManyCam** | Active (Commercial) | Virtual camera output | Closed-source, paywalls/watermarks, generic filters, dated UX. |
| **NVIDIA Broadcast** | Active (Free, Proprietary) | Great background removal & noise suppression | No 3D AR face masks; requires NVIDIA RTX GPU (no macOS / AMD). |
| **Animaze / VTube Studio / Warudo** | Active (Freemium/Paid) | Excellent facial tracking | Designed for full anime/3D VTuber avatars rather than seamless face-only masks on a live webcam feed. |
| **Open-Source GitHub Projects** (`streamlabs/facemask-plugin`, `OpenLive3D`, `pyvirtualcam` scripts) | Fragmented / Legacy | Open source | Either legacy C++ (Dlib) or raw developer prototypes with no modern UI, no head occlusion, and no zero-friction OBS bridge. |

### Key Finding
There is a **clear open-source vacuum** for a modern, cross-platform (macOS + Windows), zero-watermark, real-time 3D face mask studio tailored for OBS streamers.

---

## 3. Why MediaPipe + Three.js + Local WebRTC Wins

We evaluated three candidate stacks:

| Stack | Tracking Quality | 3D Rendering Quality | Cross-Platform (Mac + Win) | Setup Friction |
| :--- | :--- | :--- | :--- | :--- |
| **Python + OpenCV + Dlib + `pyvirtualcam`** | Medium (jittery, no blendshapes) | Poor (2D warp or clunky PyOpenGL) | Medium (driver headaches) | High (Python env + virtual cam driver) |
| **Native C++ OBS Filter Plugin** | High if using ONNX/MediaPipe | High (OpenGL/DirectX) | Hard (separate builds per OBS ABI update) | High (breaks every OBS major update) |
| **WebGPU/WebGL: MediaPipe + Three.js + Local WebRTC** | **Excellent (478 landmarks + 4×4 matrix + 52 ARKit blendshapes)** | **Excellent (PBR, shaders, `.glb`, head occlusion)** | **100% Native (Chrome + OBS on Mac/Win/Linux)** | **Zero (open URL + paste OBS Browser Source)** |

### Technical Highlights
1. **52 ARKit-Compatible Blendshapes for Free:** MediaPipe Face Landmarker (`@mediapipe/tasks-vision`) exposes all 52 Apple ARKit blendshapes locally in WebAssembly/WebGL. This unlocks comic-accurate expressive masks (like mechanical eye lenses squinting when you squint, or a skull jaw moving when you shout callouts).
2. **Head Occlusion Mesh:** Standard 2D/3D overlays look fake when you turn your head because the far side of the mask renders *over* your face. Adding an invisible Three.js head proxy (`colorWrite: false, depthWrite: true`, `renderOrder = -1`) fixes this completely.
3. **One Euro Filter:** Eliminates frame-to-frame webcam tracking jitter while preserving instant responsiveness for fast head turns.
4. **Solving the OBS `getUserMedia` Trap:** OBS Browser Sources run Chromium (CEF) without permission UI dialogs, causing `getUserMedia()` to fail with `NotAllowedError` unless users launch OBS with `--enable-media-stream --use-fake-ui-for-media-stream`. By running the webcam in a normal browser tab and streaming `canvas.captureStream(60)` over a **local WebRTC peer connection** (signaled via a tiny localhost WebSocket) to `/obs` in OBS Browser Source with `playoutDelayHint = 0`, we get **zero-flag, zero-driver, sub-frame latency** inside OBS.

---

## 4. Practical Streaming Tips Discovered

- **Front Lighting Matters Most:** Even the best CV models jitter in pitch-black gaming rooms. A soft key light or monitor light bar aimed at the face boosts tracking stability dramatically.
- **Keep OBS Hardware Encoding Enabled:** VideoToolbox (macOS) or NVENC (Windows) ensures OBS encoding doesn't contend with browser WebGL rendering.
- **Uncheck "Shutdown source when not visible" in OBS:** Prevents WebRTC from renegotiating when switching between Gameplay and Intermission scenes.
