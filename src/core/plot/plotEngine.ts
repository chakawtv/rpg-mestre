import type {
  Attribute,
  Clock,
  ClueChain,
  GameState,
  LorePack,
  PersonalHook,
  PlayerCharacter,
  PlotAct,
  PlotEdit,
  PlotState,
  Relation,
  RollResult,
  RuleProfileId,
  StateChange,
  StoryCard,
  SuggestedChoice,
  Threat,
} from '../../types';

interface ToneTable {
  dangerClock: string;
  progressClock: string;
  clima: string[];
  rumores: string[];
  complicacoes: string[];
  ameacas: Array<{ name: string; hp: number }>;
  climaxThreat: { name: string; hp: number };
}

const RELATION_TYPES: Relation['type'][] = ['aliado', 'rival', 'deve favor', 'esconde algo de'];

export const TONE_TABLES: Record<string, ToneTable> = {
  'Fantasia & Aventura': {
    dangerClock: 'Cerco das Sombras',
    progressClock: 'Domínio da Missão',
    clima: [
      'Um vento cortante varre as bandeiras e traz cheiro de fuligem.',
      'Raios rasgam as nuvens distantes, iluminando estátuas gastas.',
      'O ar fica estranhamente imóvel, como antes de uma emboscada.',
    ],
    rumores: [
      'Batedores comentam que alguém ofereceu ouro pela mesma relíquia.',
      'Um velho guarda jura ter visto luzes estranhas no corredor inferior.',
      'Mercadores temem que o selo antigo tenha começado a rachar.',
    ],
    complicacoes: [
      'Reforços inimigos bloqueiam a passagem principal.',
      'Um mecanismo antigo desperta com ruído ensurdecedor.',
      'O terreno cede e separa momentaneamente o caminho seguro.',
    ],
    ameacas: [
      { name: 'Sentinela de Pedra', hp: 7 },
      { name: 'Bando de Mercenários', hp: 8 },
      { name: 'Espectro da Relíquia', hp: 6 },
    ],
    climaxThreat: { name: 'Guardião do Selo Antigo', hp: 10 },
  },
  'Mistério & Suspense': {
    dangerClock: 'Rastros Apagados',
    progressClock: 'Avanço da Investigação',
    clima: [
      'A chuva fina martela as janelas e abafa passos no corredor.',
      'A luz oscila por um instante, alongando sombras nas paredes.',
      'O cheiro úmido de papel antigo e óleo fresco domina o ambiente.',
    ],
    rumores: [
      'Um funcionário jura que a porta estava trancada por dentro.',
      'Alguém arrancou a página mais recente do livro de registros.',
      'Uma figura de casaco escuro perguntou pelo grupo há pouco.',
    ],
    complicacoes: [
      'Uma testemunha decide desaparecer antes de responder.',
      'Parte das provas é queimada ou trocada às pressas.',
      'Passos firmes se aproximam — alguém percebeu a investigação.',
    ],
    ameacas: [
      { name: 'Vulto no Corredor', hp: 6 },
      { name: 'Capanga Encapuzado', hp: 7 },
      { name: 'Armadilha Mecânica', hp: 5 },
    ],
    climaxThreat: { name: 'Mandante nas Sombras', hp: 9 },
  },
  'Drama & Romance': {
    dangerClock: 'Tensão Entre Aliados',
    progressClock: 'Laços & Verdades',
    clima: [
      'O silêncio entre os olhares pesa mais do que o barulho lá fora.',
      'A luz âmbar da tarde atravessa a poeira e revela lembranças esquecidas.',
      'A chuva constante transforma o lugar num refúgio apertado.',
    ],
    rumores: [
      'Dizem que uma carta nunca chegou ao destinatário certo.',
      'Dois antigos conhecidos evitam cruzar o mesmo corredor.',
      'Um segredo de família pode vir à tona antes do amanhecer.',
    ],
    complicacoes: [
      'Um mal-entendido azeda a confiança no pior momento.',
      'Uma revelação fora de hora força uma escolha imediata.',
      'A chegada inesperada de um conhecido interrompe a conversa.',
    ],
    ameacas: [
      { name: 'Confronto Emocional', hp: 6 },
      { name: 'Ultimato Público', hp: 6 },
      { name: 'Rival Obstinado', hp: 7 },
    ],
    climaxThreat: { name: 'Acerto de Contas Final', hp: 8 },
  },
  'Ficção & Sobrevivência': {
    dangerClock: 'Colapso Iminente',
    progressClock: 'Estabilização & Fuga',
    clima: [
      'O gerador falha por dois segundos e o frio avança pelos corredores.',
      'A tempestade uiva contra as placas metálicas, isolando o sinal.',
      'Sensores piscam em âmbar enquanto a pressão externa despenca.',
    ],
    rumores: [
      'O estoque de suprimentos não dura até o próximo turno.',
      'Uma transmissão truncada repetiu o nome do setor interditado.',
      'Alguém alterou manualmente o log de segurança na última hora.',
    ],
    complicacoes: [
      'Uma comporta de contenção trava e isola a rota de saída.',
      'O reservatório de energia cai para nível crítico.',
      'Um vazamento reduz a visibilidade e dificulta a respiração.',
    ],
    ameacas: [
      { name: 'Falha de Contenção', hp: 7 },
      { name: 'Drone Desregulado', hp: 7 },
      { name: 'Intruso no Setor', hp: 8 },
    ],
    climaxThreat: { name: 'Colapso do Núcleo', hp: 10 },
  },
};

const MEDIEVAL_LOCATIONS = ['Pátio da Cidadela', 'Estrada Antiga', 'Salão das Bandeiras'];
const NEUTRAL_LOCATIONS = ['Ambiente Principal', 'Corredor Lateral', 'Área Reservada'];

