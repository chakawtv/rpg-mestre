import type { Attribute, GameState, LorePack, RuleProfileId } from '../../types';
import { PROFILES, detectProfile } from '../rules/profiles';
import { makePlayer } from '../rules/characters';
import { advanceTurn, applyChanges, attributeTest } from '../rules/RuleEngine';
import type { NarratorAdapter } from '../narrator/NarratorAdapter';
import { createInitialLog } from '../narrator/MockNarrator';
import type { SavedRoom } from '../storage/campaignCache';

export type Phase = 'lobby' | 'playing';

export interface Room {
  code: string;
  phase: Phase;
  hostId: string;
  maxPlayers: number;
  state: GameState;
}

export interface CreateRoomOptions {
  text?: string;
  archetype?: string;
  maxPlayers?: number;
  lore?: LorePack | null;
}

const ATTRS: Attribute[] = ['forca', 'agilidade', 'mente', 'presenca'];
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function genCode(exists: (c: string) => boolean): string {
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    if (!exists(c)) return c;
  }
}

export function createRoom(
  code: string,
  hostName: string,
  rules: RuleProfileId | 'auto',
  optsOrText: CreateRoomOptions | string = {},
): Room {
  const opts: CreateRoomOptions = typeof optsOrText === 'string' ? { text: optsOrText } : optsOrText;
  const lore = opts.lore ?? null;
  const id =
    rules === 'auto'
      ? lore?.suggestedRules ?? detectProfile(opts.text ?? '')
      : rules;
  const profile = PROFILES[id];
  const host = makePlayer(0, profile, hostName, opts.archetype);
  const maxPlayers = clamp(Math.round(opts.maxPlayers ?? 4), 1, 4);
  const initial = createInitialLog(lore, profile);

  return {
    code: code.trim().toUpperCase(),
    phase: 'lobby',
    hostId: host.id,
    maxPlayers,
    state: {
      rules: profile,
      players: [host],
      lore,
      activeIndex: 0,
      turn: 1,
      seed: Math.floor(Math.random() * 2 ** 31),
      log: initial.log,
      pendingChallenge: initial.pendingChallenge,
    },
  };
}

export function restoreRoom(saved: SavedRoom): Room {
  const clonedState = JSON.parse(JSON.stringify(saved.state)) as GameState;
  return {
    code: saved.code.trim().toUpperCase(),
    phase: saved.phase,
    hostId: saved.hostId,
    maxPlayers: clamp(Math.round(saved.maxPlayers || 4), 1, 4),
    state: clonedState,
  };
}

export function toSavedRoom(room: Room): SavedRoom {
  const host = room.state.players.find((p) => p.id === room.hostId) ?? room.state.players[0];
  return {
    code: room.code,
    phase: room.phase,
    hostId: room.hostId,
    hostName: host?.name ?? 'Anfitrião',
    maxPlayers: room.maxPlayers,
    updatedAt: Date.now(),
    state: room.state,
  };
}

/** Entra na sala (ou reconecta pelo mesmo nome, mesmo com partida em andamento). */
export function joinRoom(
  room: Room,
  name: string,
  archetype?: string,
): { playerId: string; reconnected?: boolean } | { error: string } {
  const cleanName = name.trim().slice(0, 24);
  if (!cleanName) return { error: 'Informe seu nome.' };

  const existing = room.state.players.find((p) => p.name.toLowerCase() === cleanName.toLowerCase());
  if (existing) return { playerId: existing.id, reconnected: true };
  if (room.phase !== 'lobby') return { error: 'A partida já começou. Use o mesmo nome para reconectar.' };
  if (room.state.players.length >= room.maxPlayers) {
    return { error: `Sala cheia (máx. ${room.maxPlayers} jogador(es)).` };
  }
  const p = makePlayer(room.state.players.length, room.state.rules, cleanName, archetype);
  room.state = { ...room.state, players: [...room.state.players, p] };
  return { playerId: p.id };
}

export function startGame(room: Room, requester: string): string | null {
  if (requester !== room.hostId) return 'Só o anfitrião pode iniciar.';
  room.phase = 'playing';
  room.state = { ...room.state, activeIndex: 0, turn: room.state.turn || 1 };
  return null;
}

/** Turno autoritativo: o anfitrião rola os dados, chama o narrador e aplica as mudanças. */
export async function act(
  room: Room,
  playerId: string,
  action: string,
  attr: Attribute,
  narrator: NarratorAdapter,
): Promise<string | null> {
  const s = room.state;
  if (room.phase !== 'playing') return 'A partida não começou.';
  const actor = s.players[s.activeIndex];
  if (!actor || actor.id !== playerId) return 'Não é a sua vez.';
  if (!ATTRS.includes(attr)) return 'Atributo inválido.';

  const text = String(action).trim().slice(0, 240) || 'Agir com cautela';
  const difficulty =
    s.pendingChallenge && s.pendingChallenge.attribute === attr
      ? s.pendingChallenge.difficulty
      : s.rules.defaultDifficulty;

  const { roll, seed } = attributeTest(s, actor, attr, difficulty);
  const res = await narrator.narrate({
    scene: { lore: s.lore, players: s.players, turn: s.turn, rules: s.rules.id },
    actor,
    action: text,
    roll,
  });

  let next: GameState = {
    ...s,
    seed,
    players: applyChanges(s.players, res.stateChanges),
    pendingChallenge: res.requestedTest,
    log: [
      ...s.log,
      {
        turn: s.turn,
        actor: actor.name,
        action: text,
        attribute: attr,
        text: res.narration,
        roll,
        changes: res.stateChanges,
        kind: 'action',
      },
    ],
  };

  next = { ...next, ...advanceTurn(next) };
  if (next.activeIndex === -1) {
    const place = s.lore?.locations[s.turn % Math.max(1, s.lore.locations.length)];
    next = {
      ...next,
      log: [
        ...next.log,
        {
          turn: next.turn,
          actor: 'Mestre',
          kind: 'master',
          text: place
            ? `Os ponteiros avançam sobre ${place}. Todos recuperam o fôlego e uma nova rodada se inicia.`
            : 'O Mestre observa as consequências da rodada e prepara o próximo desafio.',
        },
      ],
    };
    next = { ...next, ...advanceTurn(next) };
  }
  room.state = next;
  return null;
}
