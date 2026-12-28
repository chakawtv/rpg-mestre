import type {
  Attribute,
  Condition,
  GameState,
  PlayerCharacter,
  RollResult,
  RuleProfile,
  StateChange,
} from '../../types';

/** PRNG determinístico (mulberry32). Estado = seed numérica avançada a cada chamada. */
export function nextRandom(seed: number): { value: number; seed: number } {
  const s = (seed + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, seed: s };
}

export function rollDice(count: number, sides: number, seed: number): { dice: number[]; seed: number } {
  const dice: number[] = [];
  let s = seed;
  for (let i = 0; i < count; i++) {
    const r = nextRandom(s);
    s = r.seed;
    dice.push(Math.floor(r.value * sides) + 1);
  }
  return { dice, seed: s };
}

export function resolveOutcome(
  profile: RuleProfile,
  dice: number[],
  total: number,
  difficulty: number,
): RollResult['outcome'] {
  const natural = dice.reduce((a, b) => a + b, 0);
  if (profile.id === 'd20_light') {
    if (dice[0] === 20) return 'critico';
    if (dice[0] === 1) return 'falha_critica';
  }
  if (profile.resolution === 'bands') {
    if (total >= 10) return 'sucesso';
    if (total >= 7) return 'sucesso_parcial';
    return 'falha';
  }
  if (profile.id === 'investigation') {
    if (natural === 12) return 'critico';
    if (natural === 2) return 'falha_critica';
  }
  return total >= difficulty ? 'sucesso' : 'falha';
}

/** Penalidade mecânica de condições ativas sobre um teste de atributo (mín. -3). */
export function conditionPenalty(player: PlayerCharacter, attribute: Attribute): number {
  let pen = 0;
  if (player.conditions.includes('atordoado')) pen -= 1;
  if (player.conditions.includes('ferido') && (attribute === 'forca' || attribute === 'agilidade')) {
    pen -= 1;
  }
  if (player.conditions.includes('assustado') && (attribute === 'mente' || attribute === 'presenca')) {
    pen -= 1;
  }
  if (player.conditions.includes('envenenado') && attribute === 'forca') {
    pen -= 1;
  }
  return Math.max(-3, pen);
}

export interface AttributeTestOptions {
  difficulty?: number;
  itemBonus?: number;
  conditionMod?: number;
  riskLabel?: string;
}

export function attributeTest(
  state: GameState,
  player: PlayerCharacter,
  attribute: Attribute,
  difficultyOrOpts?: number | AttributeTestOptions,
): { roll: RollResult; seed: number } {
  const p = state.rules;
  const opts: AttributeTestOptions =
    typeof difficultyOrOpts === 'number'
      ? { difficulty: difficultyOrOpts }
      : difficultyOrOpts ?? {};

  const { dice, seed } = rollDice(p.dice.count, p.dice.sides, state.seed);
  const attrMod = player.attributes[attribute];
  const conditionMod = opts.conditionMod ?? conditionPenalty(player, attribute);
  const itemBonus = opts.itemBonus ?? 0;
  const modifier = attrMod + itemBonus + conditionMod;
  const total = dice.reduce((a, b) => a + b, 0) + modifier;
  const dc = opts.difficulty ?? p.defaultDifficulty;

  return {
    roll: {
      dice,
      modifier,
      attrMod,
      itemBonus,
      conditionMod,
      riskLabel: opts.riskLabel,
      total,
      difficulty: dc,
      outcome: resolveOutcome(p, dice, total, dc),
    },
    seed,
  };
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function applyChange(players: PlayerCharacter[], change: StateChange): PlayerCharacter[] {
  return players.map((pl) => {
    if (pl.id !== change.playerId) return pl;
    switch (change.type) {
      case 'hp':
        return { ...pl, hp: clamp(pl.hp + change.delta, 0, pl.maxHp) };
      case 'condition_add':
        return pl.conditions.includes(change.condition)
          ? pl
          : { ...pl, conditions: [...pl.conditions, change.condition as Condition] };
      case 'condition_remove':
        return { ...pl, conditions: pl.conditions.filter((c) => c !== change.condition) };
      case 'item_add': {
        const ex = pl.inventory.find((i) => i.name.toLowerCase() === change.name.toLowerCase());
        const qty = Math.max(1, change.qty || 1);
        const inventory = ex
          ? pl.inventory.map((i) => (i === ex ? { ...i, qty: i.qty + qty } : i))
          : [...pl.inventory, { id: `${change.name}-${Date.now()}-${pl.inventory.length}`, name: change.name, qty }];
        return { ...pl, inventory };
      }
      case 'item_remove': {
        const dec = Math.max(1, change.qty || 1);
        const inventory = pl.inventory
          .map((i) =>
            i.name.toLowerCase() === change.name.toLowerCase() ? { ...i, qty: i.qty - dec } : i,
          )
          .filter((i) => i.qty > 0);
        return { ...pl, inventory };
      }
    }
  });
}

export function applyChanges(players: PlayerCharacter[], changes: StateChange[]): PlayerCharacter[] {
  return changes.reduce(applyChange, players);
}

/** Mantém um registro deduplicado e enxuto de fatos persistentes da mesa. */
export function appendWorldFact(
  existing: string[] | undefined,
  fact: string | null | undefined,
  maxFacts = 12,
): string[] {
  const base = Array.isArray(existing) ? [...existing] : [];
  const clean = typeof fact === 'string' ? fact.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
  if (!clean) return base.slice(-maxFacts);
  const exists = base.some((f) => f.toLowerCase() === clean.toLowerCase());
  if (exists) return base.slice(-maxFacts);
  return [...base, clean].slice(-maxFacts);
}

/** Avança a fila: J1 → … → JN → Mestre (-1) → J1 (turn++). Pula jogadores com HP 0. */
export function advanceTurn(state: GameState): Pick<GameState, 'activeIndex' | 'turn'> {
  const n = state.players.length;
  let idx = state.activeIndex;
  let turn = state.turn;
  for (let guard = 0; guard <= n + 1; guard++) {
    if (idx === -1) {
      idx = 0;
      turn += 1;
    } else if (idx >= n - 1) {
      idx = -1;
      return { activeIndex: -1, turn };
    } else {
      idx += 1;
    }
    if (idx === -1 || state.players[idx].hp > 0) return { activeIndex: idx, turn };
  }
  return { activeIndex: -1, turn };
}
