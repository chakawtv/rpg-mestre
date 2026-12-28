import Peer, { type DataConnection } from 'peerjs';
import { MockNarrator } from '../narrator/MockNarrator';
import type { Attribute, RuleProfileId } from '../../types';
import { act, createRoom, genCode, joinRoom, startGame, type Phase, type Room } from './room';
import type { GameState } from '../../types';

export interface Snapshot {
  phase: Phase;
  hostId: string;
  state: GameState;
}

/** Interface comum: a UI não sabe se é anfitrião ou convidado. */
export interface Session {
  code: string;
  you: string;
  start(): void;
  act(action: string, attr: Attribute): void;
  close(): void;
}

interface Handlers {
  onState(s: Snapshot): void;
  onError(msg: string): void;
}

const PREFIX = 'rpgmestre-';
const narrator = new MockNarrator();

/**
 * Anfitrião: seu navegador é a "autoridade" (dados, narrador, turnos).
 * Convidados conectam por WebRTC (PeerJS) usando o código da sala.
 */
export function hostSession(name: string, rules: RuleProfileId | 'auto', h: Handlers): Promise<Session> {
  return new Promise((resolve, reject) => {
    const tryOpen = (attempt: number) => {
      const code = genCode(() => false);
      const peer = new Peer(PREFIX + code);
      const room: Room = createRoom(code, name, rules);
      const conns = new Map<DataConnection, string>(); // conn → playerId

      const snapshot = (): Snapshot => ({ phase: room.phase, hostId: room.hostId, state: room.state });
      const broadcast = () => {
        h.onState(snapshot());
        for (const c of conns.keys()) if (c.open) c.send({ t: 'state', ...snapshot() });
      };

      peer.on('error', (e: { type?: string }) => {
        if (e.type === 'unavailable-id' && attempt < 5) return tryOpen(attempt + 1);
        h.onError('Erro de conexão P2P: ' + (e.type ?? 'desconhecido'));
        reject(e);
      });

      peer.on('connection', (conn) => {
        conn.on('data', async (raw) => {
          const m = raw as { t: string; name?: string; action?: string; attr?: Attribute };
          if (m.t === 'join') {
            const r = joinRoom(room, String(m.name ?? '').trim().slice(0, 20) || 'Convidado');
            if ('error' in r) return conn.send({ t: 'error', msg: r.error });
            conns.set(conn, r.playerId);
            conn.send({ t: 'joined', code, you: r.playerId });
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
        conn.on('close', () => conns.delete(conn));
      });

      peer.on('open', () => {
        h.onState(snapshot());
        resolve({
          code,
          you: room.hostId,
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
          close: () => peer.destroy(),
        });
      });
    };
    tryOpen(0);
  });
}

/** Convidado: conecta ao anfitrião pelo código e só envia intenções; o estado vem do anfitrião. */
export function joinSession(code: string, name: string, h: Handlers): Promise<Session> {
  return new Promise((resolve, reject) => {
    const peer = new Peer();
    const roomCode = code.trim().toUpperCase();
    let settled = false;
    const fail = (msg: string) => {
      h.onError(msg);
      if (!settled) { settled = true; peer.destroy(); reject(new Error(msg)); }
    };
    const timer = setTimeout(() => fail('Sala não encontrada ou anfitrião offline.'), 12000);

    peer.on('error', (e: { type?: string }) =>
      fail(e.type === 'peer-unavailable' ? 'Sala não encontrada.' : 'Erro de conexão P2P: ' + (e.type ?? '')));
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + roomCode, { reliable: true });
      conn.on('open', () => conn.send({ t: 'join', name }));
      conn.on('close', () => h.onError('Conexão com o anfitrião encerrada.'));
      conn.on('data', (raw) => {
        const m = raw as { t: string; [k: string]: unknown };
        if (m.t === 'joined' && !settled) {
          settled = true;
          clearTimeout(timer);
          resolve({
            code: roomCode,
            you: m.you as string,
            start: () => conn.send({ t: 'start' }),
            act: (action, attr) => conn.send({ t: 'act', action, attr }),
            close: () => peer.destroy(),
          });
        } else if (m.t === 'state') {
          h.onState({ phase: m.phase as Phase, hostId: m.hostId as string, state: m.state as GameState });
        } else if (m.t === 'error') {
          if (!settled) fail(String(m.msg)); else h.onError(String(m.msg));
        }
      });
    });
  });
}
