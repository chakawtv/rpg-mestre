import type { Attribute, GameState, InventoryItem, PlayerCharacter, RuleProfile } from '../../types';

export interface ArchetypePreset {
  name: string;
  label: string;
  summary: string;
  attributes: Record<Attribute, number>;
  items: string[];
}

export const ARCHETYPE_PRESETS: ArchetypePreset[] = [
  {
    name: 'Guerreiro',
    label: 'Guerreiro',
    summary: 'Linha de frente, resistência física e combate direto.',
    attributes: { forca: 3, agilidade: 2, mente: 1, presenca: 1 },
    items: ['Espada Longa', 'Tocha'],
  },
  {
    name: 'Mago',
    label: 'Mago',
    summary: 'Conhecimento arcano, enigmas e leitura de sinais.',
    attributes: { forca: 1, agilidade: 1, mente: 3, presenca: 2 },
    items: ['Grimório', 'Frasco Arcano'],
  },
  {
    name: 'Ladino',
    label: 'Ladino',
    summary: 'Furtividade, reflexos rápidos e desarme de armadilhas.',
    attributes: { forca: 1, agilidade: 3, mente: 2, presenca: 1 },
    items: ['Gazuas', 'Adaga'],
  },
  {
    name: 'Clérigo',
    label: 'Clérigo',
    summary: 'Cura, firmeza de espírito e liderança serena.',
    attributes: { forca: 2, agilidade: 1, mente: 1, presenca: 3 },
    items: ['Símbolo Sagrado', 'Bandagens'],
  },
  {
    name: 'Detetive',
    label: 'Detetive',
    summary: 'Dedução afiada, atenção aos detalhes e investigação.',
    attributes: { forca: 1, agilidade: 2, mente: 3, presenca: 1 },
    items: ['Lupa', 'Caderno de Pistas'],
  },
  {
    name: 'Diplomata',
    label: 'Diplomata',
    summary: 'Persuasão, etiqueta social e leitura de intenções.',
    attributes: { forca: 1, agilidade: 1, mente: 2, presenca: 3 },
    items: ['Selo de Cartas', 'Lanterna'],
  },
];

export interface PlayerDraft {
  name: string;
  archetype: string;
}

export const DEFAULT_DRAFTS: PlayerDraft[] = [
  { name: 'Jogador 1', archetype: 'Guerreiro' },
  { name: 'Jogador 2', archetype: 'Mago' },
  { name: 'Jogador 3', archetype: 'Ladino' },
  { name: 'Jogador 4', archetype: 'Clérigo' },
];

export const RANDOM_NAMES = [
  'Helena', 'Caio', 'Beatriz', 'Rafael', 'Tomás', 'Lívia', 'Dante', 'Clara',
  'Bruno', 'Sofia', 'Mateus', 'Iris', 'Lucas', 'Nina', 'Otávio', 'Marta',
];

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function getArchetypePreset(archetype?: string): ArchetypePreset {
  if (!archetype) return ARCHETYPE_PRESETS[0];
  return (
    ARCHETYPE_PRESETS.find((a) => a.name.toLowerCase() === archetype.toLowerCase()) ??
    ARCHETYPE_PRESETS[0]
  );
}

function buildAttributes(preset: ArchetypePreset, rules: RuleProfile): Record<Attribute, number> {
  const [lo, hi] = rules.attributeRange;
  return {
    forca: clamp(preset.attributes.forca, lo, hi),
    agilidade: clamp(preset.attributes.agilidade, lo, hi),
    mente: clamp(preset.attributes.mente, lo, hi),
    presenca: clamp(preset.attributes.presenca, lo, hi),
  };
}

function buildInventory(preset: ArchetypePreset): InventoryItem[] {
  return [
    { id: 'i0', name: 'Mochila', qty: 1 },
    ...preset.items.map((name, idx) => ({ id: `i${idx + 1}`, name, qty: 1 })),
  ];
}

export function makePlayerFromDraft(
  index: number,
  rules: RuleProfile,
  draft: PlayerDraft,
): PlayerCharacter {
  const preset = getArchetypePreset(draft.archetype);
  const cleanName = draft.name.trim() || `Jogador ${index + 1}`;
  return {
    id: `p${index + 1}`,
    name: cleanName,
    archetype: preset.name,
    attributes: buildAttributes(preset, rules),
    hp: rules.startingHp,
    maxHp: rules.startingHp,
    conditions: [],
    inventory: buildInventory(preset),
  };
}

export function makePlayersFromDrafts(
  drafts: PlayerDraft[],
  count: number,
  rules: RuleProfile,
): PlayerCharacter[] {
  const clampedCount = clamp(Math.round(count), 1, 4);
  return Array.from({ length: clampedCount }, (_, i) => {
    const draft = drafts[i] ?? DEFAULT_DRAFTS[i];
    return makePlayerFromDraft(i, rules, draft);
  });
}

export function makePlayer(
  index: number,
  rules: RuleProfile,
  name?: string,
  archetype?: string,
): PlayerCharacter {
  const fallback = DEFAULT_DRAFTS[index % DEFAULT_DRAFTS.length];
  return makePlayerFromDraft(index, rules, {
    name: name ?? `Jogador ${index + 1}`,
    archetype: archetype ?? fallback.archetype,
  });
}

export function makePlayers(n: number, rules: RuleProfile): PlayerCharacter[] {
  return Array.from({ length: clamp(Math.round(n), 1, 4) }, (_, i) => makePlayer(i, rules));
}

export function rollRandomDrafts(count: number): PlayerDraft[] {
  const pool = [...RANDOM_NAMES].sort(() => Math.random() - 0.5);
  const archetypes = [...ARCHETYPE_PRESETS].sort(() => Math.random() - 0.5);
  return Array.from({ length: 4 }, (_, i) => ({
    name: pool[i % pool.length],
    archetype: archetypes[i % archetypes.length].name,
  })).map((d, i) => (i < count ? d : { ...d }));
}

export type { GameState };
