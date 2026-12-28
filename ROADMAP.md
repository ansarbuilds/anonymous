# Roadmap — `anonymous`

## Phase 0: Research, Architecture & Repo Setup *(Current)*
- [x] Deep market & technical research (PS5 + OBS + YouTube Live + AR tracking stack)
- [x] Initialize local & public GitHub repository (`ansarbuilds/anonymous`)
- [x] Complete documentation (`README`, `ARCHITECTURE`, `ROADMAP`, `CONTRIBUTING`, `RESEARCH`, `PS5_OBS_SETUP`, `MASK_SPEC`)

---

## Phase 1: Weekend MVP (Live Stream-Ready) *(Complete)*
Goal: Go live on YouTube playing Warzone on PS5 with a rock-solid 60 FPS expressive mask.

- [x] Scaffold Vite + React + TypeScript + Three.js + `@mediapipe/tasks-vision`
- [x] Implement `FaceTracker` with GPU delegate (`478` landmarks + `4x4` pose matrix + `52` ARKit blendshapes)
- [x] Implement **One Euro Filter** for silky-smooth head tracking with zero micro-jitter
- [x] Build Three.js `SceneManager` with invisible **Head Occlusion Mesh** and webcam-matched lighting
- [x] Ship 3 built-in expressive masks:
  - [x] **Web-Slinger** (full wrap + mechanical white lenses reacting to `eyeSquint`, `eyeWide`, `eyeBlink`, `browDown`)
  - [x] **Night Cowl** (upper armored cowl + ears + brow scowl, leaving real mouth visible)
  - [x] **Tactical Skull** (Warzone-inspired skull mask with live `jawOpen` movement)
- [x] Add drag-and-drop **Custom `.glb` / `.gltf` Mask Loader** with scale/offset/rotation sliders
- [x] Implement **Local WebRTC OBS Bridge** (`/obs` Browser Source route + localhost WebSocket signaling + `playoutDelayHint = 0`)
- [x] Add Studio HUD: mask switcher, calibration sliders, chroma-key toggle, FPS/latency badge, 1-click Copy OBS URL

---

## Phase 2: Creator Studio & Interactive Streaming
Goal: Make `anonymous` viral for streamers and 3D mask creators.

- [ ] **Blendshape Mapping UI:** Visually bind any of the 52 ARKit blendshapes to any morph target or bone in a custom `.glb` mask
- [ ] **Hotkeys & Stream Deck Support:** Global/local keyboard shortcuts & WebSocket API to swap masks mid-game
- [ ] **YouTube / Twitch Chat Triggers:** Let viewers redeem or type `!mask spider`, `!mask cowl`, `!mask ghost` to swap your mask live
- [ ] **Ambient Room Lighting Sync:** Sample real-time RGB colors from webcam edges so your 3D mask reflects your gaming LEDs and monitor flashes
- [ ] **Community Mask Pack Format (`.anonmask` / JSON + GLB):** One-click shareable mask bundles
- [ ] **Optional Background Segmentation:** MediaPipe Selfie Segmenter for green-screen-free transparent OBS overlays

---

## Phase 3: Native Desktop & Virtual Camera
Goal: Use `anonymous` everywhere — OBS, Discord, Zoom, FaceTime, and beyond.

- [ ] Package as lightweight desktop app via **Tauri**
- [ ] Native **Virtual Camera** output (CoreMediaIO on macOS, DirectShow/OBS-VCam on Windows)
- [ ] Offline-bundled MediaPipe WASM & `.task` models (zero internet required even on first launch)
- [ ] Optional voice-changer plugin hooks (e.g., deeper vigilante voice when Night Cowl is active)
