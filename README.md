# anonymous

**Live 3D AR face masks for streamers. 100% local. 60 FPS. Open source.**

Stream loud. Stay anonymous.

`anonymous` lets you wear expressive, real-time 3D masks over your webcam feed while live streaming on YouTube, Twitch, or Kick — built for faceless gamers (including **PS5 Warzone → OBS → YouTube Live** setups) who want superhero-grade live masks without paywalls, watermarks, or full VTuber anime avatars.

---

## Why `anonymous`?

- **Snap Camera** is dead. **Meta Spark AR** shut down in Jan 2025.
- Commercial alternatives lock masks behind subscriptions, watermarks, or closed clouds.
- VTuber apps are great for full anime avatars, not lightweight **face-only** masks over your real camera feed.

`anonymous` fills the gap with a **100% on-device, zero-cost, open-source** web & OBS pipeline.

---

## Planned Features (Phase 1 MVP)

- **60 FPS Local Face Tracking:** Powered by Google MediaPipe Face Landmarker (478 3D landmarks, 6-DoF head pose matrix, and 52 ARKit-compatible facial blendshapes — zero cloud calls, complete privacy).
- **Expressive Built-in Masks:**
  - **Web-Slinger** *(Spider-inspired)* — Full mask wrap with live mechanical white eye lenses that squint, widen, blink, and furrow with your real expressions.
  - **Night Cowl** *(Vigilante-inspired)* — Upper-face armored cowl + ears with live brow scowl while keeping your real mouth/jaw visible as you talk.
  - **Tactical Skull** *(Warzone Ghost-inspired)* — Skull balaclava with jaw-reactive tracking (`jawOpen`) for live callouts.
- **Head Occlusion Mesh:** Invisible depth-buffer head proxy so masks wrap around your head cleanly instead of floating awkwardly in front of your face.
- **Custom `.glb` / `.gltf` Drop-In:** Drag and drop any 3D mask model, tweak scale/offset/rotation live, and save presets.
- **Zero-Friction OBS Integration:**
  - **Local WebRTC OBS Browser Source** (`http://localhost:5173/obs`) — no OBS CLI flags or virtual camera drivers needed, sub-frame localhost latency (`playoutDelayHint = 0`).
  - **Clean Pop-Out Mode** for 1-click OBS Window Capture + optional Chroma-Key / transparent background.

---

## System Overview

```mermaid
flowchart LR
    PS5["PS5 (Warzone)"] -->|"HDMI"| Cap["HDMI Capture Card<br/>(or PS Remote Play)"]
    Cap -->|"USB"| OBS["OBS Studio (Mac/PC)"]
    Cam["Webcam"] -->|"getUserMedia"| App["anonymous<br/>(MediaPipe + Three.js)"]
    App -->|"Local WebRTC /<br/>Pop-Out Window"| OBS
    OBS -->|"RTMPS 1080p60"| YT["YouTube Live"]
```

---

## Documentation

| Document | Description |
| :--- | :--- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Core technical stack, MediaPipe tracking, Three.js occlusion, smoothing, and Local WebRTC OBS bridge |
| [ROADMAP.md](./ROADMAP.md) | Phased build plan from Weekend MVP to Custom Creator Studio and Native Virtual Camera |
| [docs/RESEARCH.md](./docs/RESEARCH.md) | Market landscape, competitor breakdown, and why MediaPipe + Three.js wins |
| [docs/PS5_OBS_SETUP.md](./docs/PS5_OBS_SETUP.md) | End-to-end guide for streaming PS5 Warzone to YouTube Live with `anonymous` + OBS |
| [docs/MASK_SPEC.md](./docs/MASK_SPEC.md) | 3D mask rigging spec, 52 ARKit blendshapes reference, and `mask.json` manifest format |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | How to contribute code, 3D masks, and stay DMCA-safe |

---

## Project Status

Currently in **Phase 0 (Research & Architecture Complete)** — moving into **Phase 1 MVP** implementation next.

---

## License

MIT © 2026 [Mohamed Ansar](https://github.com/ansarbuilds)
