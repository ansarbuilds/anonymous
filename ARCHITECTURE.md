# Architecture — `anonymous`

This document defines the technical architecture for `anonymous`, a 100% local, GPU-accelerated, real-time 3D AR face mask studio designed for OBS Studio and live streamers.

---

## 1. Design Principles

1. **100% On-Device & Private:** Webcam video never leaves `localhost`. All computer vision and 3D rendering run locally on the user's GPU.
2. **60 FPS Budget (< 16.6 ms/frame):** Lightweight tracking + WebGL rendering so it can run comfortably alongside OBS encoding without dropping frames.
3. **Zero-Friction OBS Integration:** Streamers shouldn't have to install unsigned kernel virtual camera drivers or launch OBS with obscure CLI flags just to get started.
4. **Open Mask Ecosystem:** Built-in masks use the exact same manifest and `.glb` pipeline as community-created masks.

---

## 2. Core Pipeline

```mermaid
flowchart TD
    Webcam["Physical Webcam<br/>getUserMedia() 720p/1080p @ 60fps"] --> VideoEl["Hidden HTMLVideoElement"]
    VideoEl --> MP["MediaPipe FaceLandmarker<br/>(GPU Delegate / WASM)"]
    VideoEl --> BG["Background Video Plane<br/>(or Chroma-Key / Cutout)"]

    MP -->|"4x4 Pose Matrix"| Filter["One Euro Filter<br/>(Jitter Removal)"]
    MP -->|"52 ARKit Blendshapes"| BFilter["Blendshape Smoother<br/>(Adaptive LERP)"]
    MP -->|"478 3D Landmarks"| MeshDeform["Optional Face-Mesh Deformer"]

    Filter --> HeadGroup["Three.js Head Anchor Group"]
    HeadGroup --> Occlusion["Invisible Head Occlusion Mesh<br/>(colorWrite: false, depthWrite: true)"]
    HeadGroup --> Mask3D["3D Mask Mesh / Rig<br/>(Procedural or .glb)"]
    BFilter --> Mask3D
    MeshDeform --> Mask3D

    BG --> Renderer["Three.js WebGLRenderer<br/>(Composite Canvas)"]
    Occlusion --> Renderer
    Mask3D --> Renderer

    Renderer -->|"canvas.captureStream(60)"| RTC["Local WebRTC Sender"]
    RTC <-->|"Localhost WS Signaling"| OBS["OBS Browser Source (/obs)<br/>playoutDelayHint = 0"]
    Renderer -->|"Optional"| Popout["Clean Pop-Out Window<br/>(OBS Window Capture)"]
```

---

## 3. Subsystem Breakdown

### 3.1 Face Tracking (`@mediapipe/tasks-vision`)
- **Model:** `face_landmarker.task` (`float16`, GPU delegate).
- **Outputs enabled:**
  - `outputFacialTransformationMatrixes: true` — 4×4 rigid head pose matrix (translation + rotation in camera space).
  - `outputFaceBlendshapes: true` — 52 ARKit-standard expression weights (`0.0`–`1.0`).
  - `faceLandmarks` — 478 normalized 3D facial coordinates (including iris landmarks).
- **Coordinate System Alignment:** MediaPipe outputs computer-vision space coordinates; we convert the 4×4 matrix into Three.js's right-handed camera space and decompose it into `(position, quaternion, scale)` for the `headGroup`.

### 3.2 Signal Smoothing (Anti-Jitter)
Raw frame-by-frame CV output exhibits micro-jitter, especially in dim gaming rooms.
- **Head Pose (Position & Rotation):** **One Euro Filter** (low-pass filter with adaptive cutoff frequency) — eliminates stillness jitter while staying snappy when the streamer whips their head during a Warzone gunfight.
- **Blendshapes:** Adaptive exponential smoothing with configurable responsiveness per channel (fast attack on `eyeBlink`, smooth decay on `browDown` / `jawOpen`).

