import type { Attribute, GameState, PlayerCharacter, RuleProfile } from '../../types';

const ARCHETYPES = ['Guerreiro', 'Mago', 'Ladino', 'Clérigo'];

export function makePlayer(index: number, rules: RuleProfile, name?: string): PlayerCharacter {
  const boost: Attribute[] = ['forca', 'mente', 'agilidade', 'presenca'];
  const attributes = { forca: 1, agilidade: 1, mente: 1, presenca: 1 };
  attributes[boost[index % 4]] += 2;
  return {
    id: `p${index + 1}`,
    name: name ?? `Jogador ${index + 1}`,
    archetype: ARCHETYPES[index % 4],
    attributes,
    hp: rules.startingHp,
    maxHp: rules.startingHp,
    conditions: [],
    inventory: [{ id: 'i0', name: 'Mochila', qty: 1 }],
  };
}

export function makePlayers(n: number, rules: RuleProfile): PlayerCharacter[] {
  return Array.from({ length: n }, (_, i) => makePlayer(i, rules));
}

export type { GameState };
