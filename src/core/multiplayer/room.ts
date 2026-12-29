import type { Attribute, GameState, LorePack, PlotEdit, RuleProfileId, StateChange } from '../../types';
import { PROFILES, detectProfile } from '../rules/profiles';
import { makePlayer } from '../rules/characters';
import { advanceTurn, appendWorldFact, applyChanges, attributeTest } from '../rules/RuleEngine';
import { evaluateAction } from '../rules/actionJudge';
import { retrieveRelevantChunks } from '../lore/storyRag';
import {
  advancePlotOnTurn,
  applyPlotEdit,
  createInitialPlot,
  ensurePlotState,
  getBlindMaxChapter,
  summarizePlotForNarrator,
} from '../plot/plotEngine';
import type { NarratorAdapter } from '../narrator/NarratorAdapter';
import { createInitialLog } from '../narrator/MockNarrator';
import type { SavedRoom } from '../storage/campaignCache';

export type Phase = 'lobby' | 'playing';

export interface Room {
  code: string;
  phase: Phase;
  hostId: string;
  maxPlayers: number;
  playerTokens: Record<string, string>;
  state: GameState;
}

export interface CreateRoomOptions {
  text?: string;
  archetype?: string;
  maxPlayers?: number;
  lore?: LorePack | null;
  hostToken?: string;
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

  const seed = Math.floor(Math.random() * 2 ** 31);

  return {
    code: code.trim().toUpperCase(),
    phase: 'lobby',
    hostId: host.id,
    maxPlayers,
    playerTokens: opts.hostToken ? { [host.id]: opts.hostToken } : {},
    state: {
      rules: profile,
      players: [host],
      lore,
      activeIndex: 0,
      turn: 1,
      seed,
      log: initial.log,
      pendingChallenge: initial.pendingChallenge,
      worldFacts: [],
      plot: createInitialPlot(lore, [host], profile.id, seed),
    },
  };
}

export function restoreRoom(saved: SavedRoom): Room {
  const clonedState = JSON.parse(JSON.stringify(saved.state)) as GameState;
  const restoredState = ensurePlotState({
    ...clonedState,
    worldFacts: Array.isArray(clonedState.worldFacts) ? clonedState.worldFacts : [],
  });
  return {
    code: saved.code.trim().toUpperCase(),
    phase: saved.phase,
    hostId: saved.hostId,
    maxPlayers: clamp(Math.round(saved.maxPlayers || 4), 1, 4),
    playerTokens: saved.playerTokens ? { ...saved.playerTokens } : {},
    state: restoredState,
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
    playerTokens: { ...room.playerTokens },
    state: room.state,
  };
}

/**
 * Entra na sala ou reconecta via token persistente / nome.
 * Impede roubo de ficha caso outro aparelho tente usar o mesmo nome enquanto o dono está online.
 */
export function joinRoom(
  room: Room,
  name: string,
  archetype?: string,
  token?: string,
  activeConnectedIds: string[] = [],
): { playerId: string; reconnected?: boolean } | { error: string } {
  const cleanName = name.trim().slice(0, 24);

  // 1) Reconexão segura prioritária por token
  if (token) {
    const boundEntry = Object.entries(room.playerTokens).find(([, tok]) => tok === token);
    if (boundEntry) {
      const target = room.state.players.find((p) => p.id === boundEntry[0]);
      if (target) {
        return { playerId: target.id, reconnected: true };
      }
    }
  }

  if (!cleanName) return { error: 'Informe seu nome.' };

  // 2) Reconexão por nome (ex.: outro navegador após reabrir sala), protegendo jogador já online
  const existing = room.state.players.find((p) => p.name.toLowerCase() === cleanName.toLowerCase());
  if (existing) {
    const boundToken = room.playerTokens[existing.id];
    const isCurrentlyOnline = activeConnectedIds.includes(existing.id);
    if (boundToken && token && boundToken !== token && isCurrentlyOnline) {
      return { error: 'Já existe um jogador online com esse nome nesta sala.' };
    }
    if (boundToken && !token && isCurrentlyOnline) {
      return { error: 'Já existe um jogador online com esse nome nesta sala.' };
    }
    if (token) room.playerTokens[existing.id] = token;
    return { playerId: existing.id, reconnected: true };
  }

  if (room.phase !== 'lobby') {
    return { error: 'A partida já começou. Use o mesmo nome para reconectar.' };
  }
  if (room.state.players.length >= room.maxPlayers) {
    return { error: `Sala cheia (máx. ${room.maxPlayers} jogador(es)).` };
  }
  const p = makePlayer(room.state.players.length, room.state.rules, cleanName, archetype);
  if (token) room.playerTokens[p.id] = token;
  room.state = ensurePlotState({ ...room.state, players: [...room.state.players, p] });
  return { playerId: p.id };
}