### 3.3 3D Rendering & Head Occlusion (`Three.js`)
- **Camera Matching:** Perspective camera FOV and aspect ratio calibrated to match the webcam's vertical FOV (~45°–60° configurable slider for wide-angle webcams like Logitech Brio / Elgato Facecam).
- **Head Occlusion Mesh:**
  - Attached to `headGroup` with `renderOrder = -1`.
  - Uses `THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true })`.
  - Ensures back edges of cowls, helmets, and straps disappear behind the user's real head/ears when turning left or right.
- **Lighting:**
  - Configurable 3-point studio lighting rig + optional **ambient webcam color sampling** (samples average RGB from the webcam frame to tint the mask's hemisphere light so it matches RGB room lighting!).

### 3.4 Zero-Friction OBS Output Bridge
OBS Studio's embedded Chromium (CEF) blocks `getUserMedia()` permission prompts unless OBS is launched with `--enable-media-stream --use-fake-ui-for-media-stream`. To avoid forcing users into CLI flags:

1. **Primary Mode — Localhost WebRTC (`/obs` Receiver):**
   - The Studio UI runs in the user's normal browser (`http://localhost:5173`), where webcam permission is granted in one click.
   - The composite Three.js `<canvas>` is captured via `canvas.captureStream(60)`.
   - A lightweight **local WebSocket signaling relay** (built directly into the Vite dev server / local Node server, ~30 lines of code) exchanges SDP offers/answers and ICE candidates between Chrome (`/` sender) and OBS Browser Source (`/obs` receiver). *(Note: `BroadcastChannel` cannot cross between Chrome and OBS CEF because they are separate browser processes — localhost WebSocket solves this cleanly.)*
   - On the `/obs` receiver, `receiver.playoutDelayHint = 0` minimizes jitter buffering for near-zero localhost latency.
   - Users add `http://localhost:5173/obs` once as an **OBS Browser Source** (with *"Shutdown source when not visible"* unchecked).
2. **Fallback Mode — Clean Pop-Out Window:**
   - Opens a chromeless preview window for standard OBS **Window Capture** (with optional solid chroma-key green/magenta background).
3. **Future Mode (Phase 3) — Native Virtual Camera:**
   - Packaged desktop binary (Tauri) exposing a native macOS CoreMediaIO / Windows DirectShow virtual camera for Discord, Zoom, and Teams.

---

## 4. Planned Directory Structure (Phase 1)

```text
anonymous/
├── docs/
│   ├── RESEARCH.md
│   ├── PS5_OBS_SETUP.md
│   └── MASK_SPEC.md
├── public/
│   └── masks/               # Built-in .glb assets & textures
├── server/
│   └── signaling.ts         # Localhost WebSocket SDP/ICE relay for OBS WebRTC
├── src/
│   ├── tracking/
│   │   ├── faceTracker.ts   # MediaPipe FaceLandmarker wrapper
│   │   └── oneEuroFilter.ts # Pose & blendshape smoothing
│   ├── render/
│   │   ├── sceneManager.ts  # Three.js scene, camera, lighting, occlusion mesh
│   │   ├── maskRegistry.ts  # Built-in & custom .glb mask loader
│   │   └── masks/
│   │       ├── webSlinger.ts    # Expressive squinting-lens procedural/3D mask
│   │       ├── nightCowl.ts     # Upper cowl + real mouth cutout
│   │       └── tacticalSkull.ts # Jaw-reactive Warzone skull mask
│   ├── obs/
│   │   ├── webrtcSender.ts  # canvas.captureStream -> RTCPeerConnection
│   │   └── obsReceiver.tsx  # Clean /obs route for OBS Browser Source
│   └── ui/                  # Studio controls (mask picker, sliders, FPS, OBS URL copy)
├── ARCHITECTURE.md
├── CONTRIBUTING.md
├── ROADMAP.md
└── README.md
```

---

## 5. Performance Targets

| Metric | Target |
| :--- | :--- |
| Tracking + Render FPS | 60 FPS @ 720p, ≥ 30–60 FPS @ 1080p |
| End-to-End Local Latency (Cam → OBS) | < 45 ms |
| Network Usage | 0 bytes external (after initial WASM/model cache) |
| CPU Overhead (with GPU delegate) | < 15% on Apple Silicon / modern x86_64 |
