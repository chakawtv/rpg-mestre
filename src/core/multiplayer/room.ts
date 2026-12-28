import type { Attribute, GameState, RuleProfileId } from '../../types';
import { PROFILES, detectProfile } from '../rules/profiles';
import { makePlayer } from '../rules/characters';
import { advanceTurn, applyChanges, attributeTest } from '../rules/RuleEngine';
import type { NarratorAdapter } from '../narrator/NarratorAdapter';

export type Phase = 'lobby' | 'playing';

export interface Room {
  code: string;
  phase: Phase;
  hostId: string;
  state: GameState;
}

const ATTRS: Attribute[] = ['forca', 'agilidade', 'mente', 'presenca'];
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function genCode(exists: (c: string) => boolean): string {
  for (;;) {
    let c = '';
    for (let i = 0; i < 5; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    if (!exists(c)) return c;
  }
}

export function createRoom(code: string, hostName: string, rules: RuleProfileId | 'auto', text = ''): Room {
  const id = rules === 'auto' ? detectProfile(text) : rules;
  const profile = PROFILES[id];
  const host = makePlayer(0, profile, hostName);
  return {
    code,
    phase: 'lobby',
    hostId: host.id,
    state: {
      rules: profile,
      players: [host],
      lore: null,
      activeIndex: 0,
      turn: 1,
      seed: Math.floor(Math.random() * 2 ** 31),
      log: [],
    },
  };
}

/** Entra na sala (ou reconecta pelo mesmo nome). Retorna o id do jogador ou erro. */
export function joinRoom(room: Room, name: string): { playerId: string } | { error: string } {
  const existing = room.state.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (existing) return { playerId: existing.id };
  if (room.phase !== 'lobby') return { error: 'A partida já começou.' };
  if (room.state.players.length >= 4) return { error: 'Sala cheia (máx. 4).' };
  const p = makePlayer(room.state.players.length, room.state.rules, name);
  room.state = { ...room.state, players: [...room.state.players, p] };
  return { playerId: p.id };
}

export function startGame(room: Room, requester: string): string | null {
  if (requester !== room.hostId) return 'Só o anfitrião pode iniciar.';
  room.phase = 'playing';
  room.state = { ...room.state, activeIndex: 0, turn: 1 };
  return null;
}

/** Turno autoritativo: o servidor rola os dados, chama o narrador e aplica as mudanças. */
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
  const text = String(action).slice(0, 200) || 'Agir';
  const { roll, seed } = attributeTest(s, actor, attr);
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
    log: [...s.log, { turn: s.turn, actor: actor.name, text: `${text} (${attr}) → ${res.narration}`, roll }],
  };
  next = { ...next, ...advanceTurn(next) };
  if (next.activeIndex === -1) {
    next = {
      ...next,
      log: [...next.log, { turn: next.turn, actor: 'Mestre', text: 'O Mestre avança a cena.' }],
    };
    next = { ...next, ...advanceTurn(next) };
  }
  room.state = next;
  return null;
}
