import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import { SmartNarrator } from '../narrator/GeminiNarrator';
import type { Attribute, GameState, LorePack, PlotEdit, RuleProfileId } from '../../types';
import {
  getOrCreateClientToken,
  replaceHostedRoomCode,
  saveGuestSession,
  saveHostedRoom,
  type SavedRoom,
} from '../storage/campaignCache';
import {
  act,
  createRoom,
  editRoomPlot,
  genCode,
  joinRoom,
  restoreRoom,
  startGame,
  toSavedRoom,
  type Phase,
  type Room,
} from './room';

export interface Snapshot {
  phase: Phase;
  hostId: string;
  maxPlayers: number;
  connectedIds: string[];
  state: GameState;
}

/** Interface comum: a UI não sabe se é anfitrião ou convidado. */
export interface Session {
  code: string;
  you: string;
  isHost: boolean;
  start(): void;
  act(action: string, attr: Attribute, itemName?: string, autoAttr?: boolean): void;
  editPlot(edit: PlotEdit): void;
  close(): void;
}

interface Handlers {
  onState(s: Snapshot): void;
  onError(msg: string): void;
  onInfo?(msg: string): void;
  onCodeChange?(code: string): void;
}

export interface HostOptions {
  name: string;
  archetype?: string;
  maxPlayers?: number;
  rules: RuleProfileId | 'auto';
  lore?: LorePack | null;
}

const PREFIX = 'rpgmestre-';

const PEER_OPTIONS: PeerOptions = {
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
    ],
  },
};

