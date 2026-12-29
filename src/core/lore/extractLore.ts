import type { LorePack, NPC, RuleProfileId } from '../../types';
import { limitToChapter, type Chapter } from '../parser/cleanText';
import { detectProfile } from '../rules/profiles';
import { buildStoryChunks } from './storyRag';

const STOPWORDS = new Set([
  // PT-BR common sentence starters / articles / pronouns / adverbs / headers
  'Quando', 'Como', 'Mas', 'Porém', 'Porem', 'Então', 'Entao', 'Depois', 'Antes', 'Agora',
  'Hoje', 'Ontem', 'Amanhã', 'Amanha', 'Onde', 'Quem', 'Qual', 'Quais', 'Porque', 'Por',
  'Capítulo', 'Capitulo', 'Parte', 'Prólogo', 'Prologo', 'Epílogo', 'Epilogo', 'Introdução',
  'Introducao', 'Ato', 'Era', 'Foi', 'Não', 'Nao', 'Sim', 'Ele', 'Ela', 'Eles', 'Elas',
  'Isso', 'Isto', 'Esse', 'Essa', 'Este', 'Esta', 'Aquele', 'Aquela', 'Tudo', 'Nada',
  'Todos', 'Todas', 'Algum', 'Alguma', 'Nenhum', 'Nenhuma', 'Outro', 'Outra', 'Cada',
  'Uma', 'Uns', 'Umas', 'Para', 'Pelo', 'Pela', 'Pelos', 'Pelas', 'Com', 'Sem', 'Sob',
  'Sobre', 'Entre', 'Até', 'Ate', 'Após', 'Apos', 'Desde', 'Muito', 'Pouco', 'Ainda',
  'Mesmo', 'Talvez', 'Sempre', 'Nunca', 'Enquanto', 'Embora', 'Caso', 'Assim', 'Ali',
  'Aqui', 'Lá', 'Dentro', 'Fora', 'Perto', 'Longe', 'Logo', 'Apenas', 'Quase', 'Mais',
  'Menos', 'Melhor', 'Pior', 'Seu', 'Sua', 'Seus', 'Suas', 'Meu', 'Minha', 'Nosso',
  'Nossa', 'Dele', 'Dela', 'No', 'Na', 'Nos', 'Nas', 'Ao', 'Aos', 'Das', 'Dos', 'Em',
  'Se', 'Que', 'Há', 'Havia', 'Eram', 'Foram', 'Será', 'Sera', 'Seria', 'Pode', 'Podia',
  'Tinha', 'Tinham', 'Disse', 'Perguntou', 'Respondeu', 'Olhou', 'Viu', 'Ouviu', 'Sentiu',
  'Noite', 'Dia', 'Tarde', 'Manhã', 'Manha', 'Tempo', 'Hora', 'Ano', 'Anos', 'Mundo',
  'Vida', 'Morte', 'Sombra', 'Sombras', 'Luz', 'Fogo', 'Água', 'Agua', 'Vento', 'Chuva',
  'Voz', 'Vozes', 'Olhos', 'Rosto', 'Mão', 'Mãos', 'Porta', 'Chave', 'Sala', 'Casa',
  'Rua', 'Cidade', 'Reino', 'Castelo', 'Floresta', 'Mar', 'Ilha', 'Trem', 'Estação',
  'Farol', 'Porto', 'Templo', 'Torre', 'Mansão', 'Coroa', 'Espada', 'Livro', 'Carta',
  'Silêncio', 'Silencio', 'Medo', 'Sangue', 'Ferro', 'Ouro', 'Prata', 'Cinzas', 'Verdade',
  'Segredo', 'Pista', 'Mistério', 'Misterio', 'Fim', 'Início', 'Inicio', 'Primeira',
  'Primeiro', 'Segunda', 'Segundo', 'Terceira', 'Terceiro', 'Último', 'Ultimo', 'Última',
  'Senhor', 'Senhora', 'Doutor', 'Doutora', 'Capitão', 'Capitao', 'Mestre', 'Rei', 'Rainha',
  'Príncipe', 'Principe', 'Princesa', 'Padre', 'Inspetor', 'Detetive', 'Guarda',
  // EN common sentence starters
  'The', 'And', 'But', 'When', 'Where', 'What', 'Who', 'Why', 'How', 'Then', 'After',
  'Before', 'Now', 'Here', 'There', 'This', 'That', 'These', 'Those', 'They', 'Them',
  'She', 'Her', 'His', 'Him', 'Our', 'Your', 'From', 'With', 'Into', 'Over', 'Under',
  'Chapter', 'Part', 'Prologue', 'Epilogue', 'Page', 'Yes', 'Not', 'All', 'Some', 'One',
  'Two', 'Three', 'Just', 'Only', 'Still', 'Never', 'Always', 'Maybe', 'While', 'During',
]);

