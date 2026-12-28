# Contributing to `anonymous`

We welcome developers, 3D artists, and streamers to help build the best open-source live 3D face mask studio!

---

## Ways to Contribute

1. **3D Artists & Mask Creators:** Build original `.glb` / `.gltf` masks with ARKit-compatible morph targets (see [docs/MASK_SPEC.md](./docs/MASK_SPEC.md)).
2. **Frontend / WebGL Developers:** Improve Three.js shaders, head occlusion accuracy, One Euro Filter tuning, or Studio UI.
3. **Streaming / OBS Experts:** Help optimize OBS Browser Source latency, Stream Deck plugins, and YouTube/Twitch chat integrations.
4. **Bug Reports & Feature Requests:** Open an issue with your OS, browser, GPU, webcam model, and OBS version.

---

## Important: IP & Copyright Policy (Keeping the Repo Safe)

To keep `anonymous` 100% open-source and safe from DMCA takedowns:

- **Built-in masks in this repository must be original designs** (e.g., *Web-Slinger*, *Night Cowl*, *Tactical Skull*, *Cyber Oni*) licensed under MIT / CC0 / CC-BY.
- **Do not submit copyrighted studio assets, ripped game models, or trademarked logos** (Marvel, DC, Activision, etc.) to this repository.
- Users are always free to load their own local `.glb` / `.gltf` masks privately at runtime using the built-in Custom Mask Importer.

---

## Development Workflow

1. Fork the repository and create a feature branch (`git checkout -b feat/my-feature`).
2. Follow the architecture guidelines in [ARCHITECTURE.md](./ARCHITECTURE.md).
3. Keep PRs focused and include a short screen recording or screenshot for any visual/tracking changes.
4. Ensure all TypeScript types and linting checks pass before opening a Pull Request.