function mountHostPeer(
  initialRoom: Room,
  preferredCode: string | null,
  h: Handlers,
  opts: { allowRotateOnUnavailable: boolean; originalSavedCode?: string },
): Promise<Session> {
  return new Promise((resolve, reject) => {
    const room = initialRoom;
    const conns = new Map<DataConnection, string>();
    const narrator = new SmartNarrator((warn) => h.onInfo?.(warn));
    let activePeer: Peer | null = null;
    let settled = false;
    let closedByUser = false;
    let retriedSameCode = false;

    const getConnectedIds = () => [room.hostId, ...Array.from(new Set(conns.values()))];
    const snapshot = (): Snapshot => ({
      phase: room.phase,
      hostId: room.hostId,
      maxPlayers: room.maxPlayers,
      connectedIds: getConnectedIds(),
      state: room.state,
    });

    const persist = () => {
      saveHostedRoom(toSavedRoom(room));
    };

    const broadcast = () => {
      persist();
      const snap = snapshot();
      h.onState(snap);
      for (const c of conns.keys()) {
        if (c.open) c.send({ t: 'state', ...snap });
      }
    };

    // Heartbeat de 15s para manter conexões WebRTC vivas no celular
    const heartbeat = setInterval(() => {
      if (closedByUser) return;
      for (const c of conns.keys()) {
        if (c.open) {
          try {
            c.send({ t: 'ping' });
          } catch {
            // ignore dead socket
          }
        }
      }
    }, 15000);

    const handleWake = () => {
      if (closedByUser || !activePeer || activePeer.destroyed) return;
      if (activePeer.disconnected) {
        try {
          activePeer.reconnect();
        } catch {
          // ignore
        }
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleWake);
      document.addEventListener('visibilitychange', handleWake);
    }

    const cleanup = () => {
      closedByUser = true;
      clearInterval(heartbeat);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleWake);
        document.removeEventListener('visibilitychange', handleWake);
      }
      persist();
      activePeer?.destroy();
    };

    const openWithCode = (code: string, attempt: number) => {
      const peer = new Peer(PREFIX + code, PEER_OPTIONS);
      activePeer = peer;
      room.code = code;

      peer.on('disconnected', () => {
        if (!closedByUser && !peer.destroyed) {
          setTimeout(() => {
            if (!closedByUser && !peer.destroyed && peer.disconnected) {
              try {
                peer.reconnect();
              } catch {
                // ignore
              }
            }
          }, 1500);
        }
      });

      peer.on('error', (e: { type?: string }) => {
        if (e.type === 'unavailable-id' && !settled) {
          peer.destroy();
          if (preferredCode && code === preferredCode && !retriedSameCode) {
            retriedSameCode = true;
            h.onInfo?.(`Código ${code} ainda liberando no servidor; tentando reconectar…`);
            setTimeout(() => openWithCode(code, attempt + 1), 1500);
            return;
          }
          if (opts.allowRotateOnUnavailable && attempt < 5) {
            const newCode = genCode(() => false);
            if (opts.originalSavedCode && newCode !== opts.originalSavedCode) {
              h.onInfo?.(
                `O código ${opts.originalSavedCode} ainda estava ocupado. A sala foi reaberta com o novo código ${newCode}, mantendo todo o progresso salvo.`,
              );
            }
            openWithCode(newCode, attempt + 1);
            return;
          }
        }
        const msg = 'Erro de conexão P2P: ' + (e.type ?? 'desconhecido');
        h.onError(msg);
        if (!settled) {
          settled = true;
          reject(e);
        }
      });

      peer.on('connection', (conn) => {
        conn.on('data', async (raw) => {
          const m = raw as {
            t: string;
            name?: string;
            archetype?: string;
            token?: string;
            action?: string;
            attr?: Attribute;
            itemName?: string;
            autoAttr?: boolean;
            edit?: PlotEdit;
          };
          if (m.t === 'pong' || m.t === 'ping') {
            if (m.t === 'ping' && conn.open) conn.send({ t: 'pong' });
            return;
          }
          if (m.t === 'join') {
            const r = joinRoom(
              room,
              String(m.name ?? '').trim().slice(0, 24) || 'Convidado',
              m.archetype,
              typeof m.token === 'string' ? m.token : undefined,
              getConnectedIds(),
            );
            if ('error' in r) {
              conn.send({ t: 'error', msg: r.error });
              return;
            }
            conns.set(conn, r.playerId);
            conn.send({ t: 'joined', code: room.code, you: r.playerId });
            if (r.reconnected) {
              const label = room.state.players.find((p) => p.id === r.playerId)?.name ?? 'Jogador';
              h.onInfo?.(`${label} reconectou à ficha salva.`);
            }
            broadcast();
            return;
          }
          const pid = conns.get(conn);
          if (!pid) return;
          if (m.t === 'act') {
            const e = await act(room, pid, String(m.action ?? ''), m.attr as Attribute, narrator, {
              itemName: typeof m.itemName === 'string' ? m.itemName : undefined,
              autoAttr: Boolean(m.autoAttr),
            });
            if (e) conn.send({ t: 'error', msg: e });
            else broadcast();
          } else if (m.t === 'start') {
            const e = startGame(room, pid);
            if (e) conn.send({ t: 'error', msg: e });
            else broadcast();
          } else if (m.t === 'plot_edit' && m.edit) {
            const e = editRoomPlot(room, pid, m.edit);
            if (e) conn.send({ t: 'error', msg: e });
            else broadcast();
          }
        });
        conn.on('close', () => {
          if (conns.delete(conn)) broadcast();
        });
      });

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        if (opts.originalSavedCode && room.code !== opts.originalSavedCode) {
          replaceHostedRoomCode(opts.originalSavedCode, toSavedRoom(room));
          h.onCodeChange?.(room.code);
        } else {
          persist();
        }
        h.onState(snapshot());
        resolve({
          code: room.code,
          you: room.hostId,
          isHost: true,
          start() {
            const e = startGame(room, room.hostId);
            if (e) h.onError(e);
            else broadcast();
          },
          async act(action, attr, itemName, autoAttr) {
            const e = await act(room, room.hostId, action, attr, narrator, { itemName, autoAttr });
            if (e) h.onError(e);
            else broadcast();
          },
          editPlot(edit) {
            const e = editRoomPlot(room, room.hostId, edit);
            if (e) h.onError(e);
            else broadcast();
          },
          close: cleanup,
        });
      });
    };

    const startCode = preferredCode ?? genCode(() => false);
    openWithCode(startCode, 0);
  });
}

/**
 * Anfitrião: seu navegador é a "autoridade" (dados, Mini-RAG/IA, turnos) e salva a sala em cache.
 */
export function hostSession(options: HostOptions, h: Handlers): Promise<Session> {
  const code = genCode(() => false);
  const room = createRoom(code, options.name, options.rules, {
    archetype: options.archetype,
    maxPlayers: options.maxPlayers,
    lore: options.lore ?? null,
    hostToken: getOrCreateClientToken(),
  });
  return mountHostPeer(room, code, h, { allowRotateOnUnavailable: true });
}

/**
 * Reabre uma sala salva no cache do anfitrião, preservando fichas, tokens, história, fatos e log.
 */
export function resumeHostedSession(
  saved: SavedRoom,
  h: Handlers,
  opts: { forceNewCode?: boolean } = {},
): Promise<Session> {
  const room = restoreRoom(saved);
  if (!room.playerTokens[room.hostId]) {
    room.playerTokens[room.hostId] = getOrCreateClientToken();
  }
  const targetCode = opts.forceNewCode ? null : room.code;
  return mountHostPeer(room, targetCode, h, {
    allowRotateOnUnavailable: true,
    originalSavedCode: saved.code,
  });
}

