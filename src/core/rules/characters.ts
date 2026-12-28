import type { Attribute, GameState, InventoryItem, LorePack, PlayerCharacter, RuleProfile } from '../../types';

export type ArchetypeCategory = 'fantasia' | 'misterio' | 'drama' | 'ficcao';

export interface ArchetypePreset {
  name: string;
  label: string;
  category: ArchetypeCategory;
  summary: string;
  attributes: Record<Attribute, number>;
  items: string[];
}

export const ALL_ARCHETYPE_PRESETS: ArchetypePreset[] = [
  // Fantasia & Aventura
  {
    name: 'Guerreiro',
    label: 'Guerreiro',
    category: 'fantasia',
    summary: 'Linha de frente, resistência física e combate direto.',
    attributes: { forca: 3, agilidade: 2, mente: 1, presenca: 1 },
    items: ['Espada Longa', 'Tocha'],
  },
  {
    name: 'Mago',
    label: 'Mago',
    category: 'fantasia',
    summary: 'Conhecimento arcano, enigmas e leitura de sinais.',
    attributes: { forca: 1, agilidade: 1, mente: 3, presenca: 2 },
    items: ['Grimório', 'Frasco Arcano'],
  },
  {
    name: 'Ladino',
    label: 'Ladino',
    category: 'fantasia',
    summary: 'Furtividade, reflexos rápidos e desarme de armadilhas.',
    attributes: { forca: 1, agilidade: 3, mente: 2, presenca: 1 },
    items: ['Gazuas', 'Adaga'],
  },
  {
    name: 'Clérigo',
    label: 'Clérigo',
    category: 'fantasia',
    summary: 'Cura, firmeza de espírito e liderança serena.',
    attributes: { forca: 2, agilidade: 1, mente: 1, presenca: 3 },
    items: ['Símbolo Sagrado', 'Bandagens'],
  },
  {
    name: 'Patrulheiro',
    label: 'Patrulheiro',
    category: 'fantasia',
    summary: 'Rastreamento em ermos, arco e sobrevivência.',
    attributes: { forca: 2, agilidade: 3, mente: 1, presenca: 1 },
    items: ['Arco Curto', 'Mapa Rasgado'],
  },
  {
    name: 'Diplomata',
    label: 'Diplomata',
    category: 'fantasia',
    summary: 'Persuasão, etiqueta social e leitura de intenções.',
    attributes: { forca: 1, agilidade: 1, mente: 2, presenca: 3 },
    items: ['Selo de Cartas', 'Lanterna'],
  },

  // Mistério & Suspense
  {
    name: 'Detetive',
    label: 'Detetive',
    category: 'misterio',
    summary: 'Dedução afiada, atenção aos detalhes e interrogatório.',
    attributes: { forca: 1, agilidade: 2, mente: 3, presenca: 1 },
    items: ['Lupa', 'Caderno de Pistas'],
  },
  {
    name: 'Jornalista',
    label: 'Jornalista',
    category: 'misterio',
    summary: 'Contatos na cidade, faro para furos e entrevistas.',
    attributes: { forca: 1, agilidade: 1, mente: 2, presenca: 3 },
    items: ['Credencial', 'Gravador'],
  },
  {
    name: 'Médico Legista',
    label: 'Médico Legista',
    category: 'misterio',
    summary: 'Análise clínica de vestígios e primeiros socorros.',
    attributes: { forca: 1, agilidade: 1, mente: 3, presenca: 2 },
    items: ['Kit Médico', 'Lanterna'],
  },
  {
    name: 'Infiltrador',
    label: 'Infiltrador',
    category: 'misterio',
    summary: 'Acesso silencioso, fechaduras e fuga sob pressão.',
    attributes: { forca: 1, agilidade: 3, mente: 2, presenca: 1 },
    items: ['Gazuas', 'Chave Mestra'],
  },
  {
    name: 'Acadêmico',
    label: 'Acadêmico',
    category: 'misterio',
    summary: 'Pesquisa histórica, códigos antigos e memória.',
    attributes: { forca: 1, agilidade: 1, mente: 3, presenca: 2 },
    items: ['Arquivo de Notas', 'Carta Antiga'],
  },
  {
    name: 'Negociador',
    label: 'Negociador',
    category: 'misterio',
    summary: 'Sangue frio, postura firme e leitura de blefes.',
    attributes: { forca: 2, agilidade: 1, mente: 1, presenca: 3 },
    items: ['Distintivo', 'Câmera'],
  },

  // Drama & Romance
  {
    name: 'Confidente',
    label: 'Confidente',
    category: 'drama',
    summary: 'Escuta atenta, empatia e segredos de família.',
    attributes: { forca: 1, agilidade: 1, mente: 2, presenca: 3 },
    items: ['Carta Antiga', 'Diário'],
  },
  {
    name: 'Artista',
    label: 'Artista',
    category: 'drama',
    summary: 'Sensibilidade, presença marcante e improviso.',
    attributes: { forca: 1, agilidade: 2, mente: 1, presenca: 3 },
    items: ['Caderno de Desenhos', 'Câmera'],
  },
  {
    name: 'Estudioso',
    label: 'Estudioso',
    category: 'drama',
    summary: 'Memória precisa, discrição e compreensão de fatos.',
    attributes: { forca: 1, agilidade: 1, mente: 3, presenca: 2 },
    items: ['Livro Anotado', 'Lente de Leitura'],
  },
  {
    name: 'Protetor',
    label: 'Protetor',
    category: 'drama',
    summary: 'Presença firme, lealdade e coragem em conflitos.',
    attributes: { forca: 3, agilidade: 2, mente: 1, presenca: 1 },
    items: ['Casaco Pesado', 'Bandagens'],
  },
  {
    name: 'Mediador',
    label: 'Mediador',
    category: 'drama',
    summary: 'Diplomacia emocional e reconciliação de laços.',
    attributes: { forca: 1, agilidade: 1, mente: 2, presenca: 3 },
    items: ['Selo de Cartas', 'Relógio de Bolso'],
  },
  {
    name: 'Idealista',
    label: 'Idealista',
    category: 'drama',
    summary: 'Agilidade em decisões rápidas e coragem moral.',
    attributes: { forca: 2, agilidade: 2, mente: 1, presenca: 2 },
    items: ['Fotografia Antiga', 'Bilhete'],
  },

  // Ficção & Sobrevivência
  {
    name: 'Engenheiro',
    label: 'Engenheiro',
    category: 'ficcao',
    summary: 'Reparos, sistemas mecânicos e improvisação técnica.',
    attributes: { forca: 2, agilidade: 1, mente: 3, presenca: 1 },
    items: ['Ferramentas', 'Lanterna'],
  },
  {
    name: 'Batedor',
    label: 'Batedor',
    category: 'ficcao',
    summary: 'Reconhecimento rápido, agilidade e furtividade.',
    attributes: { forca: 1, agilidade: 3, mente: 2, presenca: 1 },
    items: ['Bússola', 'Faca Tática'],
  },
  {
    name: 'Médico de Campo',
    label: 'Médico de Campo',
    category: 'ficcao',
    summary: 'Tratamento de emergência e calma sob caos.',
    attributes: { forca: 1, agilidade: 1, mente: 3, presenca: 2 },
    items: ['Kit Médico', 'Antídoto'],
  },
  {
    name: 'Operador',
    label: 'Operador',
    category: 'ficcao',
    summary: 'Tática, força física e resposta sob fogo.',
    attributes: { forca: 3, agilidade: 2, mente: 1, presenca: 1 },
    items: ['Rádio', 'Corda'],
  },
  {
    name: 'Cientista',
    label: 'Cientista',
    category: 'ficcao',
    summary: 'Diagnóstico técnico, dados e análise de riscos.',
    attributes: { forca: 1, agilidade: 1, mente: 3, presenca: 2 },
    items: ['Scanner', 'Caderno de Campo'],
  },
  {
    name: 'Líder',
    label: 'Líder',
    category: 'ficcao',
    summary: 'Coesão do grupo, negociação e comando sob crise.',
    attributes: { forca: 2, agilidade: 1, mente: 1, presenca: 3 },
    items: ['Sinalizador', 'Mapa Local'],
  },
];