const ITEM_TERMS = [
  'chave', 'carta', 'diário', 'diario', 'mapa', 'lanterna', 'espada', 'adaga', 'anel',
  'amuleto', 'coroa', 'medalhão', 'medalhao', 'frasco', 'poção', 'pocao', 'grimório',
  'grimorio', 'revólver', 'revolver', 'bilhete', 'relógio', 'relogio', 'selo', 'pergaminho',
  'fotografia', 'foto', 'bússola', 'bussola', 'livro', 'caderno', 'caixa', 'colar',
  'lâmina', 'lamina', 'escudo', 'tocha', 'máscara', 'mascara', 'chave mestra', 'cálice',
];

const LOCATION_CUES = [
  'castelo', 'mansão', 'mansao', 'floresta', 'estação', 'estacao', 'porto', 'templo',
  'farol', 'taverna', 'biblioteca', 'torre', 'catedral', 'ruínas', 'ruinas', 'caverna',
  'praça', 'praca', 'hospital', 'escola', 'mansão', 'salão', 'salao', 'porão', 'porao',
  'cais', 'ponte', 'vila', 'aldeia', 'deserto', 'palácio', 'palacio', 'cripta', 'laboratório',
  'laboratorio', 'hotel', 'vagão', 'vagao', 'convés', 'conves', 'jardim', 'subsolo',
];

const FALLBACK_ITEMS: Record<RuleProfileId, string[]> = {
  d20_light: ['Selo do Reino', 'Pergaminho Antigo', 'Chave de Bronze', 'Frasco Rubro'],
  narrative_2d6: ['Carta Rasgada', 'Fotografia Desbotada', 'Chave Pequena', 'Caderno de Notas'],
  investigation: ['Diário Manchado', 'Chave de Latão', 'Bilhete Cifrado', 'Lente Quebrada'],
};

const FALLBACK_LOCATIONS: Record<RuleProfileId, string[]> = {
  d20_light: ['Pátio da Cidadela', 'Estrada Antiga', 'Salão das Bandeiras'],
  narrative_2d6: ['Pátio Interno', 'Corredor Silencioso', 'Café da Esquina'],
  investigation: ['Arquivo Fechado', 'Corredor das Sombras', 'Sala do Relógio'],
};

function detectTone(text: string, suggested: RuleProfileId): string {
  const lower = text.toLowerCase();
  const count = (words: string[]) => words.reduce((s, w) => s + (lower.split(w).length - 1), 0);
  const fantasy = count(['espada', 'magia', 'reino', 'dragão', 'dragao', 'feitiço', 'coroa', 'guerreiro', 'elfo']);
  const mystery = count(['crime', 'pista', 'assassinato', 'detetive', 'mistério', 'misterio', 'sangue', 'suspeito', 'sombra', 'farol']);
  const drama = count(['amor', 'coração', 'coracao', 'família', 'familia', 'abraço', 'escola', 'amizade', 'promessa', 'segredo']);
  const survival = count(['fome', 'frio', 'neve', 'naufrágio', 'deserto', 'bunker', 'vírus', 'virus', 'sobreviv']);

  const pairs: [string, number][] = [
    ['Fantasia & Aventura', fantasy],
    ['Mistério & Suspense', mystery],
    ['Drama & Romance', drama],
    ['Ficção & Sobrevivência', survival],
  ];
  pairs.sort((a, b) => b[1] - a[1]);
  if (pairs[0][1] > 0) return pairs[0][0];

  if (suggested === 'investigation') return 'Mistério & Suspense';
  if (suggested === 'narrative_2d6') return 'Drama & Romance';
  return 'Fantasia & Aventura';
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);
}

function truncate(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, '') + '…';
}

const SPEECH_VERB_RE = /\b(disse|perguntou|respondeu|sussurrou|explicou|gritou|alertou|pediu|contou|insistiu|murmurou|falou|afirmou|retrucou)\b/i;

