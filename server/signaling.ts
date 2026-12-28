import type { Plugin } from 'vite';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';

interface ClientMeta {
  id: string;
  role: 'studio' | 'obs' | 'unknown';
  ws: WebSocket;
}

interface SignalPayload {
  type: string;
  role?: 'studio' | 'obs';
  targetId?: string;
  fromId?: string;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  [key: string]: unknown;
}

let nextClientId = 1;

function attachSignaling(httpServer: { on: (event: string, listener: (...args: unknown[]) => void) => void }) {
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Map<string, ClientMeta>();

  const sendJson = (ws: WebSocket, data: Record<string, unknown>) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
    }
  };

  const broadcastObsCount = () => {
    let obsCount = 0;
    for (const client of clients.values()) {
      if (client.role === 'obs' && client.ws.readyState === WebSocket.OPEN) {
        obsCount += 1;
      }
    }
    for (const client of clients.values()) {
      if (client.role === 'studio') {
        sendJson(client.ws, { type: 'obs-count', count: obsCount });
      }
    }
  };

  httpServer.on('upgrade', (req: unknown, socket: unknown, head: unknown) => {
    const request = req as IncomingMessage;
    const url = request.url ?? '';
    if (!url.startsWith('/ws/obs')) {
      return;
    }
    wss.handleUpgrade(request, socket as Duplex, head as Buffer, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws) => {
    const id = `c_${nextClientId++}`;
    const meta: ClientMeta = { id, role: 'unknown', ws };
    clients.set(id, meta);
    sendJson(ws, { type: 'welcome', id });

    ws.on('message', (raw) => {
      let msg: SignalPayload;
      try {
        msg = JSON.parse(String(raw)) as SignalPayload;
      } catch {
        return;
      }

      if (msg.type === 'register' && (msg.role === 'studio' || msg.role === 'obs')) {
        meta.role = msg.role;
        if (meta.role === 'obs') {
          // Notify all connected studios that a new OBS receiver is ready for an offer
          for (const client of clients.values()) {
            if (client.role === 'studio') {
              sendJson(client.ws, { type: 'obs-joined', obsId: id });
            }
          }
          broadcastObsCount();
        } else if (meta.role === 'studio') {
          // Tell the newly connected studio about any already-waiting OBS receivers
          for (const client of clients.values()) {
            if (client.role === 'obs' && client.ws.readyState === WebSocket.OPEN) {
              sendJson(ws, { type: 'obs-joined', obsId: client.id });
            }
          }
          broadcastObsCount();
        }
        return;
      }

      // Direct peer-to-peer WebRTC signaling relay (offer / answer / ice)
      if (msg.targetId) {
        const target = clients.get(msg.targetId);
        if (target) {
          sendJson(target.ws, { ...msg, fromId: id });
        }
        return;
      }

      // Broadcast fallback to opposite role
      const targetRole = meta.role === 'studio' ? 'obs' : 'studio';
      for (const client of clients.values()) {
        if (client.role === targetRole) {
          sendJson(client.ws, { ...msg, fromId: id });
        }
      }
    });

    ws.on('close', () => {
      const wasObs = meta.role === 'obs';
      const wasStudio = meta.role === 'studio';
      clients.delete(id);

      if (wasObs) {
        for (const client of clients.values()) {
          if (client.role === 'studio') {
            sendJson(client.ws, { type: 'obs-left', obsId: id });
          }
        }
        broadcastObsCount();
      } else if (wasStudio) {
        for (const client of clients.values()) {
          if (client.role === 'obs') {
            sendJson(client.ws, { type: 'studio-left', studioId: id });
          }
        }
      }
    });
  });
}

export function obsSignalingPlugin(): Plugin {
  return {
    name: 'anonymous-obs-signaling',
    configureServer(server) {
      if (server.httpServer) {
        attachSignaling(server.httpServer);
      }
    },
    configurePreviewServer(server) {
      if (server.httpServer) {
        attachSignaling(server.httpServer);
      }
    },
  };
}