export function startGame(room: Room, requester: string): string | null {
  if (requester !== room.hostId) return 'Só o anfitrião pode iniciar.';
  room.phase = 'playing';
  room.state = ensurePlotState({ ...room.state, activeIndex: 0, turn: room.state.turn || 1 });
  return null;
}

export interface ExecuteTurnOptions {
  itemName?: string;
  autoAttr?: boolean;
  advanceMasterAutomatically?: boolean;
}

/**
 * Núcleo unificado de execução de turno (usado tanto no modo Local quanto no P2P autoritativo):
 * avalia dificuldade dinâmica, aplica bônus de item/condição, busca trechos BM25, narra,
 * avança o motor de trama offline (atos, relógios, pistas, ameaças, reputação) e registra fatos.
 */
export async function executePlayerTurn(
  rawState: GameState,
  actorId: string,
  action: string,
  attr: Attribute,
  narrator: NarratorAdapter,
  opts: ExecuteTurnOptions = {},
): Promise<{ nextState: GameState } | { error: string }> {
  const s = ensurePlotState(rawState);
  const actor = s.players[s.activeIndex];
  if (!actor || actor.id !== actorId) return { error: 'Não é a sua vez.' };
  if (!opts.autoAttr && !ATTRS.includes(attr)) return { error: 'Atributo inválido.' };

  const text = String(action).trim().slice(0, 240) || 'Agir com cautela';
  const chosenAttr: Attribute | 'auto' = opts.autoAttr ? 'auto' : attr;
  const evalResult = evaluateAction({
    action: text,
    state: s,
    actor,
    chosenAttr,
    itemName: opts.itemName,
  });

  // Consome item de cura antes da rolagem e recupera HP / ferimento
  const preChanges: StateChange[] = [];
  if (evalResult.isConsumableHeal && opts.itemName) {
    preChanges.push(
      { type: 'item_remove', playerId: actor.id, name: opts.itemName, qty: 1 },
      { type: 'hp', playerId: actor.id, delta: 4 },
      { type: 'condition_remove', playerId: actor.id, condition: 'ferido' },
    );
  }

  const preparedPlayers = preChanges.length > 0 ? applyChanges(s.players, preChanges) : s.players;
  const preparedActor = preparedPlayers[s.activeIndex] ?? actor;

  const { roll, seed } = attributeTest(s, preparedActor, evalResult.effectiveAttr, {
    difficulty: evalResult.difficulty,
    itemBonus: evalResult.itemBonus,
    conditionMod: evalResult.conditionMod,
    riskLabel: evalResult.riskLabel,
  });

  const maxChap = getBlindMaxChapter(s.lore, s.plot?.actIndex ?? 0);
  const ragPassages = retrieveRelevantChunks(
    s.lore,
    `${text} ${opts.itemName ?? ''}`,
    3,
    maxChap,
  ).map((c) => `[${c.chapterTitle}] ${c.text}`);

  const plotSummary = summarizePlotForNarrator(s.plot, s.lore);

  const res = await narrator.narrate({
    scene: {
      lore: s.lore,
      players: preparedPlayers,
      turn: s.turn,
      rules: s.rules.id,
      worldFacts: s.worldFacts,
      plotSummary,
      location: s.plot?.location,
    },
    actor: preparedActor,
    action: text,
    itemUsed: opts.itemName,
    retrievedPassages: ragPassages,
    coherenceNote: evalResult.coherenceWarning ?? undefined,
    roll,
  });

  const playersAfterNarrator = applyChanges(preparedPlayers, res.stateChanges);
  const plotStep = advancePlotOnTurn({
    plot: s.plot!,
    lore: s.lore,
    players: playersAfterNarrator,
    actor: preparedActor,
    action: text,
    attr: evalResult.effectiveAttr,
    roll,
    turn: s.turn,
    seed,
  });

  const allChanges = [...preChanges, ...res.stateChanges, ...plotStep.bonusChanges];
  const updatedPlayers =
    plotStep.bonusChanges.length > 0
      ? applyChanges(playersAfterNarrator, plotStep.bonusChanges)
      : playersAfterNarrator;

  let nextPlot = plotStep.plot;
  if (!nextPlot.ended && updatedPlayers.length > 0 && updatedPlayers.every((p) => p.hp <= 0)) {
    nextPlot = {
      ...nextPlot,
      ended: 'derrota',
      journal: [...nextPlot.journal, 'Crônica encerrada: grupo derrotado.'].slice(-24),
    };
    plotStep.events.push('Todos os heróis caíram. A crônica chega a um final sombrio.');
  }

  let updatedFacts = appendWorldFact(s.worldFacts, res.newFact);
  for (const ev of plotStep.events) {
    if (
      ev.startsWith('Pista') ||
      ev.startsWith('Ameaça superada') ||
      ev.startsWith('A história avança') ||
      ev.startsWith('Clímax')
    ) {
      updatedFacts = appendWorldFact(updatedFacts, ev);
    }
  }

  const plotEntries = plotStep.events.map((ev) => ({
    turn: s.turn,
    actor: 'Trama',
    kind: 'plot' as const,
    text: ev,
  }));

  let next: GameState = {
    ...s,
    seed,
    players: updatedPlayers,
    pendingChallenge: res.requestedTest,
    worldFacts: updatedFacts,
    plot: nextPlot,
    log: [
      ...s.log,
      {
        turn: s.turn,
        actor: actor.name,
        action: text,
        attribute: evalResult.effectiveAttr,
        itemUsed: opts.itemName,
        coherenceNote: evalResult.coherenceWarning ?? undefined,
        text: res.narration,
        roll,
        changes: allChanges,
        kind: 'action',
      },
      ...plotEntries,
    ],
  };

  next = { ...next, ...advanceTurn(next) };
  if (opts.advanceMasterAutomatically && next.activeIndex === -1) {
    const place = next.plot?.location ?? s.lore?.locations[s.turn % Math.max(1, s.lore.locations.length)];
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

  return { nextState: next };
}

/** Edição ao vivo da trama pelo anfitrião (Modo Mestre de verdade). */
export function editRoomPlot(room: Room, requester: string, edit: PlotEdit): string | null {
  if (requester !== room.hostId) return 'Apenas o anfitrião pode editar a trama ao vivo.';
  if (!edit || typeof edit !== 'object' || typeof edit.t !== 'string') {
    return 'Comando de trama inválido.';
  }
  room.state = applyPlotEdit(room.state, edit);
  return null;
}

/** Turno autoritativo da sala P2P. */
export async function act(
  room: Room,
  playerId: string,
  action: string,
  attr: Attribute,
  narrator: NarratorAdapter,
  opts: { itemName?: string; autoAttr?: boolean } = {},
): Promise<string | null> {
  if (room.phase !== 'playing') return 'A partida não começou.';
  const result = await executePlayerTurn(room.state, playerId, action, attr, narrator, {
    ...opts,
    advanceMasterAutomatically: true,
  });
  if ('error' in result) return result.error;
  room.state = result.nextState;
  return null;
}