function extractNpcs(text: string, tone: string): NPC[] {
  const counts = new Map<string, number>();
  // Nomes próprios capitalizados no corpo das frases
  const nameRe = /\b([A-ZÀ-Ý][a-zà-ý]{2,18})(?:\s+([A-ZÀ-Ý][a-zà-ý]{2,18}))?\b/g;

  let m: RegExpExecArray | null;
  while ((m = nameRe.exec(text)) !== null) {
    const first = m[1];
    const second = m[2];
    if (STOPWORDS.has(first)) continue;
    const candidate = second && !STOPWORDS.has(second) ? `${first} ${second}` : first;
    // Ignorar se aparece só como parte de palavra em maiúsculas ou nome muito genérico
    if (candidate.length < 3) continue;

    // Bônus de peso (+2) se o nome aparecer em diálogo ou perto de verbo de fala
    const lineStart = text.lastIndexOf('\n', m.index) + 1;
    const lineEndIdx = text.indexOf('\n', m.index);
    const line = text.slice(lineStart, lineEndIdx === -1 ? text.length : lineEndIdx);
    const windowText = text.slice(Math.max(0, m.index - 28), Math.min(text.length, m.index + candidate.length + 28));
    const isDialogue = /^[—–"“]/.test(line.trim()) || SPEECH_VERB_RE.test(windowText);
    const weight = isDialogue ? 3 : 1;

    counts.set(candidate, (counts.get(candidate) ?? 0) + weight);
  }

  // Unificar "Ana" com "Ana Silva" se o nome composto aparecer
  const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const picked: string[] = [];
  for (const [name, freq] of entries) {
    if (freq < 2 && picked.length >= 4) break;
    const firstWord = name.split(' ')[0];
    if (picked.some((p) => p === name || p.startsWith(firstWord + ' ') || (name.includes(' ') && p === firstWord))) {
      continue;
    }
    picked.push(name);
    if (picked.length >= 6) break;
  }

  const sentences = splitSentences(text);
  const npcs: NPC[] = picked.map((name, idx) => {
    const mentions = sentences.filter((s) => s.includes(name));
    const goalSnippet = mentions[0] ? truncate(mentions[0], 110) : `Envolvido diretamente nos acontecimentos atuais (${tone.toLowerCase()}).`;
    const secretSnippet =
      mentions[1]
        ? `Indício nos registros: "${truncate(mentions[1], 110)}"`
        : `Esconde um detalhe decisivo sobre os próximos passos de ${name}.`;
    return {
      id: `npc-${idx + 1}`,
      name,
      goal: goalSnippet,
      secret: secretSnippet,
    };
  });

  if (npcs.length < 3) {
    const fallbacks: NPC[] = [
      { id: 'npc-f1', name: 'O Guardião', goal: 'Protege o acesso às áreas restritas da história.', secret: 'Sabe mais sobre a origem do conflito do que revela.' },
      { id: 'npc-f2', name: 'A Testemunha', goal: 'Deseja sair ilesa antes que a verdade venha à tona.', secret: 'Guardou uma mensagem crucial no último encontro.' },
      { id: 'npc-f3', name: 'O Mensageiro', goal: 'Entregar uma ordem urgente antes do anoitecer.', secret: 'Foi pressionado a omitir um nome importante.' },
      { id: 'npc-f4', name: 'O Arquivista', goal: 'Manter os registros antigos intactos.', secret: 'Esconde a última página rasgada do relatório.' },
    ];
    for (const fb of fallbacks) {
      if (npcs.length >= 4) break;
      if (!npcs.some((n) => n.name === fb.name)) npcs.push(fb);
    }
  }

  return npcs.slice(0, 6);
}

function extractLocations(text: string, suggested: RuleProfileId): string[] {
  const found: string[] = [];
  const lower = text.toLowerCase();

  // Expressões explícitas como "castelo de X", "estação Aurora", "cidade de Y"
  const placeRe = /\b(?:castelo|mans[ãa]o|floresta|esta[çc][ãa]o|porto|templo|farol|taverna|biblioteca|torre|cidade|vila|ilha|pal[áa]cio|cripta|hotel|catedral)\s+(?:de|da|do|das|dos)?\s*([A-ZÀ-Ý][a-zà-ý]+(?:\s+[A-ZÀ-Ý][a-zà-ý]+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = placeRe.exec(text)) !== null) {
    const phrase = m[0].replace(/\s+/g, ' ').trim();
    const label = phrase.charAt(0).toUpperCase() + phrase.slice(1);
    if (!found.some((f) => f.toLowerCase() === label.toLowerCase())) found.push(label);
    if (found.length >= 5) break;
  }

  if (found.length < 4) {
    for (const cue of LOCATION_CUES) {
      if (lower.includes(cue)) {
        const label = cue.charAt(0).toUpperCase() + cue.slice(1);
        if (!found.some((f) => f.toLowerCase().includes(cue))) found.push(label);
      }
      if (found.length >= 5) break;
    }
  }

  for (const fb of FALLBACK_LOCATIONS[suggested]) {
    if (found.length >= 3) break;
    if (!found.includes(fb)) found.push(fb);
  }
  return found.slice(0, 5);
}

function extractItems(text: string, suggested: RuleProfileId): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const term of ITEM_TERMS) {
    const re = new RegExp(`\\b${term}\\b`, 'i');
    if (re.test(lower)) {
      const cap = term.charAt(0).toUpperCase() + term.slice(1);
      if (!found.includes(cap)) found.push(cap);
    }
    if (found.length >= 6) break;
  }
  for (const fb of FALLBACK_ITEMS[suggested]) {
    if (found.length >= 4) break;
    if (!found.includes(fb)) found.push(fb);
  }
  return found.slice(0, 6);
}

