# 3D Mask Specification (`MASK_SPEC`)

This specification defines how built-in and community `.glb` / `.gltf` masks are structured, rigged, and animated inside `anonymous`.

---

## 1. Coordinate System & Scale

- **Format:** `.glb` (binary glTF 2.0) — single self-contained file with embedded PBR textures.
- **Units:** Centimeters or meters normalized to standard human head width (~`0.16 m` ear-to-ear, ~`0.22 m` chin-to-crown).
- **Origin (Pivot `0, 0, 0`):** Center of the head (roughly between the ears, aligned with the nose bridge height).
- **Orientation:**
  - `+Z` = Front of the face (looking toward the camera)
  - `+Y` = Up (top of the head)
  - `+X` = User's left (viewer's right)
- **Polygon Budget:** Aim for **< 25,000 triangles** and **≤ 2048×2048** textures to maintain 60 FPS alongside OBS.

---

## 2. Expressive Rigging via MediaPipe's 52 ARKit Blendshapes

`anonymous` automatically binds MediaPipe Face Landmarker's 52 ARKit-compatible blendshape scores (`0.0` to `1.0`) to matching **glTF Morph Targets** (shape keys in Blender) on your mask mesh!

### High-Value Blendshapes for Masks

| Category | Blendshape Names | Best Used For |
| :--- | :--- | :--- |
| **Eyes (Lenses / Emotes)** | `eyeBlinkLeft`, `eyeBlinkRight`, `eyeSquintLeft`, `eyeSquintRight`, `eyeWideLeft`, `eyeWideRight` | Mechanical Spider-style white lenses squinting, widening, winking |
| **Eyebrows (Scowl / Surprise)** | `browDownLeft`, `browDownRight`, `browInnerUp`, `browOuterUpLeft`, `browOuterUpRight` | Batman/Vigilante angry brow furrow, expressive comic reactions |
| **Jaw & Mouth (Talking)** | `jawOpen`, `jawLeft`, `jawRight`, `mouthSmileLeft`, `mouthSmileRight`, `mouthFrownLeft`, `mouthFrownRight`, `mouthPucker`, `mouthFunnel` | Moving skull jaw (Warzone Ghost), robot/mecha mouthplates, animated lips |
| **Cheeks & Nose** | `cheekPuff`, `cheekSquintLeft`, `cheekSquintRight`, `noseSneerLeft`, `noseSneerRight` | Subtle cloth/leather flex on tight fabric masks |

<details>
<summary>Complete 52 ARKit Blendshapes List (Supported by MediaPipe)</summary>

`_neutral`, `browDownLeft`, `browDownRight`, `browInnerUp`, `browOuterUpLeft`, `browOuterUpRight`, `cheekPuff`, `cheekSquintLeft`, `cheekSquintRight`, `eyeBlinkLeft`, `eyeBlinkRight`, `eyeLookDownLeft`, `eyeLookDownRight`, `eyeLookInLeft`, `eyeLookInRight`, `eyeLookOutLeft`, `eyeLookOutRight`, `eyeLookUpLeft`, `eyeLookUpRight`, `eyeSquintLeft`, `eyeSquintRight`, `eyeWideLeft`, `eyeWideRight`, `jawForward`, `jawLeft`, `jawRight`, `jawOpen`, `mouthClose`, `mouthDimpleLeft`, `mouthDimpleRight`, `mouthFrownLeft`, `mouthFrownRight`, `mouthFunnel`, `mouthLeft`, `mouthLowerDownLeft`, `mouthLowerDownRight`, `mouthPressLeft`, `mouthPressRight`, `mouthPucker`, `mouthRight`, `mouthRollLower`, `mouthRollUpper`, `mouthShrugLower`, `mouthShrugUpper`, `mouthSmileLeft`, `mouthSmileRight`, `mouthStretchLeft`, `mouthStretchRight`, `mouthUpperUpLeft`, `mouthUpperUpRight`, `noseSneerLeft`, `noseSneerRight`

</details>

---

## 3. Built-In Mask Archetypes (Phase 1)

### 1. `web-slinger` (Full-Face Expressive Mask)
- **Coverage:** Full face + skull wrap.
- **Signature Feature:** Two white/rimmed mechanical eye lenses whose aperture scales and tilts dynamically using `eyeSquintLeft/Right`, `eyeWideLeft/Right`, `eyeBlinkLeft/Right`, and `browDownLeft/Right`.
- **Occlusion:** Full head proxy mesh enabled.

### 2. `night-cowl` (Upper-Face Vigilante Cowl)
- **Coverage:** Forehead, pointed ears, nose bridge, cheekbones, and temples — **open cutout around the lower jaw and mouth** so your real mouth shows through as you talk live.
- **Signature Feature:** Brow ridge tilts and furrows dynamically with `browDownLeft/Right` and `browInnerUp`.
- **Occlusion:** Upper-head proxy mesh enabled (jaw region unoccluded so real mouth remains visible).

### 3. `tactical-skull` (Warzone Ghost-Style Balaclava)
- **Coverage:** Full tactical balaclava with sculpted bone-white skull faceplate.
- **Signature Feature:** Lower mandible/jaw segment pivots cleanly with `jawOpen` and subtle `mouthSmile`/`mouthFrown` flexing during voice callouts.

---

## 4. `mask.json` Manifest Format

Every mask (built-in or community bundle) is described by a lightweight manifest:

```json
{
  "id": "web-slinger",
  "name": "Web-Slinger",
  "author": "anonymous-core",
  "license": "MIT",
  "model": "./web-slinger.glb",
  "occlusionMode": "full-head",
  "defaultTransform": {
    "position": [0, 0.01, 0.0],
    "rotation": [0, 0, 0],
    "scale": [1.0, 1.0, 1.0]
  },
  "blendshapeMap": {
    "eyeSquintLeft": { "target": "lens_L_squint", "gain": 1.2 },
    "eyeSquintRight": { "target": "lens_R_squint", "gain": 1.2 },
    "eyeWideLeft": { "target": "lens_L_wide", "gain": 1.0 },
    "eyeWideRight": { "target": "lens_R_wide", "gain": 1.0 },
    "browDownLeft": { "target": "lens_L_angry", "gain": 1.1 },
    "browDownRight": { "target": "lens_R_angry", "gain": 1.1 }
  }
}
```
