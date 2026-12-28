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

export function attributeTest(
  state: GameState,
  player: PlayerCharacter,
  attribute: Attribute,
  difficulty?: number,
): { roll: RollResult; seed: number } {
  const p = state.rules;
  const { dice, seed } = rollDice(p.dice.count, p.dice.sides, state.seed);
  const modifier = player.attributes[attribute];
  const total = dice.reduce((a, b) => a + b, 0) + modifier;
  const dc = difficulty ?? p.defaultDifficulty;
  return { roll: { dice, modifier, total, difficulty: dc, outcome: resolveOutcome(p, dice, total, dc) }, seed };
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
        const ex = pl.inventory.find((i) => i.name === change.name);
        const inventory = ex
          ? pl.inventory.map((i) => (i === ex ? { ...i, qty: i.qty + change.qty } : i))
          : [...pl.inventory, { id: `${change.name}-${pl.inventory.length}`, name: change.name, qty: change.qty }];
        return { ...pl, inventory };
      }
    }
  });
}

export function applyChanges(players: PlayerCharacter[], changes: StateChange[]): PlayerCharacter[] {
  return changes.reduce(applyChange, players);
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