function extractPassages(allowed: Chapter[]): string[] {
  const pickFromChapter = (ch: Chapter) =>
    ch.text
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter((p) => p.length >= 80 && p.length <= 420)
      .map((p) => truncate(p, 300));

  const latest = allowed[allowed.length - 1];
  const opening = allowed[0];
  const selected: string[] = [];

  const addUnique = (items: string[], max: number) => {
    for (const it of items) {
      if (selected.length >= max) return;
      if (!selected.includes(it)) selected.push(it);
    }
  };

  if (latest) addUnique(pickFromChapter(latest).slice(0, 6), 6);
  if (opening && opening !== latest) addUnique(pickFromChapter(opening).slice(0, 4), 10);
  for (const ch of allowed) {
    addUnique(pickFromChapter(ch), 12);
    if (selected.length >= 12) break;
  }

  // Fallback se parágrafos eram curtos ou muito longos
  if (selected.length < 3) {
    const sentences = splitSentences(allowed.map((c) => c.text).join(' '));
    for (let i = 0; i < sentences.length && selected.length < 6; i += 2) {
      const chunk = truncate(sentences.slice(i, i + 2).join(' '), 280);
      if (chunk.length >= 40 && !selected.includes(chunk)) selected.push(chunk);
    }
  }
  return selected.slice(0, 12);
}

export function extractLore(input: {
  title: string;
  sourceName?: string;
  chapters: Chapter[];
  chapterLimit: number;
}): LorePack {
  const totalChapters = input.chapters.length;
  const safeLimit = Math.max(1, Math.min(input.chapterLimit, totalChapters || 1));
  // Anti-spoiler estrito: nada após safeLimit é lido ou analisado.
  const allowed = limitToChapter(input.chapters, safeLimit);
  const allowedText = allowed.map((c) => `${c.title}\n${c.text}`).join('\n\n');

  const suggestedRules = detectProfile(allowedText);
  const tone = detectTone(allowedText, suggestedRules);
  const npcs = extractNpcs(allowedText, tone);
  const locations = extractLocations(allowedText, suggestedRules);
  const items = extractItems(allowedText, suggestedRules);
  const passages = extractPassages(allowed);
  const chunks = buildStoryChunks(allowed);

  const lastChapter = allowed[allowed.length - 1];
  const latestTitle = lastChapter?.title || 'Início';
  const mainNpc = npcs[0]?.name ?? 'um contato local';
  const secondNpc = npcs[1]?.name ?? 'uma figura desconhecida';
  const mainPlace = locations[0] ?? 'o ponto central da história';
  const mainItem = items[0] ?? 'uma pista decisiva';

  const setting = `${input.title} — ${tone}. A campanha parte de "${latestTitle}" (capítulos 1–${safeLimit} de ${totalChapters}), com o grupo em torno de ${mainPlace}.`;

  const snippet = passages[0] ? ` “${truncate(passages[0], 220)}”` : '';
  const openingScene =
    `A mesa se abre em ${mainPlace}, logo após os eventos de "${latestTitle}".${snippet} ` +
    `Sinais ligados a ${mainNpc} e rumores envolvendo ${mainItem.toLowerCase()} colocam o grupo diante de uma escolha imediata.`;

  const hooks = [
    `Procurar ${mainNpc} em ${mainPlace} para saber o que realmente aconteceu`,
    `Examinar ${mainItem.toLowerCase()} em busca de pistas sobre ${secondNpc}`,
    `Observar discretamente os arredores de ${mainPlace} antes de agir`,
  ];

  return {
    title: input.title,
    sourceName: input.sourceName,
    chapterLimit: safeLimit,
    totalChapters,
    setting,
    tone,
    openingScene,
    npcs,
    hooks,
    locations,
    items,
    passages,
    chunks,
    suggestedRules,
  };
}