/**
 * Convidado: conecta ao anfitrião com token persistente e tenta reconectar automaticamente
 * se a tela do celular apagar ou a rede oscilar.
 */
export function joinSession(
  code: string,
  name: string,
  h: Handlers,
  archetype?: string,
): Promise<Session> {
  return new Promise((resolve, reject) => {
    const roomCode = code.trim().toUpperCase();
    const token = getOrCreateClientToken();
    const peer = new Peer(PEER_OPTIONS);
    let activeConn: DataConnection | null = null;
    let settled = false;
    let closedByUser = false;
    let reconnectAttempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const failInitial = (msg: string) => {
      h.onError(msg);
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error(msg));
      }
    };

    const scheduleReconnect = () => {
      if (closedByUser || !settled || reconnectTimer) return;
      const delay = Math.min(10000, 1500 * Math.pow(1.8, reconnectAttempt));
      reconnectAttempt += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (closedByUser || peer.destroyed) return;
        if (peer.disconnected) {
          try {
            peer.reconnect();
          } catch {
            // ignore
          }
        }
        connectToHost(true);
      }, delay);
    };

    const handleWake = () => {
      if (closedByUser || !settled) return;
      if (peer.disconnected && !peer.destroyed) {
        try {
          peer.reconnect();
        } catch {
          // ignore
        }
      }
      if (!activeConn || !activeConn.open) {
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        connectToHost(true);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleWake);
      document.addEventListener('visibilitychange', handleWake);
    }

    const cleanup = () => {
      closedByUser = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleWake);
        document.removeEventListener('visibilitychange', handleWake);
      }
      peer.destroy();
    };

    const initialTimer = setTimeout(() => failInitial('Sala não encontrada ou anfitrião offline.'), 12000);

    const connectToHost = (isRetry: boolean) => {
      if (closedByUser || peer.destroyed) return;
      const conn = peer.connect(PREFIX + roomCode, { reliable: true });
      activeConn = conn;

      conn.on('open', () => {
        reconnectAttempt = 0;
        if (isRetry) h.onInfo?.('Reconectado à sala!');
        conn.send({ t: 'join', name, archetype, token });
      });

      conn.on('close', () => {
        if (closedByUser || !settled) return;
        h.onInfo?.('Conexão oscilou — reconectando automaticamente à sala…');
        scheduleReconnect();
      });

      conn.on('data', (raw) => {
        const m = raw as { t: string; [k: string]: unknown };
        if (m.t === 'ping') {
          if (conn.open) conn.send({ t: 'pong' });
          return;
        }
        if (m.t === 'joined') {
          if (!settled) {
            settled = true;
            clearTimeout(initialTimer);
            saveGuestSession({ code: roomCode, name, archetype: archetype ?? 'Guerreiro', token });
            resolve({
              code: roomCode,
              you: m.you as string,
              isHost: false,
              start: () => activeConn?.open && activeConn.send({ t: 'start' }),
              act: (action, attr, itemName, autoAttr) => {
                if (activeConn?.open) {
                  activeConn.send({ t: 'act', action, attr, itemName, autoAttr });
                } else {
                  h.onInfo?.('Reconectando ao anfitrião antes de enviar a ação…');
                  handleWake();
                }
              },
              editPlot: (edit) => {
                if (activeConn?.open) {
                  activeConn.send({ t: 'plot_edit', edit });
                }
              },
              close: cleanup,
            });
          } else {
            h.onInfo?.('Sessão restaurada com sucesso.');
          }
        } else if (m.t === 'state') {
          h.onState({
            phase: m.phase as Phase,
            hostId: m.hostId as string,
            maxPlayers: typeof m.maxPlayers === 'number' ? m.maxPlayers : 4,
            connectedIds: Array.isArray(m.connectedIds) ? (m.connectedIds as string[]) : [],
            state: m.state as GameState,
          });
        } else if (m.t === 'error') {
          if (!settled) failInitial(String(m.msg));
          else h.onError(String(m.msg));
        }
      });
    };

    peer.on('error', (e: { type?: string }) => {
      if (!settled) {
        failInitial(
          e.type === 'peer-unavailable'
            ? 'Sala não encontrada ou anfitrião ainda não reabriu a mesa.'
            : 'Erro de conexão P2P: ' + (e.type ?? ''),
        );
      } else if (!closedByUser) {
        scheduleReconnect();
      }
    });

    peer.on('disconnected', () => {
      if (!closedByUser && settled && !peer.destroyed) {
        scheduleReconnect();
      }
    });

    peer.on('open', () => connectToHost(false));
  });
}
