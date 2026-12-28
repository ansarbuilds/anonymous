export interface ObsBridgeState {
  wsConnected: boolean;
  obsCount: number;
  activePeers: number;
}

interface SignalMessage {
  type: string;
  obsId?: string;
  fromId?: string;
  count?: number;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
}

export class ObsWebRtcSender {
  private ws: WebSocket | null = null;
  private canvas: HTMLCanvasElement;
  private stream: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private reconnectTimer: number | null = null;
  private disposed = false;

  private state: ObsBridgeState = {
    wsConnected: false,
    obsCount: 0,
    activePeers: 0,
  };
  private onStateChange: (state: ObsBridgeState) => void;

  constructor(canvas: HTMLCanvasElement, onStateChange: (state: ObsBridgeState) => void) {
    this.canvas = canvas;
    this.onStateChange = onStateChange;
  }

  start(): void {
    if (this.disposed) return;
    if (!this.stream && typeof this.canvas.captureStream === 'function') {
      this.stream = this.canvas.captureStream(60);
    }
    this.connectWs();
  }

  private emitState(): void {
    let activePeers = 0;
    for (const pc of this.peers.values()) {
      if (pc.connectionState === 'connected' || pc.iceConnectionState === 'connected') {
        activePeers += 1;
      }
    }
    this.state = { ...this.state, activePeers };
    this.onStateChange(this.state);
  }

  private connectWs(): void {
    if (this.disposed) return;
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const wsUrl = `${protocol}://${window.location.host}/ws/obs`;

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.state.wsConnected = true;
      this.emitState();
      ws.send(JSON.stringify({ type: 'register', role: 'studio' }));
    };

    ws.onmessage = async (event) => {
      let msg: SignalMessage;
      try {
        msg = JSON.parse(String(event.data)) as SignalMessage;
      } catch {
        return;
      }

      if (msg.type === 'obs-count' && typeof msg.count === 'number') {
        this.state.obsCount = msg.count;
        this.emitState();
        return;
      }

      if (msg.type === 'obs-joined' && msg.obsId) {
        await this.createOfferForPeer(msg.obsId);
        return;
      }

      if (msg.type === 'obs-left' && msg.obsId) {
        this.closePeer(msg.obsId);
        return;
      }

      if (msg.type === 'answer' && msg.fromId && msg.sdp) {
        const pc = this.peers.get(msg.fromId);
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        }
        return;
      }

      if (msg.type === 'ice' && msg.fromId && msg.candidate) {
        const pc = this.peers.get(msg.fromId);
        if (pc) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
          } catch {
            // Ignore late ICE candidates
          }
        }
      }
    };

    ws.onclose = () => {
      this.state.wsConnected = false;
      this.state.obsCount = 0;
      this.closeAllPeers();
      this.emitState();

      if (!this.disposed) {
        this.reconnectTimer = window.setTimeout(() => this.connectWs(), 1500);
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }

  private async createOfferForPeer(obsId: string): Promise<void> {
    this.closePeer(obsId);

    // Pure localhost peer connection (no external STUN/TURN needed)
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.peers.set(obsId, pc);

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        const sender = pc.addTrack(track, this.stream);
        try {
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}];
          }
          params.encodings[0].maxBitrate = 8_000_000;
          params.encodings[0].maxFramerate = 60;
          await sender.setParameters(params);
        } catch {
          // Optional bitrate hint not supported in all browsers
        }
      }
    }

    pc.onicecandidate = (e) => {
      if (e.candidate && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'ice',
            targetId: obsId,
            candidate: e.candidate.toJSON(),
          })
        );
      }
    };

    pc.onconnectionstatechange = () => {
      this.emitState();
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.closePeer(obsId);
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'offer',
          targetId: obsId,
          sdp: pc.localDescription,
        })
      );
    }
  }

  private closePeer(obsId: string): void {
    const pc = this.peers.get(obsId);
    if (pc) {
      pc.close();
      this.peers.delete(obsId);
      this.emitState();
    }
  }

  private closeAllPeers(): void {
    for (const pc of this.peers.values()) {
      pc.close();
    }
    this.peers.clear();
  }

  dispose(): void {
    this.disposed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
    }
    this.closeAllPeers();
    this.ws?.close();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}
