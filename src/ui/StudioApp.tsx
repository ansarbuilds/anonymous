import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Copy,
  ExternalLink,
  FlipHorizontal2,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { FaceTracker, type TrackerStatus } from '../tracking/faceTracker';
import {
  DEFAULT_SMOOTHING_CONFIG,
  type BlendshapeMap,
  type SmoothingConfig,
} from '../tracking/types';
import {
  BUILTIN_MASK_METAS,
  createBuiltinMask,
  loadCustomGlbMask,
  loadTransformPreset,
  saveTransformPreset,
} from '../render/maskRegistry';
import {
  DEFAULT_MASK_TRANSFORM,
  type BackgroundMode,
  type MaskInstance,
  type MaskMeta,
  type MaskTransform,
} from '../render/masks/types';
import {
  DEFAULT_SCENE_SETTINGS,
  SceneManager,
  type SceneSettings,
} from '../render/sceneManager';
import { ObsWebRtcSender, type ObsBridgeState } from '../obs/webrtcSender';

type InspectorTab = 'calibrate' | 'scene' | 'tracking';
type ResolutionPreset = '720p60' | '1080p60';

const DISPLAY_BLENDSHAPES: Array<{ key: string; label: string }> = [
  { key: 'eyeSquintLeft', label: 'eyeSquint L' },
  { key: 'eyeSquintRight', label: 'eyeSquint R' },
  { key: 'eyeBlinkLeft', label: 'eyeBlink L' },
  { key: 'eyeBlinkRight', label: 'eyeBlink R' },
  { key: 'eyeWideLeft', label: 'eyeWide L' },
  { key: 'browDownLeft', label: 'browDown L' },
  { key: 'browDownRight', label: 'browDown R' },
  { key: 'jawOpen', label: 'jawOpen' },
];