/** Conjunto padrão clássico (6 opções de fantasia). */
export const ARCHETYPE_PRESETS: ArchetypePreset[] = ALL_ARCHETYPE_PRESETS.filter(
  (a) => a.category === 'fantasia',
);

export function getToneCategory(tone?: string): ArchetypeCategory {
  const t = (tone ?? '').toLowerCase();
  if (t.includes('mist') || t.includes('susp') || t.includes('terror') || t.includes('crime')) {
    return 'misterio';
  }
  if (t.includes('drama') || t.includes('roman') || t.includes('amizade') || t.includes('fam')) {
    return 'drama';
  }
  if (t.includes('fic') || t.includes('sobreviv') || t.includes('sci')) {
    return 'ficcao';
  }
  return 'fantasia';
}

export function getArchetypesForTone(tone?: string): ArchetypePreset[] {
  const category = getToneCategory(tone);
  return ALL_ARCHETYPE_PRESETS.filter((a) => a.category === category);
}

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
  if (!archetype) return ALL_ARCHETYPE_PRESETS[0];
  return (
    ALL_ARCHETYPE_PRESETS.find((a) => a.name.toLowerCase() === archetype.toLowerCase()) ??
    ALL_ARCHETYPE_PRESETS[0]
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

export function rollRandomDrafts(count: number, tone?: string): PlayerDraft[] {
  const pool = [...RANDOM_NAMES].sort(() => Math.random() - 0.5);
  const archetypes = [...getArchetypesForTone(tone)].sort(() => Math.random() - 0.5);
  return Array.from({ length: 4 }, (_, i) => ({
    name: pool[i % pool.length],
    archetype: archetypes[i % archetypes.length].name,
  })).map((d, i) => (i < count ? d : { ...d }));
}

/** Cria fichas a partir dos personagens encontrados na história (em 1 clique). */
export function protagonistDraftsFromLore(lore: LorePack, maxSlots = 4): PlayerDraft[] {
  const archetypes = getArchetypesForTone(lore.tone);
  const count = clamp(maxSlots, 1, 4);
  return Array.from({ length: count }, (_, i) => {
    const npc = lore.npcs[i];
    return {
      name: npc ? npc.name : `Jogador ${i + 1}`,
      archetype: archetypes[i % archetypes.length].name,
    };
  });
}

export function isHealingItem(itemName: string): boolean {
  return /bandagen|curativo|po[çc][ãa]o|kit m[ée]dico|ant[íi]doto|frasco|rem[ée]dio|primeiros socorros/i.test(
    itemName,
  );
}

const ITEM_ATTR_PATTERNS: Record<Attribute, RegExp> = {
  forca: /espada|escudo|ferramenta|corda|casaco|arco|faca|l[âa]mina|tocha|machado|martelo/i,
  agilidade: /gazua|chave mestra|adaga|lanterna|faca|corda|arco|b[úu]ssola|r[áa]dio|sinalizador/i,
  mente: /lupa|caderno|grim[óo]rio|mapa|di[áa]rio|livro|arquivo|carta|lente|scanner|nota|bilhete|rel[óo]gio|b[úu]ssola|pista/i,
  presenca: /selo|s[íi]mbolo|credencial|distintivo|c[âa]mera|gravador|carta|foto|fotografia|carta antiga|r[áa]dio|sinalizador/i,
};

/** Calcula bônus real de dado quando o jogador usa um item da mochila. */
export function getItemRollBonus(
  itemName: string | undefined,
  attr: Attribute,
  action: string,
): number {
  if (!itemName) return 0;
  const clean = itemName.trim();
  if (!clean || /^mochila$/i.test(clean)) return 0;

  if (ITEM_ATTR_PATTERNS[attr].test(clean)) return 2;

  const actionNorm = action.toLowerCase();
  const itemWords = clean.toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
  if (itemWords.some((w) => actionNorm.includes(w))) return 2;

  return 1;
}

export type { GameState };
