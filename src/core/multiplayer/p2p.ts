import Peer, { type DataConnection } from 'peerjs';
import { MockNarrator } from '../narrator/MockNarrator';
import type { Attribute, GameState, LorePack, RuleProfileId } from '../../types';
import {
  replaceHostedRoomCode,
  saveGuestSession,
  saveHostedRoom,
  type SavedRoom,
} from '../storage/campaignCache';
import {
  act,
  createRoom,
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
  act(action: string, attr: Attribute): void;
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
const narrator = new MockNarrator();

function mountHostPeer(
  initialRoom: Room,
  preferredCode: string | null,
  h: Handlers,
  opts: { allowRotateOnUnavailable: boolean; originalSavedCode?: string },
): Promise<Session> {
  return new Promise((resolve, reject) => {
    const room = initialRoom;
    const conns = new Map<DataConnection, string>();
    let activePeer: Peer | null = null;
    let settled = false;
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

    const openWithCode = (code: string, attempt: number) => {
      const peer = new Peer(PREFIX + code);
      activePeer = peer;
      room.code = code;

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
            action?: string;
            attr?: Attribute;
          };
          if (m.t === 'join') {
            const r = joinRoom(room, String(m.name ?? '').trim().slice(0, 24) || 'Convidado', m.archetype);
            if ('error' in r) {
              conn.send({ t: 'error', msg: r.error });
              return;
            }
            conns.set(conn, r.playerId);
            conn.send({ t: 'joined', code: room.code, you: r.playerId });
            if (r.reconnected) {
              h.onInfo?.(`${String(m.name ?? 'Jogador').trim()} reconectou à ficha salva.`);
            }
            broadcast();
            return;
          }
          const pid = conns.get(conn);
          if (!pid) return;
          if (m.t === 'act') {
            const e = await act(room, pid, String(m.action ?? ''), m.attr as Attribute, narrator);
            if (e) conn.send({ t: 'error', msg: e });
            else broadcast();
          } else if (m.t === 'start') {
            const e = startGame(room, pid);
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
          async act(action, attr) {
            const e = await act(room, room.hostId, action, attr, narrator);
            if (e) h.onError(e);
            else broadcast();
          },
          close: () => {
            persist();
            activePeer?.destroy();
          },
        });
      });
    };

    const startCode = preferredCode ?? genCode(() => false);
    openWithCode(startCode, 0);
  });
}

/**
 * Anfitrião: seu navegador é a "autoridade" (dados, narrador, turnos) e salva a sala em cache.
 */
export function hostSession(options: HostOptions, h: Handlers): Promise<Session> {
  const code = genCode(() => false);
  const room = createRoom(code, options.name, options.rules, {
    archetype: options.archetype,
    maxPlayers: options.maxPlayers,
    lore: options.lore ?? null,
  });
  return mountHostPeer(room, code, h, { allowRotateOnUnavailable: true });
}

/**
 * Reabre uma sala salva no cache do anfitrião, preservando fichas, história, turno e log.
 */
export function resumeHostedSession(
  saved: SavedRoom,
  h: Handlers,
  opts: { forceNewCode?: boolean } = {},
): Promise<Session> {
  const room = restoreRoom(saved);
  const targetCode = opts.forceNewCode ? null : room.code;
  return mountHostPeer(room, targetCode, h, {
    allowRotateOnUnavailable: true,
    originalSavedCode: saved.code,
  });
}

/** Convidado: conecta ao anfitrião pelo código e só envia intenções; o estado vem do anfitrião. */
export function joinSession(
  code: string,
  name: string,
  h: Handlers,
  archetype?: string,
): Promise<Session> {
  return new Promise((resolve, reject) => {
    const peer = new Peer();
    const roomCode = code.trim().toUpperCase();
    let settled = false;

    const fail = (msg: string) => {
      h.onError(msg);
      if (!settled) {
        settled = true;
        peer.destroy();
        reject(new Error(msg));
      }
    };
    const timer = setTimeout(() => fail('Sala não encontrada ou anfitrião offline.'), 12000);

    peer.on('error', (e: { type?: string }) =>
      fail(
        e.type === 'peer-unavailable'
          ? 'Sala não encontrada ou anfitrião ainda não reabriu a mesa.'
          : 'Erro de conexão P2P: ' + (e.type ?? ''),
      ),
    );
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + roomCode, { reliable: true });
      conn.on('open', () => conn.send({ t: 'join', name, archetype }));
      conn.on('close', () => h.onError('Conexão com o anfitrião encerrada. Assim que ele reabrir a sala, entre novamente com seu nome.'));
      conn.on('data', (raw) => {
        const m = raw as { t: string; [k: string]: unknown };
        if (m.t === 'joined' && !settled) {
          settled = true;
          clearTimeout(timer);
          saveGuestSession({ code: roomCode, name, archetype: archetype ?? 'Guerreiro' });
          resolve({
            code: roomCode,
            you: m.you as string,
            isHost: false,
            start: () => conn.send({ t: 'start' }),
            act: (action, attr) => conn.send({ t: 'act', action, attr }),
            close: () => peer.destroy(),
          });
        } else if (m.t === 'state') {
          h.onState({
            phase: m.phase as Phase,
            hostId: m.hostId as string,
            maxPlayers: typeof m.maxPlayers === 'number' ? m.maxPlayers : 4,
            connectedIds: Array.isArray(m.connectedIds) ? (m.connectedIds as string[]) : [],
            state: m.state as GameState,
          });
        } else if (m.t === 'error') {
          if (!settled) fail(String(m.msg));
          else h.onError(String(m.msg));
        }
      });
    });
  });
}