const FALLBACK_LOCATIONS: Record<RuleProfileId, string[]> = {
  d20_light: NEUTRAL_LOCATIONS,
  narrative_2d6: ['Pátio Interno', 'Corredor Silencioso', 'Café da Esquina'],
  investigation: ['Arquivo Fechado', 'Corredor das Sombras', 'Sala do Relógio'],
};

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function hashPick(seedText: string, length: number): number {
  if (length <= 0) return 0;
  let h = 0;
  for (let i = 0; i < seedText.length; i++) {
    h = (h * 33 + seedText.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % length;
}

function getToneTable(tone?: string): ToneTable {
  if (tone && TONE_TABLES[tone]) return TONE_TABLES[tone];
  const lower = (tone ?? '').toLowerCase();
  if (lower.includes('mist') || lower.includes('susp') || lower.includes('invest')) {
    return TONE_TABLES['Mistério & Suspense'];
  }
  if (lower.includes('drama') || lower.includes('romanc')) {
    return TONE_TABLES['Drama & Romance'];
  }
  if (lower.includes('sobrev') || lower.includes('fic') || lower.includes('sci')) {
    return TONE_TABLES['Ficção & Sobrevivência'];
  }
  return TONE_TABLES['Fantasia & Aventura'];
}

function buildLocations(lore: LorePack | null, rulesId: RuleProfileId): string[] {
  const raw = lore?.locations?.filter((l) => l.trim().length > 0) ?? [];
  const unique: string[] = [];
  for (const loc of raw) {
    if (!unique.some((u) => u.toLowerCase() === loc.toLowerCase())) unique.push(loc);
  }
  const hasFantasyCue =
    rulesId === 'd20_light' &&
    lore != null &&
    /\b(reino|castelo|espada|magia|drag[ãa]o|cidadela|masmorra|coroa)\b/i.test(
      `${lore.title} ${lore.setting} ${lore.tone} ${lore.passages.join(' ')}`,
    );
  const fallbacks = hasFantasyCue ? MEDIEVAL_LOCATIONS : FALLBACK_LOCATIONS[rulesId];
  for (const fb of fallbacks) {
    if (unique.length >= 3) break;
    if (!unique.some((u) => u.toLowerCase() === fb.toLowerCase())) unique.push(fb);
  }
  return unique.slice(0, 6);
}

function buildLocationLinks(locations: string[]): Record<string, string[]> {
  const links: Record<string, string[]> = {};
  const n = locations.length;
  for (let i = 0; i < n; i++) {
    const loc = locations[i];
    const neighbors = new Set<string>();
    if (n >= 2) neighbors.add(locations[(i + 1) % n]);
    if (n >= 3) neighbors.add(locations[(i + n - 1) % n]);
    links[loc] = Array.from(neighbors);
  }
  return links;
}

function buildActs(lore: LorePack | null, locations: string[]): PlotAct[] {
  const loc0 = locations[0] ?? 'o ponto de partida';
  const loc1 = locations[1] ?? loc0;
  const locLast = locations[locations.length - 1] ?? loc1;
  const mainNpc = lore?.npcs[0]?.name;
  const mainItem = lore?.items[0] ?? 'a pista central';

  return [
    {
      id: 'act-1',
      title: 'Ato I · Apresentação',
      goal: mainNpc
        ? `Entender a situação em ${loc0} e fazer contato com ${mainNpc}.`
        : `Reconhecer ${loc0} e reunir os primeiros indícios.`,
      need: 2,
      progress: 0,
    },
    {
      id: 'act-2',
      title: 'Ato II · Complicação',
      goal: `Seguir o rastro de ${mainItem.toLowerCase()} até ${loc1} e ligar as pistas.`,
      need: 3,
      progress: 0,
    },
    {
      id: 'act-3',
      title: 'Ato III · Clímax',
      goal: mainNpc
        ? `Confrontar a ameaça principal em ${locLast} e expor a verdade sobre ${mainNpc}.`
        : `Superar o perigo maior em ${locLast}.`,
      need: 3,
      progress: 0,
    },
    {
      id: 'act-4',
      title: 'Ato IV · Desfecho',
      goal: 'Selar as consequências da jornada e decidir o destino do grupo.',
      need: 2,
      progress: 0,
    },
  ];
}

function buildClues(lore: LorePack | null, locations: string[]): ClueChain[] {
  if (!lore || lore.npcs.length === 0) {
    return [
      {
        id: 'clue-1',
        npcId: 'misterio-1',
        subject: 'A Marca na Porta',
        layers: [
          `Há arranhões recentes perto da entrada de ${locations[0] ?? 'o local'}.`,
          'O símbolo coincide com antigos registros de um pacto esquecido.',
          'Alguém de dentro deixou a passagem aberta de propósito.',
        ],
        revealed: 0,
      },
      {
        id: 'clue-2',
        npcId: 'misterio-2',
        subject: 'O Mensageiro Desaparecido',
        layers: [
          'Restos de um selo partido foram deixados no chão.',
          'A mensagem carregada apontava para um encontro antes do amanhecer.',
          'O mensageiro ainda está por perto, esperando o sinal certo para surgir.',
        ],
        revealed: 0,
      },
    ];
  }

  return lore.npcs.slice(0, 4).map((npc, idx) => {
    const place = locations[idx % locations.length] ?? 'o local';
    const item = lore.items[idx % Math.max(1, lore.items.length)] ?? 'um objeto suspeito';
    const other = lore.npcs[(idx + 1) % lore.npcs.length];
    const layer1 = `Há rumores em ${place} de que ${npc.name} esteve inquieto recentemente.`;
    const layer2 =
      other && other.id !== npc.id
        ? `${npc.name} demonstrou interesse incomum em ${item.toLowerCase()} e evitou cruzar com ${other.name}.`
        : `${npc.name} demonstrou interesse incomum em ${item.toLowerCase()} — objetivo aparente: ${npc.goal}`;
    const layer3 = npc.secret;
    return {
      id: `clue-${npc.id}`,
      npcId: npc.id,
      subject: `O que ronda ${npc.name}`,
      layers: [layer1, layer2, layer3],
      revealed: 0,
    };
  });
}

function buildRelations(lore: LorePack | null, seed: number): Relation[] {
  if (!lore || lore.npcs.length < 2) return [];
  const rels: Relation[] = [];
  const npcs = lore.npcs.slice(0, 6);
  for (let i = 0; i < npcs.length; i++) {
    const nextIdx = (i + 1) % npcs.length;
    if (i === nextIdx || (npcs.length === 2 && i === 1)) continue;
    const type = RELATION_TYPES[(seed + i) % RELATION_TYPES.length];
    rels.push({
      a: npcs[i].id,
      b: npcs[nextIdx].id,
      type,
    });
  }
  return rels;
}

function buildReputation(lore: LorePack | null): Record<string, number> {
  const rep: Record<string, number> = {};
  if (lore) {
    for (const npc of lore.npcs.slice(0, 6)) {
      rep[npc.id] = 0;
    }
  }
  return rep;
}

function makeHookForPlayer(
  player: PlayerCharacter,
  idx: number,
  lore: LorePack | null,
  locations: string[],
): PersonalHook {
  const npc = lore?.npcs[idx % Math.max(1, lore.npcs.length)];
  const item = lore?.items[idx % Math.max(1, lore.items.length)] ?? 'um objeto antigo';
  const loc = locations[idx % Math.max(1, locations.length)] ?? 'este lugar';

  const goals = npc
    ? [
        `Arrancar a verdade de ${npc.name} sem alarmar o restante do grupo.`,
        `Recuperar ${item.toLowerCase()} em ${loc} antes que caia em mãos erradas.`,
        `Proteger quem depende de ${npc.name} mesmo que a situação saia do controle.`,
        `Provar que as suspeitas sobre ${npc.name} têm uma ligação com o passado de ${player.name}.`,
      ]
    : [
        `Encontrar ${item.toLowerCase()} em ${loc} antes do fim da jornada.`,
        `Descobrir quem realmente deu as ordens por trás dos eventos em ${loc}.`,
        `Garantir que todos do grupo saiam vivos — custe o que custar.`,
        `Manter uma antiga promessa ligada a ${loc} sem expor o motivo.`,
      ];

  const secrets = npc
    ? [
        `${player.name} já ouviu o nome de ${npc.name} em uma carta confidencial.`,
        `${player.name} reconhece uma marca parecida com ${item.toLowerCase()} de um episódio antigo.`,
        `${player.name} deve um favor silencioso a alguém próximo de ${npc.name}.`,
        `${player.name} suspeita que o próprio grupo está sendo observado desde a chegada a ${loc}.`,
      ]
    : [
        `${player.name} já esteve em ${loc} anos atrás, sob outro nome.`,
        `${player.name} guarda um bilhete rasgado que nunca mostrou aos companheiros.`,
        `${player.name} prometeu não revelar quem o enviou até aqui.`,
        `${player.name} notou um sinal estranho que ninguém mais percebeu.`,
      ];

  return {
    playerId: player.id,
    goal: goals[idx % goals.length],
    secret: secrets[idx % secrets.length],
    npcId: npc?.id,
    done: false,
  };
}

export function ensurePlayerHooks(
  plot: PlotState,
  players: PlayerCharacter[],
  lore: LorePack | null,
): PlotState {
  const existingIds = new Set(plot.hooks.map((h) => h.playerId));
  const locations = Object.keys(plot.links);
  const missing = players
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => !existingIds.has(p.id))
    .map(({ p, idx }) => makeHookForPlayer(p, idx, lore, locations.length ? locations : [plot.location]));

  if (missing.length === 0) return plot;
  return { ...plot, hooks: [...plot.hooks, ...missing] };
}

export function buildStoryDeck(lore: LorePack | null, locations: string[], tone?: string): StoryCard[] {
  const table = getToneTable(tone ?? lore?.tone);
  const npcs = lore?.npcs ?? [];
  const items = lore?.items ?? ['um vestígio estranho', 'uma chave antiga'];
  const locs = locations.length > 0 ? locations : ['o local'];
  const deck: StoryCard[] = [];

  const npcAt = (i: number) => npcs[i % Math.max(1, npcs.length)]?.name;
  const locAt = (i: number) => locs[i % locs.length];
  const itemAt = (i: number) => items[i % items.length];

  deck.push(
    {
      id: 'card-0-inv',
      actIndex: 0,
      kind: 'investigacao',
      title: `Sinais em ${locAt(0)}`,
      prompt: `${table.clima[0]} Algo relacionado a ${itemAt(0).toLowerCase()} foi mexido há pouco.`,
      location: locAt(0),
      npcName: npcAt(0),
    },
    {
      id: 'card-0-enc',
      actIndex: 0,
      kind: 'encontro',
      title: npcAt(0) ? `Olhar desconfiado de ${npcAt(0)}` : 'Uma testemunha calada',
      prompt: npcAt(0)
        ? `${npcAt(0)} observa o grupo em ${locAt(0)} e parece medir o quanto pode falar.`
        : `Alguém observa o grupo do canto de ${locAt(0)} esperando uma abordagem.`,
      location: locAt(0),
      npcName: npcAt(0),
    },
    {
      id: 'card-1-des',
      actIndex: 1,
      kind: 'descoberta',
      title: `Rastro de ${itemAt(1)}`,
      prompt: `Em ${locAt(1)}, um detalhe conecta ${itemAt(1).toLowerCase()} ao que o grupo já suspeitava.`,
      location: locAt(1),
      npcName: npcAt(1),
    },
    {
      id: 'card-1-per',
      actIndex: 1,
      kind: 'perigo',
      title: 'Olhos por toda parte',
      prompt: table.complicacoes[0],
      location: locAt(1),
      npcName: npcAt(2),
    },
    {
      id: 'card-1-rev',
      actIndex: 1,
      kind: 'reviravolta',
      title: 'Meia-verdade exposta',
      prompt: npcAt(1)
        ? `O relato sobre ${npcAt(1)} não bate com o que foi encontrado em ${locAt(1)}.`
        : `Uma versão antiga da história cai por terra em ${locAt(1)}.`,
      location: locAt(1),
      npcName: npcAt(1),
    },
    {
      id: 'card-2-per',
      actIndex: 2,
      kind: 'perigo',
      title: 'Hora do confronto',
      prompt: `A tensão atinge o ápice em ${locAt(locs.length - 1)}. Não há mais como evitar a verdade.`,
      location: locAt(locs.length - 1),
      npcName: npcAt(0),
    },
    {
      id: 'card-2-rev',
      actIndex: 2,
      kind: 'reviravolta',
      title: 'Peça oculta do tabuleiro',
      prompt: table.complicacoes[1],
      location: locAt(locs.length - 1),
      npcName: npcAt(2),
    },
    {
      id: 'card-3-des',
      actIndex: 3,
      kind: 'descoberta',
      title: 'O peso da escolha',
      prompt: `A poeira baixa em ${locAt(locs.length - 1)}. Resta decidir quem fica com a verdade e o que vem depois.`,
      location: locAt(locs.length - 1),
      npcName: npcAt(0),
    },
  );

  return deck;
}

export function drawStoryCard(
  plot: PlotState,
  lore: LorePack | null,
  seedKey: string,
): { card: StoryCard; drawnIds: string[] } {
  const locations = Object.keys(plot.links);
  const deck = buildStoryDeck(lore, locations.length ? locations : [plot.location], lore?.tone);
  const already = new Set(plot.drawnCardIds ?? []);
  const actCards = deck.filter((c) => c.actIndex === plot.actIndex && !already.has(c.id));
  const pool =
    actCards.length > 0
      ? actCards
      : deck.filter((c) => !already.has(c.id)).length > 0
        ? deck.filter((c) => !already.has(c.id))
        : deck;
  const chosen = pool[hashPick(seedKey, pool.length)];
  const nextDrawn = pool === deck && already.size >= deck.length ? [chosen.id] : [...already, chosen.id];
  return { card: chosen, drawnIds: nextDrawn };
}

export function createInitialPlot(
  lore: LorePack | null,
  players: PlayerCharacter[],
  rulesId: RuleProfileId = 'd20_light',
  seed = 1,
): PlotState {
  const table = getToneTable(lore?.tone);
  const locations = buildLocations(lore, rulesId);
  const links = buildLocationLinks(locations);
  const acts = buildActs(lore, locations);
  const clues = buildClues(lore, locations);
  const relations = buildRelations(lore, seed);
  const reputation = buildReputation(lore);
  const clocks: Clock[] = [
    { id: 'clk-danger', label: table.dangerClock, segments: 6, filled: 0, kind: 'danger' },
    { id: 'clk-progress', label: table.progressClock, segments: 4, filled: 0, kind: 'progress' },
  ];

  const base: PlotState = {
    acts,
    actIndex: 0,
    clocks,
    clues,
    relations,
    reputation,
    location: locations[0] ?? 'Cenário Principal',
    links,
    threat: null,
    hooks: [],
    journal: [],
    currentCard: null,
    drawnCardIds: [],
    rumor: table.rumores[hashPick(`${seed}-rumor`, table.rumores.length)],
  };

  const withHooks = ensurePlayerHooks(base, players, lore);
  const firstDraw = drawStoryCard(withHooks, lore, `${seed}-card-0`);
  return {
    ...withHooks,
    currentCard: firstDraw.card,
    drawnCardIds: firstDraw.drawnIds,
  };
}

export function ensurePlotState(state: GameState): GameState {
  if (!state.plot) {
    return {
      ...state,
      plot: createInitialPlot(state.lore, state.players, state.rules.id, state.seed),
    };
  }
  const withHooks = ensurePlayerHooks(state.plot, state.players, state.lore);
  if (withHooks === state.plot) return state;
  return { ...state, plot: withHooks };
}

function appendJournal(journal: string[], entry: string): string[] {
  const clean = entry.trim();
  if (!clean) return journal;
  if (journal.includes(clean)) return journal;
  return [...journal, clean].slice(-24);
}

function bumpClock(clocks: Clock[], kindOrId: string, delta: number): { clocks: Clock[]; triggered: Clock | null } {
  let triggered: Clock | null = null;
  const next = clocks.map((c) => {
    const match = c.id === kindOrId || c.kind === kindOrId;
    if (!match || triggered) return c;
    const raw = c.filled + delta;
    if (raw >= c.segments) {
      triggered = { ...c, filled: c.segments };
      return { ...c, filled: c.kind === 'danger' ? 0 : c.segments };
    }
    return { ...c, filled: clamp(raw, 0, c.segments) };
  });
  return { clocks: next, triggered };
}

function detectTravelTarget(action: string, plot: PlotState): string | null {
  const lower = action.toLowerCase();
  const neighbors = plot.links[plot.location] ?? [];
  const allLocations = Object.keys(plot.links);
  const travelCue = /\b(ir para|seguir para|mover para|viajar|recuar para|avan[çc]ar para|voltar para)\b/i.test(lower);
  for (const loc of neighbors) {
    if (lower.includes(loc.toLowerCase()) && (travelCue || lower.includes('explorar'))) {
      return loc;
    }
  }
  if (travelCue) {
    for (const loc of allLocations) {
      if (loc !== plot.location && lower.includes(loc.toLowerCase())) return loc;
    }
  }
  return null;
}

function findMentionedNpcId(action: string, lore: LorePack | null): string | null {
  if (!lore) return null;
  const lower = action.toLowerCase();
  for (const npc of lore.npcs) {
    const first = npc.name.split(' ')[0].toLowerCase();
    if (lower.includes(npc.name.toLowerCase()) || (first.length >= 3 && lower.includes(first))) {
      return npc.id;
    }
  }
  return null;
}

function revealNextClue(
  clues: ClueChain[],
  preferredNpcId: string | null,
): { clues: ClueChain[]; revealedText: string | null; subject: string | null; layerNum: number; total: number } {
  const idxPref = preferredNpcId
    ? clues.findIndex((c) => c.npcId === preferredNpcId && c.revealed < c.layers.length)
    : -1;
  const idx = idxPref >= 0 ? idxPref : clues.findIndex((c) => c.revealed < c.layers.length);
  if (idx < 0) return { clues, revealedText: null, subject: null, layerNum: 0, total: 0 };

  const target = clues[idx];
  const nextCount = target.revealed + 1;
  const updated = clues.map((c, i) => (i === idx ? { ...c, revealed: nextCount } : c));
  return {
    clues: updated,
    revealedText: target.layers[nextCount - 1],
    subject: target.subject,
    layerNum: nextCount,
    total: target.layers.length,
  };
}

function adjustReputation(
  reputation: Record<string, number>,
  relations: Relation[],
  npcId: string,
  delta: number,
): { reputation: Record<string, number>; note: string | null } {
  const next = { ...reputation };
  const current = next[npcId] ?? 0;
  next[npcId] = clamp(current + delta, -2, 3);
  if (delta > 0) {
    const allyRel = relations.find((r) => (r.a === npcId || r.b === npcId) && r.type === 'aliado');
    if (allyRel) {
      const other = allyRel.a === npcId ? allyRel.b : allyRel.a;
      next[other] = clamp((next[other] ?? 0) + 1, -2, 3);
    }
    const rivalRel = relations.find((r) => (r.a === npcId || r.b === npcId) && r.type === 'rival');
    if (rivalRel) {
      const other = rivalRel.a === npcId ? rivalRel.b : rivalRel.a;
      next[other] = clamp((next[other] ?? 0) - 1, -2, 3);
    }
  }
  return { reputation: next, note: next[npcId] !== current ? (delta > 0 ? 'confiança subiu' : 'confiança caiu') : null };
}

export function advancePlotOnTurn(params: {
  plot: PlotState;
  lore: LorePack | null;
  players: PlayerCharacter[];
  actor: PlayerCharacter;
  action: string;
  attr: Attribute;
  roll: RollResult;
  turn: number;
  seed: number;
}): { plot: PlotState; events: string[]; bonusChanges: StateChange[] } {
  const { lore, players, actor, action, attr, roll, turn, seed } = params;
  const table = getToneTable(lore?.tone);
  const events: string[] = [];
  const bonusChanges: StateChange[] = [];

  let plot: PlotState = {
    ...params.plot,
    acts: params.plot.acts.map((a) => ({ ...a })),
    clocks: params.plot.clocks.map((c) => ({ ...c })),
    clues: params.plot.clues.map((c) => ({ ...c })),
    reputation: { ...params.plot.reputation },
    hooks: params.plot.hooks.map((h) => ({ ...h })),
    journal: [...params.plot.journal],
    threat: params.plot.threat ? { ...params.plot.threat } : null,
  };

  if (plot.ended) {
    return { plot, events, bonusChanges };
  }

  const lower = action.toLowerCase();
  const isFlee = /\b(fugir|recuar|escapar|despistar|correr)\b/i.test(lower);
  const isAttack = /\b(atacar|golpear|investir|ferir|derrubar|confrontar|disparar|lutar)\b/i.test(lower);
  const isInvestigate = /\b(investigar|examinar|procurar|analisar|ler|pista|observar|decifrar|vasculhar)\b/i.test(lower);
  const isSocial = /\b(conversar|convencer|persuadir|ajudar|negociar|perguntar|pressionar|acalmar|confiar)\b/i.test(lower);

  const travelTarget = detectTravelTarget(action, plot);
  if (travelTarget && roll.outcome !== 'falha_critica' && !plot.threat) {
    plot.location = travelTarget;
    const draw = drawStoryCard(plot, lore, `${seed}-${turn}-travel`);
    plot.currentCard = draw.card;
    plot.drawnCardIds = draw.drawnIds;
    events.push(`O grupo seguiu para ${travelTarget}. Nova cena: "${draw.card.title}".`);
    plot.journal = appendJournal(plot.journal, `Chegada em ${travelTarget}.`);
  }

  let actDelta = 0;
  const npcId = findMentionedNpcId(action, lore);
  const npcName = npcId ? lore?.npcs.find((n) => n.id === npcId)?.name : undefined;

  // Resolução de combate/perigo ativo
  if (plot.threat) {
    const threatName = plot.threat.name;
    if (isFlee && (roll.outcome === 'sucesso' || roll.outcome === 'critico')) {
      plot.threat = null;
      const escapeDest = plot.links[plot.location]?.[0];
      if (escapeDest) plot.location = escapeDest;
      events.push(`${actor.name} despistou ${threatName}${escapeDest ? ` e recuou para ${escapeDest}` : ''}!`);
      plot.journal = appendJournal(plot.journal, `Fuga bem-sucedida de ${threatName}.`);
    } else if (roll.outcome === 'critico') {
      plot.threat.hp = Math.max(0, plot.threat.hp - 4);
      events.push(`Golpe decisivo em ${threatName}: -4 HP (${plot.threat.hp}/${plot.threat.maxHp}).`);
    } else if (roll.outcome === 'sucesso') {
      const dmg = isAttack ? 3 : 2;
      plot.threat.hp = Math.max(0, plot.threat.hp - dmg);
      events.push(`Impacto contra ${threatName}: -${dmg} HP (${plot.threat.hp}/${plot.threat.maxHp}).`);
    } else if (roll.outcome === 'sucesso_parcial') {
      plot.threat.hp = Math.max(0, plot.threat.hp - 1);
      const clk = bumpClock(plot.clocks, 'danger', 1);
      plot.clocks = clk.clocks;
      events.push(`Avanço parcial contra ${threatName} (-1 HP), mas o perigo aperta.`);
    } else if (roll.outcome === 'falha') {
      const clk = bumpClock(plot.clocks, 'danger', 1);
      plot.clocks = clk.clocks;
      events.push(`${threatName} resistiu à tentativa e o relógio de perigo avançou (+1).`);
    } else {
      const clk = bumpClock(plot.clocks, 'danger', 2);
      plot.clocks = clk.clocks;
      bonusChanges.push({ type: 'hp', playerId: actor.id, delta: -1 });
      events.push(`Contra-ataque brutal de ${threatName}! Relógio de perigo +2 e -1 HP extra.`);
    }

    if (plot.threat && plot.threat.hp <= 0) {
      plot.threat = null;
      actDelta += 1;
      events.push(`Ameaça superada: ${threatName} foi neutralizado!`);
      plot.journal = appendJournal(plot.journal, `Perigo superado: ${threatName}.`);
    }
  } else {
    // Resolução dramática normal
    if (roll.outcome === 'critico') {
      actDelta += 1;
      plot.clocks = bumpClock(plot.clocks, 'progress', 2).clocks;
      const clue = revealNextClue(plot.clues, npcId);
      plot.clues = clue.clues;
      if (clue.revealedText && clue.subject) {
        events.push(`Pista (${clue.layerNum}/${clue.total}) — ${clue.subject}: ${clue.revealedText}`);
        plot.journal = appendJournal(plot.journal, `${clue.subject} [${clue.layerNum}/${clue.total}]: ${clue.revealedText}`);
      }
      if (npcId) {
        const rep = adjustReputation(plot.reputation, plot.relations, npcId, 1);
        plot.reputation = rep.reputation;
        if (rep.note && npcName) events.push(`Reputação com ${npcName}: ${rep.note} (${plot.reputation[npcId] >= 0 ? '+' : ''}${plot.reputation[npcId]}).`);
      }
    } else if (roll.outcome === 'sucesso') {
      actDelta += 1;
      plot.clocks = bumpClock(plot.clocks, 'progress', 1).clocks;
      if (attr === 'mente' || attr === 'presenca' || isInvestigate || isSocial || npcId) {
        const clue = revealNextClue(plot.clues, npcId);
        plot.clues = clue.clues;
        if (clue.revealedText && clue.subject) {
          events.push(`Pista (${clue.layerNum}/${clue.total}) — ${clue.subject}: ${clue.revealedText}`);
          plot.journal = appendJournal(plot.journal, `${clue.subject} [${clue.layerNum}/${clue.total}]: ${clue.revealedText}`);
        }
      }
      if (npcId) {
        const rep = adjustReputation(plot.reputation, plot.relations, npcId, 1);
        plot.reputation = rep.reputation;
        if (rep.note && npcName) events.push(`Reputação com ${npcName}: ${rep.note} (${plot.reputation[npcId] >= 0 ? '+' : ''}${plot.reputation[npcId]}).`);
        // Confiança alta pode destravar camada extra
        if (plot.reputation[npcId] >= 2) {
          const extra = revealNextClue(plot.clues, npcId);
          plot.clues = extra.clues;
          if (extra.revealedText && extra.subject) {
            events.push(`Confiança alta destravou pista (${extra.layerNum}/${extra.total}) — ${extra.subject}: ${extra.revealedText}`);
            plot.journal = appendJournal(plot.journal, `${extra.subject} [${extra.layerNum}/${extra.total}]: ${extra.revealedText}`);
          }
        }
      }
    } else if (roll.outcome === 'sucesso_parcial') {
      actDelta += 1;
      const clk = bumpClock(plot.clocks, 'danger', 1);
      plot.clocks = clk.clocks;
      if (plot.clues.every((c) => c.revealed === 0)) {
        const firstClue = revealNextClue(plot.clues, npcId);
        plot.clues = firstClue.clues;
        if (firstClue.revealedText && firstClue.subject) {
          events.push(`Indício inicial (${firstClue.layerNum}/${firstClue.total}) — ${firstClue.subject}: ${firstClue.revealedText}`);
          plot.journal = appendJournal(plot.journal, `${firstClue.subject} [${firstClue.layerNum}/${firstClue.total}]: ${firstClue.revealedText}`);
        }
      }
      if (clk.triggered) {
        const comp = table.complicacoes[hashPick(`${seed}-${turn}-comp`, table.complicacoes.length)];
        const picked = table.ameacas[hashPick(`${seed}-${turn}-thr`, table.ameacas.length)];
        plot.threat = { name: picked.name, hp: picked.hp, maxHp: picked.hp };
        events.push(`Relógio "${clk.triggered.label}" completou! ${comp} Nova ameaça: ${picked.name} (${picked.hp} HP).`);
        plot.journal = appendJournal(plot.journal, `Complicação: ${picked.name} surgiu em ${plot.location}.`);
      }
    } else if (roll.outcome === 'falha') {
      const clk = bumpClock(plot.clocks, 'danger', 1);
      plot.clocks = clk.clocks;
      if (npcId && (isSocial || lower.includes('pression'))) {
        const rep = adjustReputation(plot.reputation, plot.relations, npcId, -1);
        plot.reputation = rep.reputation;
        if (rep.note && npcName) events.push(`Reputação com ${npcName}: ${rep.note} (${plot.reputation[npcId]}).`);
      }
      if (clk.triggered) {
        const comp = table.complicacoes[hashPick(`${seed}-${turn}-comp`, table.complicacoes.length)];
        const picked = table.ameacas[hashPick(`${seed}-${turn}-thr`, table.ameacas.length)];
        plot.threat = { name: picked.name, hp: picked.hp, maxHp: picked.hp };
        events.push(`Relógio "${clk.triggered.label}" completou! ${comp} Nova ameaça: ${picked.name} (${picked.hp} HP).`);
        plot.journal = appendJournal(plot.journal, `Complicação: ${picked.name} surgiu em ${plot.location}.`);
      }
    } else {
      const clk = bumpClock(plot.clocks, 'danger', 2);
      plot.clocks = clk.clocks;
      if (npcId) {
        const rep = adjustReputation(plot.reputation, plot.relations, npcId, -1);
        plot.reputation = rep.reputation;
      }
      if (clk.triggered) {
        const comp = table.complicacoes[hashPick(`${seed}-${turn}-comp`, table.complicacoes.length)];
        const picked = table.ameacas[hashPick(`${seed}-${turn}-thr`, table.ameacas.length)];
        plot.threat = { name: picked.name, hp: picked.hp, maxHp: picked.hp };
        events.push(`Relógio "${clk.triggered.label}" estorou! ${comp} Nova ameaça: ${picked.name} (${picked.hp} HP).`);
        plot.journal = appendJournal(plot.journal, `Complicação grave: ${picked.name} surgiu em ${plot.location}.`);
      }
    }
  }

  // Checa se o relógio de perigo completou durante o combate
  if (plot.threat) {
    const dangerClock = plot.clocks.find((c) => c.kind === 'danger');
    if (dangerClock && dangerClock.filled === 0 && (roll.outcome === 'falha' || roll.outcome === 'falha_critica' || roll.outcome === 'sucesso_parcial')) {
      // Já foi resetado por bumpClock se tiver estourado; só sinaliza se houve estouro
    }
  }

  // Checa gancho pessoal do jogador
  const hookIdx = plot.hooks.findIndex((h) => h.playerId === actor.id && !h.done);
  if (hookIdx >= 0 && (roll.outcome === 'critico' || (roll.outcome === 'sucesso' && npcId && plot.hooks[hookIdx].npcId === npcId))) {
    plot.hooks[hookIdx].done = true;
    events.push(`Gancho pessoal de ${actor.name} concluído!`);
    plot.journal = appendJournal(plot.journal, `${actor.name} avançou seu objetivo pessoal.`);
  }

  // Avanço de Ato
  if (actDelta > 0 && plot.actIndex < plot.acts.length) {
    const act = plot.acts[plot.actIndex];
    act.progress = Math.min(act.need, act.progress + actDelta);
    if (act.progress >= act.need) {
      if (plot.actIndex < plot.acts.length - 1) {
        plot.actIndex += 1;
        const nextAct = plot.acts[plot.actIndex];
        const draw = drawStoryCard(plot, lore, `${seed}-${turn}-act-${plot.actIndex}`);
        plot.currentCard = draw.card;
        plot.drawnCardIds = draw.drawnIds;
        plot.rumor = table.rumores[hashPick(`${seed}-${turn}-rum`, table.rumores.length)];
        events.push(`A história avança para ${nextAct.title}: ${nextAct.goal}`);
        plot.journal = appendJournal(plot.journal, `Início do ${nextAct.title}.`);

        // Clímax introduz ameaça principal caso não exista perigo ativo
        if (plot.actIndex === 2 && !plot.threat) {
          const climax: Threat = { name: table.climaxThreat.name, hp: table.climaxThreat.hp, maxHp: table.climaxThreat.hp };
          plot.threat = climax;
          events.push(`Clímax iniciado! Surge a ameaça principal: ${climax.name} (${climax.hp} HP).`);
          plot.journal = appendJournal(plot.journal, `Ameaça do clímax: ${climax.name}.`);
        }
      } else {
        plot.ended = 'vitoria';
        events.push('Desfecho alcançado! O grupo conduziu a crônica até a conclusão.');
        plot.journal = appendJournal(plot.journal, 'Crônica concluída: vitória do grupo.');
        if (lore?.canonicalStory) {
          plot.realStoryRevealed = true;
          events.push('A história real do livro foi destravada! Confira o comparativo e ouça o Mestre contar o original.');
        }
      }
    }
  }

  // Derrota se todos caírem
  if (players.length > 0 && players.every((p) => p.hp <= 0)) {
    plot.ended = 'derrota';
    events.push('Todos os heróis caíram. A crônica chega a um final sombrio.');
    plot.journal = appendJournal(plot.journal, 'Crônica encerrada: grupo derrotado.');
    if (lore?.canonicalStory) {
      plot.realStoryRevealed = true;
      events.push('A história real do livro foi destravada para comparação.');
    }
  }

  return { plot, events, bonusChanges };
}

export function buildSuggestedChoices(state: GameState, actor?: PlayerCharacter | null): SuggestedChoice[] {
  const plot = state.plot;
  if (!plot) return [];
  const loc = plot.location;
  const neighbors = plot.links[loc] ?? [];
  const nextLoc = neighbors[0];
  const npc = state.lore?.npcs[hashPick(`${state.turn}-${loc}`, state.lore.npcs.length)];
  const hook = actor ? plot.hooks.find((h) => h.playerId === actor.id && !h.done) : null;

  if (plot.threat) {
    return [
      {
        id: 'ch-attack',
        label: `Atacar ${plot.threat.name}`,
        action: `Atacar ${plot.threat.name} com determinação`,
        attribute: 'forca',
        tag: 'Combate',
      },
      {
        id: 'ch-breach',
        label: 'Procurar ponto fraco',
        action: `Observar e explorar a brecha de ${plot.threat.name}`,
        attribute: 'mente',
        tag: 'Tático',
      },
      {
        id: 'ch-dodge',
        label: 'Manobrar e proteger',
        action: `Desviar do ataque de ${plot.threat.name} e abrir espaço para o grupo`,
        attribute: 'agilidade',
        tag: 'Defesa',
      },
      {
        id: 'ch-flee',
        label: nextLoc ? `Recuar para ${nextLoc}` : 'Recuar para posição segura',
        action: nextLoc ? `Fugir do perigo e recuar para ${nextLoc}` : 'Recuar e despistar a ameaça',
        attribute: 'agilidade',
        tag: 'Fuga',
      },
    ];
  }

  const choices: SuggestedChoice[] = [
    {
      id: 'ch-inv',
      label: `Investigar ${loc}`,
      action: plot.currentCard
        ? `Examinar os indícios de "${plot.currentCard.title}" em ${loc}`
        : `Investigar pistas escondidas em ${loc}`,
      attribute: 'mente',
      tag: 'Pista',
    },
    {
      id: 'ch-npc',
      label: npc ? `Abordar ${npc.name}` : 'Buscar testemunhas',
      action: npc
        ? `Conversar com ${npc.name} para conquistar confiança e saber o que esconde`
        : `Procurar alguém por perto e negociar informações em ${loc}`,
      attribute: 'presenca',
      tag: 'Social',
    },
    {
      id: 'ch-challenge',
      label: hook ? 'Seguir objetivo pessoal' : 'Enfrentar o desafio',
      action: hook
        ? hook.goal
        : state.pendingChallenge?.reason ?? `Agir com firmeza diante da tensão em ${loc}`,
      attribute: state.pendingChallenge?.attribute ?? 'forca',
      tag: hook ? 'Pessoal' : 'Cena',
    },
  ];

  if (nextLoc) {
    choices.push({
      id: 'ch-move',
      label: `Ir para ${nextLoc}`,
      action: `Ir para ${nextLoc} observando o caminho`,
      attribute: 'agilidade',
      tag: 'Mapa',
    });
  }

  return choices.slice(0, 4);
}

export function applyPlotEdit(state: GameState, edit: PlotEdit): GameState {
  const base = ensurePlotState(state);
  const plot: PlotState = {
    ...base.plot!,
    acts: base.plot!.acts.map((a) => ({ ...a })),
    clocks: base.plot!.clocks.map((c) => ({ ...c })),
    clues: base.plot!.clues.map((c) => ({ ...c })),
    reputation: { ...base.plot!.reputation },
    hooks: base.plot!.hooks.map((h) => ({ ...h })),
    journal: [...base.plot!.journal],
    threat: base.plot!.threat ? { ...base.plot!.threat } : null,
  };
  let log = base.log;
  let worldFacts = base.worldFacts ?? [];

  switch (edit.t) {
    case 'clock': {
      plot.clocks = plot.clocks.map((c) =>
        c.id === edit.id ? { ...c, filled: clamp(c.filled + edit.delta, 0, c.segments) } : c,
      );
      break;
    }
    case 'clock_add': {
      const label = edit.label.trim().slice(0, 40);
      if (!label) return base;
      const segments = clamp(Math.round(edit.segments || 4), 2, 10);
      plot.clocks.push({
        id: `clk-${Date.now().toString(36)}`,
        label,
        segments,
        filled: 0,
        kind: edit.kind,
      });
      break;
    }
    case 'clue': {
      const target = plot.clues.find((c) => c.id === edit.id);
      if (!target || target.revealed >= target.layers.length) return base;
      target.revealed += 1;
      const msg = `Pista revelada (${target.revealed}/${target.layers.length}) — ${target.subject}: ${target.layers[target.revealed - 1]}`;
      plot.journal = appendJournal(plot.journal, msg);
      log = [...log, { turn: base.turn, actor: 'Mestre', kind: 'plot', text: msg }];
      break;
    }
    case 'fact': {
      const text = edit.text.trim().slice(0, 200);
      if (!text) return base;
      if (!worldFacts.includes(text)) worldFacts = [...worldFacts, text].slice(-18);
      plot.journal = appendJournal(plot.journal, text);
      log = [...log, { turn: base.turn, actor: 'Mestre', kind: 'plot', text: `Fato registrado: ${text}` }];
      break;
    }
    case 'narrate': {
      const text = edit.text.trim().slice(0, 600);
      if (!text) return base;
      log = [...log, { turn: base.turn, actor: 'Mestre', kind: 'master', text }];
      break;
    }
    case 'threat': {
      const name = edit.name.trim().slice(0, 50);
      if (!name) return base;
      const maxHp = clamp(Math.round(edit.hp || 6), 1, 40);
      plot.threat = { name, hp: maxHp, maxHp };
      log = [...log, { turn: base.turn, actor: 'Mestre', kind: 'plot', text: `Nova ameaça em cena: ${name} (${maxHp} HP).` }];
      break;
    }
    case 'threat_hp': {
      if (!plot.threat) return base;
      plot.threat.hp = clamp(plot.threat.hp + edit.delta, 0, plot.threat.maxHp);
      if (plot.threat.hp <= 0) {
        const defeated = plot.threat.name;
        plot.threat = null;
        plot.journal = appendJournal(plot.journal, `Perigo superado: ${defeated}.`);
        log = [...log, { turn: base.turn, actor: 'Mestre', kind: 'plot', text: `${defeated} foi derrotado!` }];
      }
      break;
    }
    case 'threat_clear': {
      if (!plot.threat) return base;
      plot.threat = null;
      log = [...log, { turn: base.turn, actor: 'Mestre', kind: 'plot', text: 'A ameaça se retirou da cena.' }];
      break;
    }
    case 'location': {
      const name = edit.name.trim().slice(0, 60);
      if (!name) return base;
      plot.location = name;
      if (!plot.links[name]) {
        const existing = Object.keys(plot.links);
        plot.links = { ...plot.links, [name]: existing.slice(0, 2) };
      }
      log = [...log, { turn: base.turn, actor: 'Mestre', kind: 'plot', text: `O grupo agora está em ${name}.` }];
      break;
    }
    case 'reputation': {
      const cur = plot.reputation[edit.npcId] ?? 0;
      plot.reputation[edit.npcId] = clamp(cur + edit.delta, -2, 3);
      break;
    }
    case 'hook_toggle': {
      const h = plot.hooks.find((item) => item.playerId === edit.playerId);
      if (h) h.done = !h.done;
      break;
    }
    case 'draw_card': {
      const draw = drawStoryCard(plot, base.lore, `${base.seed}-${base.turn}-draw-${Date.now()}`);
      plot.currentCard = draw.card;
      plot.drawnCardIds = draw.drawnIds;
      log = [
        ...log,
        {
          turn: base.turn,
          actor: 'Mestre',
          kind: 'plot',
          text: `Carta de cena: ${draw.card.title} — ${draw.card.prompt}`,
        },
      ];
      break;
    }
    case 'reveal_book': {
      plot.realStoryRevealed = true;
      if (!plot.ended) plot.ended = 'vitoria';
      const reveal = buildBookRevealNarration({ ...base, plot });
      if (reveal) {
        log = [
          ...log,
          {
            turn: base.turn,
            actor: 'Mestre',
            kind: 'master',
            text: `O Mestre fecha o livro e revela a história original: ${reveal.bookSummary}`,
          },
        ];
        plot.journal = appendJournal(plot.journal, 'História real do livro revelada ao grupo.');
      }
      break;
    }
    case 'act_next': {
      if (plot.actIndex < plot.acts.length - 1) {
        plot.actIndex += 1;
        const nextAct = plot.acts[plot.actIndex];
        plot.ended = undefined;
        const draw = drawStoryCard(plot, base.lore, `${base.seed}-${base.turn}-manual-act-${plot.actIndex}`);
        plot.currentCard = draw.card;
        plot.drawnCardIds = draw.drawnIds;
        log = [...log, { turn: base.turn, actor: 'Mestre', kind: 'plot', text: `Avanço para ${nextAct.title}: ${nextAct.goal}` }];
      } else {
        plot.ended = 'vitoria';
        if (base.lore?.canonicalStory) plot.realStoryRevealed = true;
        log = [...log, { turn: base.turn, actor: 'Mestre', kind: 'plot', text: 'Desfecho da crônica declarado pelo Mestre!' }];
      }
      break;
    }
  }

  return { ...base, plot, log, worldFacts };
}

/** Teto progressivo de capítulos no Modo Descoberta (0 lidos): segura o final até a revelação. */
export function getBlindMaxChapter(lore: LorePack | null, actIndex: number): number | undefined {
  if (!lore?.blindMode) return undefined;
  const total = Math.max(1, lore.totalChapters);
  if (actIndex <= 0) return Math.max(1, Math.ceil(total * 0.25));
  if (actIndex === 1) return Math.max(1, Math.ceil(total * 0.55));
  if (actIndex === 2) return Math.max(1, Math.ceil(total * 0.85));
  return total > 1 ? total - 1 : 1;
}

/** Monta o comparativo final "O que aconteceu na mesa vs. História real do livro" + texto corrido para voz. */
export function buildBookRevealNarration(state: GameState): {
  rpgSummary: string;
  bookSummary: string;
  fullSpeech: string;
} | null {
  const canon = state.lore?.canonicalStory;
  if (!canon) return null;

  const title = state.lore?.title ?? 'a obra';
  const plot = state.plot;
  const isEn = state.lore?.language === 'en-US';
  const highlights = [
    ...(state.worldFacts ?? []),
    ...(plot?.journal ?? []),
  ]
    .filter((v, i, arr) => v && arr.indexOf(v) === i)
    .slice(-2);

  const outcomeLabel =
    plot?.ended === 'derrota'
      ? isEn
        ? 'a dark ending after the party fell'
        : 'um final sombrio após a queda do grupo'
      : isEn
        ? 'a hard-earned conclusion'
        : 'uma conclusão conquistada pelo grupo';

  const rpgSummary = isEn
    ? `Your table played ${state.turn} turn(s), reaching ${plot?.location ?? 'the final scene'} with ${outcomeLabel}.` +
      (highlights.length > 0 ? ` Key turns: ${highlights.join(' ')}` : '')
    : `Na sua mesa, o grupo jogou ${state.turn} turno(s) e chegou a ${plot?.location ?? 'o desfecho'} com ${outcomeLabel}.` +
      (highlights.length > 0 ? ` Marcos importantes: ${highlights.join(' ')}` : '');

  const chapterParts = canon.chapters.map((ch) => `${ch.title}: ${ch.summary}`);
  const bookSummary = [...chapterParts, isEn ? `Real ending: ${canon.realEnding}` : `Desfecho real do livro: ${canon.realEnding}`].join(' ');

  const fullSpeech = isEn
    ? `Now let us compare your version with the real story of ${title}. ${rpgSummary} In the original book, here is what really happened: ${bookSummary}`
    : `Agora vamos comparar a aventura de vocês com a história real de ${title}. ${rpgSummary} Na obra original, eis o que realmente aconteceu: ${bookSummary}`;

  return { rpgSummary, bookSummary, fullSpeech };
}

export function summarizePlotForNarrator(plot?: PlotState, lore?: LorePack | null): string {
  if (!plot) return '';
  const act = plot.acts[plot.actIndex];
  const danger = plot.clocks.find((c) => c.kind === 'danger');
  const parts = [
    act ? `${act.title} (${act.progress}/${act.need}) — ${act.goal}` : '',
    `Local atual: ${plot.location}.`,
    plot.threat ? `Ameaça ativa: ${plot.threat.name} (${plot.threat.hp}/${plot.threat.maxHp} HP).` : '',
    danger ? `Relógio ${danger.label}: ${danger.filled}/${danger.segments}.` : '',
    plot.currentCard ? `Carta de cena: ${plot.currentCard.title} (${plot.currentCard.prompt})` : '',
    lore?.title ? `Obra: ${lore.title}.` : '',
  ];
  return parts.filter(Boolean).join(' ');
}

export function buildSessionRecap(state: GameState): string | null {
  if (state.log.length <= 1 && state.turn <= 1) return null;
  const plot = state.plot;
  const title = state.lore?.title ?? 'Campanha Livre';
  const act = plot ? plot.acts[plot.actIndex] : null;
  const lastAction = [...state.log].reverse().find((e) => e.kind === 'action');
  const latestFact =
    (state.worldFacts && state.worldFacts.length > 0 ? state.worldFacts[state.worldFacts.length - 1] : null) ??
    (plot && plot.journal.length > 0 ? plot.journal[plot.journal.length - 1] : null);
  const danger = plot?.clocks.find((c) => c.kind === 'danger');

  const lines: string[] = [
    `Anteriormente em ${title} (Turno ${state.turn}):`,
    act ? `O grupo está no ${act.title}, em ${plot!.location}. Objetivo atual: ${act.goal}` : '',
    latestFact ? `Última descoberta relevante: ${latestFact}` : '',
    plot?.threat
      ? `Atenção imediata: ${plot.threat.name} ainda está ativo (${plot.threat.hp}/${plot.threat.maxHp} HP).`
      : danger && danger.filled > 0
        ? `A tensão cresce (${danger.label}: ${danger.filled}/${danger.segments}).`
        : '',
    lastAction
      ? `No último lance, ${lastAction.actor} tentou "${lastAction.action ?? 'agir'}".`
      : '',
  ];

  return lines.filter(Boolean).join(' ');
}