export function StudioApp() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sceneRef = useRef<SceneManager | null>(null);
  const trackerRef = useRef<FaceTracker | null>(null);
  const obsSenderRef = useRef<ObsWebRtcSender | null>(null);
  const customMasksRef = useRef<Map<string, MaskInstance>>(new Map());
  const streamRef = useRef<MediaStream | null>(null);

  const [masks, setMasks] = useState<MaskMeta[]>(BUILTIN_MASK_METAS);
  const [activeMaskId, setActiveMaskId] = useState<string>('web-slinger');
  const [transform, setTransform] = useState<MaskTransform>(() =>
    loadTransformPreset('web-slinger', BUILTIN_MASK_METAS[0])
  );
  const [sceneSettings, setSceneSettings] = useState<SceneSettings>(DEFAULT_SCENE_SETTINGS);
  const [smoothing, setSmoothing] = useState<SmoothingConfig>(DEFAULT_SMOOTHING_CONFIG);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [resolution, setResolution] = useState<ResolutionPreset>('720p60');

  const [trackerStatus, setTrackerStatus] = useState<TrackerStatus>('idle');
  const [trackerDelegate, setTrackerDelegate] = useState<'GPU' | 'CPU'>('GPU');
  const [fps, setFps] = useState(0);
  const [latencyMs, setLatencyMs] = useState(0);
  const [hasFace, setHasFace] = useState(true);
  const [blendSnapshot, setBlendSnapshot] = useState<BlendshapeMap>({});

  const [obsState, setObsState] = useState<ObsBridgeState>({
    wsConnected: false,
    obsCount: 0,
    activePeers: 0,
  });
  const [copiedObs, setCopiedObs] = useState(false);
  const [activeTab, setActiveTab] = useState<InspectorTab>('calibrate');
  const [isDraggingGlb, setIsDraggingGlb] = useState(false);

  const mirroredRef = useRef(sceneSettings.mirrored);
  const cameraActiveRef = useRef(cameraActive);
  mirroredRef.current = sceneSettings.mirrored;
  cameraActiveRef.current = cameraActive;

  const obsUrl = `${window.location.origin}/obs`;

  // Select and mount a built-in or custom mask
  const selectMask = useCallback(
    (id: string, metaList?: MaskMeta[]) => {
      const list = metaList ?? masks;
      const meta = list.find((m) => m.id === id);
      setActiveMaskId(id);

      const preset = loadTransformPreset(id, meta);
      setTransform(preset);
      sceneRef.current?.setMaskTransform(preset);

      const custom = customMasksRef.current.get(id);
      if (custom) {
        sceneRef.current?.setMask(custom);
      } else {
        const instance = createBuiltinMask(id);
        sceneRef.current?.setMask(instance);
      }
    },
    [masks]
  );

  // Initialize Three.js SceneManager, FaceTracker, OBS WebRTC Sender, and 60 FPS loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new SceneManager(canvas);
    sceneRef.current = scene;

    const initialMask = createBuiltinMask('web-slinger');
    scene.setMask(initialMask);
    scene.setMaskTransform(loadTransformPreset('web-slinger', BUILTIN_MASK_METAS[0]));

    const tracker = new FaceTracker();
    trackerRef.current = tracker;

    const obsSender = new ObsWebRtcSender(canvas, (nextState) => {
      setObsState(nextState);
    });
    obsSenderRef.current = obsSender;
    obsSender.start();

    let rafId = 0;
    let frameCount = 0;
    let lastFpsTime = performance.now();
    let lastUiUpdate = 0;

    const loop = (nowMs: number) => {
      rafId = requestAnimationFrame(loop);

      const video = videoRef.current;
      const isLiveCam = cameraActiveRef.current && video && video.readyState >= 2;

      const frame =
        isLiveCam && tracker.getStatus() === 'ready'
          ? tracker.detect(video, nowMs, mirroredRef.current)
          : tracker.generateDemoFrame(nowMs * 0.001);

      scene.render(frame, isLiveCam ? video : null, nowMs);

      frameCount += 1;
      if (nowMs - lastFpsTime >= 500) {
        const elapsedSec = (nowMs - lastFpsTime) / 1000;
        setFps(Math.round(frameCount / elapsedSec));
        frameCount = 0;
        lastFpsTime = nowMs;
      }

      if (nowMs - lastUiUpdate >= 66) {
        lastUiUpdate = nowMs;
        setLatencyMs(Number(frame.inferenceMs.toFixed(1)));
        setHasFace(frame.hasFace);
        setBlendSnapshot({ ...frame.blendshapes });
      }
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      obsSender.dispose();
      tracker.dispose();
      scene.dispose();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Sync SceneSettings -> SceneManager
  useEffect(() => {
    sceneRef.current?.updateSettings(sceneSettings);
  }, [sceneSettings]);

  // Sync Smoothing -> FaceTracker
  useEffect(() => {
    trackerRef.current?.setSmoothing(smoothing);
  }, [smoothing]);

  // Sync MaskTransform -> SceneManager + localStorage preset
  const updateTransform = (patch: Partial<MaskTransform>) => {
    setTransform((prev) => {
      const next = { ...prev, ...patch };
      sceneRef.current?.setMaskTransform(next);
      saveTransformPreset(activeMaskId, next);
      return next;
    });
  };

  const resetTransform = () => {
    const meta = masks.find((m) => m.id === activeMaskId);
    const next: MaskTransform = {
      ...DEFAULT_MASK_TRANSFORM,
      ...(meta?.defaultTransform ?? {}),
    };
    setTransform(next);
    sceneRef.current?.setMaskTransform(next);
    saveTransformPreset(activeMaskId, next);
  };

  // Start / Stop Webcam + Lazy-init MediaPipe FaceLandmarker GPU Delegate
  const startCamera = useCallback(
    async (deviceId?: string, resPreset: ResolutionPreset = resolution) => {
      setCameraError(null);
      try {
        streamRef.current?.getTracks().forEach((t) => t.stop());

        const width = resPreset === '1080p60' ? 1920 : 1280;
        const height = resPreset === '1080p60' ? 1080 : 720;

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: deviceId ? { exact: deviceId } : undefined,
            width: { ideal: width },
            height: { ideal: height },
            frameRate: { ideal: 60, min: 30 },
          },
          audio: false,
        });

        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
          sceneRef.current?.resize(
            video.videoWidth || width,
            video.videoHeight || height
          );
          sceneRef.current?.setVideoSource(video);
        }

        setCameraActive(true);

        // Enumerate video input devices now that permission is granted
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = allDevices.filter((d) => d.kind === 'videoinput');
        setDevices(videoDevices);
        if (!deviceId && videoDevices[0]) {
          setSelectedDeviceId(videoDevices[0].deviceId);
        }

        // Load MediaPipe FaceLandmarker GPU model
        const tracker = trackerRef.current;
        if (tracker && tracker.getStatus() !== 'ready') {
          setTrackerStatus('loading');
          await tracker.init();
          setTrackerStatus(tracker.getStatus());
          setTrackerDelegate(tracker.getDelegate());
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to access webcam';
        setCameraError(message);
        setCameraActive(false);
      }
    },
    [resolution]
  );

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    sceneRef.current?.setVideoSource(null);
    sceneRef.current?.resize(1280, 720);
    trackerRef.current?.resetFilters();
    setCameraActive(false);
  }, []);

  // Custom .glb / .gltf import
  const handleGlbFile = async (file: File) => {
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setCameraError('Please drop a .glb or .gltf 3D mask file.');
      return;
    }
    setCameraError(null);
    try {
      const instance = await loadCustomGlbMask(file);
      customMasksRef.current.set(instance.meta.id, instance);
      const nextMasks = [...masks, instance.meta];
      setMasks(nextMasks);
      selectMask(instance.meta.id, nextMasks);
    } catch (err) {
      setCameraError(
        err instanceof Error ? `GLB load failed: ${err.message}` : 'Failed to load .glb mask'
      );
    }
  };

  const onDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingGlb(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await handleGlbFile(file);
    }
  };

  // Hotkeys 1-4 for instant mid-game mask swaps
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < masks.length) {
        selectMask(masks[idx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [masks, selectMask]);

  const copyObsUrl = async () => {
    try {
      await navigator.clipboard.writeText(obsUrl);
      setCopiedObs(true);
      window.setTimeout(() => setCopiedObs(false), 1800);
    } catch {
      // Fallback selection ignored
    }
  };

  const openPopout = () => {
    window.open(
      `${obsUrl}?mode=popout`,
      'anonymous-obs-popout',
      'width=1280,height=720,menubar=no,toolbar=no,location=no,status=no'
    );
  };

  const activeMask = masks.find((m) => m.id === activeMaskId);

  return (
    <div className="studio-shell">
      {/* Hidden webcam feed element */}
      <video ref={videoRef} playsInline muted style={{ display: 'none' }} />
      <input
        ref={fileInputRef}
        type="file"
        accept=".glb,.gltf"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleGlbFile(f);
          e.target.value = '';
        }}
      />

      {/* Top Broadcast Bar */}
      <header className="topbar">
        <div className="brand-group">
          <span className="brand-dot" />
          <span className="brand-name">anonymous</span>
          <span className="brand-tag">100% LOCAL · 60 FPS</span>
        </div>

        <div className="telemetry-strip">
          <div className="pill">
            <span className={`pill-dot ${fps >= 45 ? 'ok' : 'warn'}`} />
            <span>{fps} FPS</span>
            <span>·</span>
            <span>{latencyMs} ms</span>
          </div>

          <div className="pill">
            <span
              className={`pill-dot ${
                cameraActive
                  ? trackerStatus === 'ready' && hasFace
                    ? 'ok'
                    : 'warn'
                  : 'cyan'
              }`}
            />
            <span>
              {cameraActive
                ? trackerStatus === 'loading'
                  ? 'LOADING MEDIAPIPE...'
                  : hasFace
                    ? `FACE LOCK (${trackerDelegate})`
                    : 'NO FACE'
                : 'DEMO PREVIEW'}
            </span>
          </div>

          <div className="pill">
            <span className={`pill-dot ${obsState.obsCount > 0 ? 'ok' : obsState.wsConnected ? 'cyan' : ''}`} />
            <span>
              {obsState.obsCount > 0
                ? `OBS LIVE (${obsState.obsCount})`
                : obsState.wsConnected
                  ? 'OBS READY'
                  : 'OBS OFFLINE'}
            </span>
          </div>
        </div>

        <div className="actions-group">
          <button className="btn btn-obs" onClick={copyObsUrl} title={obsUrl}>
            {copiedObs ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedObs ? 'Copied /obs URL' : 'Copy OBS URL'}</span>
          </button>

          <button className="btn" onClick={openPopout} title="Open chromeless Pop-Out Window for OBS Window Capture">
            <ExternalLink size={14} />
            <span>Pop-Out</span>
          </button>

          {cameraActive ? (
            <button className="btn" onClick={stopCamera}>
              <CameraOff size={14} />
              <span>Stop Cam</span>
            </button>
          ) : (
            <button className="btn btn-primary" onClick={() => startCamera(selectedDeviceId || undefined)}>
              <Camera size={14} />
              <span>Start Webcam</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Stage + Right Inspector */}
      <main className="studio-body">
        <section className="stage-column">
          <div
            className={`viewport-frame ${
              sceneSettings.backgroundMode === 'transparent' ? 'checkerboard' : ''
            } ${isDraggingGlb ? 'dragging' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingGlb(true);
            }}
            onDragLeave={() => setIsDraggingGlb(false)}
            onDrop={onDrop}
          >
            <canvas
              ref={canvasRef}
              className="stage-canvas"
              width={1280}
              height={720}
            />

            <div className="stage-overlay-top">
              <div className="stage-badge">
                <Sparkles size={13} color={activeMask?.accent ?? '#ef4444'} />
                <strong>{activeMask?.name ?? 'Mask'}</strong>
                <code>
                  {sceneSettings.occlusionEnabled
                    ? `occlusion:${activeMask?.occlusionMode ?? 'none'}`
                    : 'occlusion:off'}
                </code>
              </div>

              <button
                className="stage-badge"
                style={{ cursor: 'pointer' }}
                onClick={() =>
                  setSceneSettings((s) => ({ ...s, mirrored: !s.mirrored }))
                }
              >
                <FlipHorizontal2 size={13} />
                <span>{sceneSettings.mirrored ? 'Mirrored' : 'Unmirrored'}</span>
              </button>
            </div>

            {!cameraActive && (
              <div className="camera-banner">
                <span>
                  Previewing live 3D mask animation · Click <strong>Start Webcam</strong> for real-time MediaPipe tracking
                </span>
              </div>
            )}

            {isDraggingGlb && (
              <div className="drop-overlay">
                <Upload size={32} />
                <span>Drop .glb / .gltf 3D Mask to Mount</span>
              </div>
            )}
          </div>

          {/* Bottom Mask Switcher Dock */}
          <div className="mask-dock">
            {masks.map((m, i) => (
              <button
                key={m.id}
                className={`mask-card ${m.id === activeMaskId ? 'active' : ''}`}
                style={{ '--card-accent': m.accent } as React.CSSProperties}
                onClick={() => selectMask(m.id)}
              >
                <div className="mask-card-head">
                  <span className="mask-swatch" />
                  {i < 9 && <span className="mask-hotkey">{i + 1}</span>}
                </div>
                <div>
                  <div className="mask-name">{m.name}</div>
                  <div className="mask-tagline">{m.tagline}</div>
                </div>
              </button>
            ))}

            <button
              className="mask-upload-card"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={18} />
              <span>Import .glb</span>
            </button>
          </div>
        </section>

        {/* Right Studio Inspector */}
        <aside className="inspector">
          <div className="inspector-tabs">
            <button
              className={`tab-btn ${activeTab === 'calibrate' ? 'active' : ''}`}
              onClick={() => setActiveTab('calibrate')}
            >
              Calibrate
            </button>
            <button
              className={`tab-btn ${activeTab === 'scene' ? 'active' : ''}`}
              onClick={() => setActiveTab('scene')}
            >
              Scene & OBS
            </button>
            <button
              className={`tab-btn ${activeTab === 'tracking' ? 'active' : ''}`}
              onClick={() => setActiveTab('tracking')}
            >
              Tracking
            </button>
          </div>

          <div className="inspector-scroll">
            {cameraError && <div className="error-toast">{cameraError}</div>}

            {activeTab === 'calibrate' && (
              <>
                <div>
                  <div className="section-header">
                    <span className="section-title">Mask Fit & Transform</span>
                    <button className="link-btn" onClick={resetTransform}>
                      <RotateCcw size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
                      Reset
                    </button>
                  </div>

                  <div className="control-group">
                    <SliderControl
                      label="Scale"
                      value={transform.scale}
                      min={0.6}
                      max={1.5}
                      step={0.01}
                      format={(v) => `${v.toFixed(2)}×`}
                      onChange={(scale) => updateTransform({ scale })}
                    />
                    <SliderControl
                      label="Offset X"
                      value={transform.offsetX}
                      min={-0.06}
                      max={0.06}
                      step={0.001}
                      format={(v) => `${(v * 100).toFixed(1)} cm`}
                      onChange={(offsetX) => updateTransform({ offsetX })}
                    />
                    <SliderControl
                      label="Offset Y"
                      value={transform.offsetY}
                      min={-0.06}
                      max={0.06}
                      step={0.001}
                      format={(v) => `${(v * 100).toFixed(1)} cm`}
                      onChange={(offsetY) => updateTransform({ offsetY })}
                    />
                    <SliderControl
                      label="Offset Z (Depth)"
                      value={transform.offsetZ}
                      min={-0.06}
                      max={0.06}
                      step={0.001}
                      format={(v) => `${(v * 100).toFixed(1)} cm`}
                      onChange={(offsetZ) => updateTransform({ offsetZ })}
                    />
                    <SliderControl
                      label="Pitch (Rot X)"
                      value={transform.rotX}
                      min={-25}
                      max={25}
                      step={0.5}
                      format={(v) => `${v.toFixed(1)}°`}
                      onChange={(rotX) => updateTransform({ rotX })}
                    />
                    <SliderControl
                      label="Yaw (Rot Y)"
                      value={transform.rotY}
                      min={-25}
                      max={25}
                      step={0.5}
                      format={(v) => `${v.toFixed(1)}°`}
                      onChange={(rotY) => updateTransform({ rotY })}
                    />
                    <SliderControl
                      label="Camera FOV"
                      value={sceneSettings.fov}
                      min={40}
                      max={68}
                      step={1}
                      format={(v) => `${v}°`}
                      onChange={(fov) => setSceneSettings((s) => ({ ...s, fov }))}
                    />
                  </div>
                </div>

                <div>
                  <div className="section-header">
                    <span className="section-title">Live ARKit Blendshapes</span>
                  </div>
                  <div className="meter-list">
                    {DISPLAY_BLENDSHAPES.map(({ key, label }) => {
                      const val = Math.min(1, Math.max(0, blendSnapshot[key] ?? 0));
                      return (
                        <div key={key} className="meter-row">
                          <span>{label}</span>
                          <div className="meter-track">
                            <div
                              className="meter-fill"
                              style={{ width: `${Math.round(val * 100)}%` }}
                            />
                          </div>
                          <span>{Math.round(val * 100)}%</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {activeTab === 'scene' && (
              <>
                <div>
                  <div className="section-header">
                    <span className="section-title">OBS Browser Source Bridge</span>
                  </div>
                  <div className="obs-box">
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                      Add as an OBS <strong>Browser Source</strong> (1280×720, uncheck{' '}
                      <em>Shutdown source when not visible</em>). Zero CLI flags needed.
                    </div>
                    <code className="obs-url-code">{obsUrl}</code>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button className="btn btn-obs" style={{ flex: 1 }} onClick={copyObsUrl}>
                        {copiedObs ? <Check size={13} /> : <Copy size={13} />}
                        <span>{copiedObs ? 'Copied' : 'Copy URL'}</span>
                      </button>
                      <button className="btn" onClick={openPopout}>
                        <ExternalLink size={13} />
                        <span>Pop-Out</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="section-header">
                    <span className="section-title">Background & Chroma-Key</span>
                  </div>
                  <div className="segmented">
                    {(
                      [
                        ['webcam', 'Camera'],
                        ['chroma-green', 'Green'],
                        ['chroma-magenta', 'Magenta'],
                        ['transparent', 'Alpha'],
                      ] as Array<[BackgroundMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        className={`seg-btn ${
                          sceneSettings.backgroundMode === mode ? 'active' : ''
                        }`}
                        onClick={() =>
                          setSceneSettings((s) => ({ ...s, backgroundMode: mode }))
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="section-header">
                    <span className="section-title">Occlusion & Lighting</span>
                  </div>
                  <div className="control-group">
                    <ToggleControl
                      label="Head Occlusion Mesh"
                      checked={sceneSettings.occlusionEnabled}
                      onChange={(occlusionEnabled) =>
                        setSceneSettings((s) => ({ ...s, occlusionEnabled }))
                      }
                    />
                    <ToggleControl
                      label="Show Occlusion Wireframe"
                      checked={sceneSettings.showOcclusionWireframe}
                      onChange={(showOcclusionWireframe) =>
                        setSceneSettings((s) => ({ ...s, showOcclusionWireframe }))
                      }
                    />
                    <ToggleControl
                      label="Ambient Room Light Sync"
                      checked={sceneSettings.ambientLightSync}
                      onChange={(ambientLightSync) =>
                        setSceneSettings((s) => ({ ...s, ambientLightSync }))
                      }
                    />
                    <SliderControl
                      label="Studio Light Intensity"
                      value={sceneSettings.lightIntensity}
                      min={0.5}
                      max={2.2}
                      step={0.05}
                      format={(v) => `${v.toFixed(2)}×`}
                      onChange={(lightIntensity) =>
                        setSceneSettings((s) => ({ ...s, lightIntensity }))
                      }
                    />
                  </div>
                </div>
              </>
            )}

            {activeTab === 'tracking' && (
              <>
                <div>
                  <div className="section-header">
                    <span className="section-title">Webcam Source</span>
                  </div>
                  <div className="control-group">
                    <select
                      className="select-input"
                      value={selectedDeviceId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedDeviceId(nextId);
                        if (cameraActive) startCamera(nextId, resolution);
                      }}
                    >
                      {devices.length === 0 ? (
                        <option value="">Default Webcam</option>
                      ) : (
                        devices.map((d, idx) => (
                          <option key={d.deviceId} value={d.deviceId}>
                            {d.label || `Camera ${idx + 1}`}
                          </option>
                        ))
                      )}
                    </select>

                    <div className="segmented" style={{ gridTemplateColumns: '1fr 1fr' }}>
                      {(['720p60', '1080p60'] as ResolutionPreset[]).map((preset) => (
                        <button
                          key={preset}
                          className={`seg-btn ${resolution === preset ? 'active' : ''}`}
                          onClick={() => {
                            setResolution(preset);
                            if (cameraActive) startCamera(selectedDeviceId || undefined, preset);
                          }}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="section-header">
                    <span className="section-title">One Euro Filter (Anti-Jitter)</span>
                    <button
                      className="link-btn"
                      onClick={() => setSmoothing(DEFAULT_SMOOTHING_CONFIG)}
                    >
                      Default
                    </button>
                  </div>
                  <div className="control-group">
                    <SliderControl
                      label="Stillness Stability (minCutoff)"
                      value={smoothing.minCutoff}
                      min={0.3}
                      max={4.0}
                      step={0.1}
                      format={(v) => `${v.toFixed(1)} Hz`}
                      onChange={(minCutoff) =>
                        setSmoothing((s) => ({ ...s, minCutoff }))
                      }
                    />
                    <SliderControl
                      label="Fast Turn Snap (beta)"
                      value={smoothing.beta}
                      min={0.0}
                      max={0.25}
                      step={0.01}
                      format={(v) => v.toFixed(2)}
                      onChange={(beta) => setSmoothing((s) => ({ ...s, beta }))}
                    />
                    <SliderControl
                      label="Blendshape Responsiveness"
                      value={smoothing.blendshapeResponsiveness}
                      min={0.3}
                      max={1.8}
                      step={0.05}
                      format={(v) => `${Math.round(v * 100)}%`}
                      onChange={(blendshapeResponsiveness) =>
                        setSmoothing((s) => ({ ...s, blendshapeResponsiveness }))
                      }
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}

interface SliderControlProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}

function SliderControl({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: SliderControlProps) {
  return (
    <label className="slider-row">
      <div className="slider-label">
        <span>{label}</span>
        <span className="slider-val">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
      />
    </label>
  );
}

interface ToggleControlProps {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleControl({ label, checked, onChange }: ToggleControlProps) {
  return (
    <div className="toggle-row">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        className={`switch ${checked ? 'on' : ''}`}
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}
