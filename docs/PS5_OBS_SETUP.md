# PS5 Warzone → OBS → YouTube Live Setup Guide

PlayStation 5's native "Broadcast to YouTube" feature does **not** allow third-party face-mask apps on the PS5 camera. This guide walks through routing your PS5 gameplay + `anonymous` masked webcam through **OBS Studio** to **YouTube Live**.

---

## Hardware Needed

### Option A: HDMI Capture Card *(Recommended for Warzone)*
- **PS5** → HDMI Out → **Capture Card HDMI In**
- **Capture Card HDMI Out (Passthrough)** → **Gaming Monitor / TV** *(zero input lag for competitive Warzone)*
- **Capture Card USB** → **Mac or PC** running OBS Studio
- *Examples:* Elgato HD60 X, AVerMedia Live Gamer, or a budget USB 3.0 1080p60 passthrough capture card.
- **Important PS5 Setting:** Go to **Settings → System → HDMI** and turn **OFF** *Enable HDCP* (required for capture cards to read the HDMI signal).

### Option B: PS Remote Play *(Free, No Capture Card)*
- Install **PS Remote Play** on your Mac or PC and connect to your PS5 on the same local network (wired Ethernet strongly recommended).
- Capture the PS Remote Play window in OBS via **Window Capture**.
- *Note:* Expect slight compression and latency compared to a hardware capture card.

---

## Step 1: Start `anonymous`

1. Launch `anonymous` locally in Chrome or Edge (`http://localhost:5173`).
2. Allow webcam access when prompted.
3. Select your mask (e.g., **Web-Slinger**, **Night Cowl**, or **Tactical Skull**) and tune scale/offset to fit your face.
4. Click **Copy OBS Overlay URL** (default: `http://localhost:5173/obs`).

---

## Step 2: Configure OBS Studio

### Add Your PS5 Gameplay
1. In OBS **Sources**, click **`+`** → **Video Capture Device** (for a Capture Card) or **Window Capture** (for PS Remote Play).
2. Select your capture card and set resolution to `1920x1080` at `60 FPS`.
3. Verify Warzone game audio is moving in the **Audio Mixer** (set Audio Monitoring if you want to hear it on PC headphones).

### Add Your Masked Webcam (`anonymous`)
1. In OBS **Sources**, click **`+`** → **Browser**.
2. Paste `http://localhost:5173/obs` into the **URL** field.
3. Set Width = `1280`, Height = `720` (or match your webcam resolution).
4. **Uncheck** *"Shutdown source when not visible"* so your WebRTC feed stays instant when switching scenes.
5. Drag and resize your masked cam into the corner of your Warzone HUD (hold `Alt`/`Option` while dragging edges to crop).
6. *(Optional)* If you enabled **Chroma-Key** mode in `anonymous`, right-click the Browser Source → **Filters** → **`+`** → **Chroma Key** to float just your masked head/shoulders cleanly over Warzone!

### Add Your Commentary Mic
1. In **Sources**, click **`+`** → **Audio Input Capture** and select your microphone.
2. Add a **Noise Suppression (RNNoise)** filter to keep controller clicks and fan noise out of the stream.

---

## Step 3: Go Live on YouTube

1. Open **YouTube Studio** → **Create** → **Go Live**.
2. Copy your **Stream Key** (and choose **Ultra-low latency** if you want fast chat interaction).
3. In OBS, go to **Settings → Stream**:
   - Service: **YouTube - RTMPS**
   - Paste your Stream Key and click **OK**.
4. In **Settings → Output**:
   - Encoder: **Apple VT H264 Hardware Encoder** (macOS) or **NVIDIA NVENC H.264** (Windows)
   - Bitrate: `6000–9000 Kbps` for `1080p60` (YouTube supports higher bitrates than Twitch, which makes fast-moving Warzone foliage look much crisper).
5. Click **Start Streaming** and verify stream health in YouTube Studio.

---

## Pro Tips for Flawless Mask Tracking
- **Lighting:** Keep a soft light in front of your face (even a dim desk lamp or monitor light bar). Avoid strong backlighting behind your chair.
- **Camera Angle:** Mount your webcam near eye level so MediaPipe gets a clean frontal view of your eyes and eyebrows.
- **Keep Chrome Visible/Unthrottled:** On some laptops, minimizing the Chrome window running `anonymous` throttles `requestAnimationFrame` to 1 FPS. Keep the tab open in a non-minimized window (behind OBS or on a second monitor).
