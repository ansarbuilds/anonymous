import { useEffect, useRef, useState } from 'react';

interface SignalMessage {
  type: string;
  fromId?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

type ReceiverStatus = 'connecting' | 'waiting' | 'live';

/**
 * Chromeless OBS Browser Source & Pop-Out receiver route (/obs).
 * Receives canvas.captureStream(60) over localhost WebRTC with playoutDelayHint = 0
 * so OBS never needs --enable-media-stream CLI flags or virtual camera drivers.
 */
export function ObsReceiver() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<ReceiverStatus>('connecting');

  useEffect(() => {
    document.body.style.background = 'transparent';
    document.documentElement.style.background = 'transparent';
    document.body.style.overflow = 'hidden';

    let disposed = false;
    let ws: WebSocket | null = null;
    let pc: RTCPeerConnection | null = null;
    let reconnectTimer: number | null = null;

    const cleanupPeer = () => {
      if (pc) {
        pc.close();
        pc = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const connect = () => {
      if (disposed) return;
      setStatus('connecting');

      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${protocol}://${window.location.host}/ws/obs`);

      ws.onopen = () => {
        setStatus('waiting');
        ws?.send(JSON.stringify({ type: 'register', role: 'obs' }));
      };

      ws.onmessage = async (event) => {
        let msg: SignalMessage;
        try {
          msg = JSON.parse(String(event.data)) as SignalMessage;
        } catch {
          return;
        }

        if (msg.type === 'offer' && msg.fromId && msg.sdp) {
          cleanupPeer();
          const studioId = msg.fromId;
          pc = new RTCPeerConnection({ iceServers: [] });

          pc.ontrack = (trackEvent) => {
            // Sub-frame localhost latency hint (Chromium / OBS CEF)
            const receiver = trackEvent.receiver as RTCRtpReceiver & {
              playoutDelayHint?: number;
            };
            if ('playoutDelayHint' in receiver) {
              receiver.playoutDelayHint = 0;
            }

            if (videoRef.current && trackEvent.streams[0]) {
              videoRef.current.srcObject = trackEvent.streams[0];
              videoRef.current.play().catch(() => {});
              setStatus('live');
            }
          };

          pc.onicecandidate = (e) => {
            if (e.candidate && ws?.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'ice',
                  targetId: studioId,
                  candidate: e.candidate.toJSON(),
                })
              );
            }
          };

          pc.onconnectionstatechange = () => {
            if (pc?.connectionState === 'disconnected' || pc?.connectionState === 'failed') {
              setStatus('waiting');
            }
          };

          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);

          if (ws?.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'answer',
                targetId: studioId,
                sdp: pc.localDescription,
              })
            );
          }
        } else if (msg.type === 'ice' && msg.candidate && pc) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
          } catch {
            // Ignore late ICE
          }
        } else if (msg.type === 'studio-left') {
          cleanupPeer();
          setStatus('waiting');
        }
      };

      ws.onclose = () => {
        cleanupPeer();
        if (!disposed) {
          setStatus('connecting');
          reconnectTimer = window.setTimeout(connect, 1500);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      cleanupPeer();
      ws?.close();
    };
  }, []);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        background: 'transparent',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          display: status === 'live' ? 'block' : 'none',
        }}
      />

      {status !== 'live' && (
        <div
          style={{
            padding: '12px 18px',
            borderRadius: '10px',
            background: 'rgba(10, 12, 16, 0.84)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
            color: '#e4e4e7',
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: '12px',
            letterSpacing: '0.02em',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
          }}
        >
          <span
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '999px',
              background: status === 'waiting' ? '#f59e0b' : '#71717a',
              boxShadow: status === 'waiting' ? '0 0 10px #f59e0b' : 'none',
            }}
          />
          <span>
            {status === 'waiting'
              ? 'anonymous /obs · Waiting for Studio feed at localhost:5173'
              : 'anonymous /obs · Connecting to local signaling relay...'}
          </span>
        </div>
      )}
    </div>
  );
}
