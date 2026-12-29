import type { CanonicalChapterSummary, CanonicalStoryArc, LorePack, NPC, RuleProfileId } from '../../types';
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
  // Pronomes / tratamento
  'Você', 'Vocês', 'Voce', 'Voces', 'Nós', 'Vós', 'Mim', 'Comigo', 'Contigo', 'Conosco',
  'Consigo', 'Alguém', 'Alguem', 'Ninguém', 'Ninguem', 'Qualquer', 'Quaisquer', 'Ambos',
  'Ambas', 'Demais', 'Bastante', 'Vários', 'Varios', 'Várias', 'Varias',
  // Aberturas de fala / verbos / adjetivos / interjeições
  'Bom', 'Boa', 'Bons', 'Boas', 'Bem', 'Mal', 'Claro', 'Certo', 'Certa', 'Exato', 'Ótimo',
  'Otimo', 'Ótima', 'Otima', 'Pronto', 'Pronta', 'Calma', 'Olha', 'Olhe', 'Veja', 'Vejam',
  'Escuta', 'Escute', 'Espera', 'Espere', 'Pare', 'Vamos', 'Vai', 'Vou', 'Vem', 'Venha',
  'Fica', 'Fique', 'Deixa', 'Deixe', 'Preciso', 'Precisa', 'Precisamos', 'Depende', 'Acho',
  'Sei', 'Sabia', 'Sabe', 'Posso', 'Podemos', 'Quero', 'Quer', 'Queremos', 'Tenho', 'Tem',
  'Temos', 'Estou', 'Está', 'Estamos', 'Estão', 'Estava', 'Estavam', 'Fui', 'Fomos', 'Sou',
  'Somos', 'São', 'Seja', 'Sejam', 'Fale', 'Fala', 'Diga', 'Diz', 'Conte', 'Conta',
  'Desculpa', 'Desculpe', 'Perdão', 'Perdao', 'Obrigado', 'Obrigada', 'Parabéns', 'Parabens',
  'Socorro', 'Cuidado', 'Basta', 'Chega', 'Mentira', 'Impossível', 'Impossivel', 'Possível',
  'Possivel', 'Estranho', 'Estranha', 'Curioso', 'Curiosa', 'Sério', 'Serio', 'Novo', 'Nova',
  'Velho', 'Velha', 'Grande', 'Pequeno', 'Pequena', 'Forte', 'Livre', 'Cheio', 'Cheia',
  'Vazio', 'Vazia', 'Junto', 'Juntos', 'Sozinho', 'Sozinha', 'Aberto', 'Aberta', 'Fechado',
  'Fechada', 'Escuro', 'Escura', 'Frio', 'Fria', 'Quente', 'Errado', 'Errada', 'Fácil',
  'Facil', 'Difícil', 'Dificil', 'Rápido', 'Rapido', 'Devagar', 'Cedo', 'Somente', 'Acaso',
  'Aliás', 'Alias', 'Enfim', 'Afinal', 'Portanto', 'Contudo', 'Todavia', 'Entretanto',
  'Apesar', 'Durante', 'Segundo', 'Conforme', 'Diante', 'Perante', 'Contra', 'Salvo',
  'Exceto', 'Acima', 'Abaixo', 'Atrás', 'Atras', 'Adiante', 'Além', 'Alem', 'Aonde',
  'Donde', 'Cujo', 'Cuja', 'Pois', 'Jamais', 'Breve', 'Algo', 'Próprio', 'Proprio',
  'Própria', 'Propria', 'Único', 'Unico', 'Única', 'Unica', 'Dado', 'Dada', 'Visto',
  'Feito', 'Feita', 'Dito',
  // Substantivos comuns de cena / estrutura / objetos
  'Bancada', 'Teste', 'Mesa', 'Cadeira', 'Janela', 'Parede', 'Chão', 'Chao', 'Teto',
  'Corredor', 'Quarto', 'Cozinha', 'Escritório', 'Escritorio', 'Oficina', 'Laboratório',
  'Laboratorio', 'Hospital', 'Escola', 'Colégio', 'Colegio', 'Faculdade', 'Universidade',
  'Prédio', 'Predio', 'Apartamento', 'Loja', 'Mercado', 'Praça', 'Praca', 'Avenida',
  'Estrada', 'Ponte', 'Cais', 'Estacao', 'Vagão', 'Vagao', 'Plataforma', 'Pátio', 'Patio',
  'Salão', 'Salao', 'Porão', 'Porao', 'Subsolo', 'Cúpula', 'Cupula', 'Galeria', 'Cripta',
  'Masmorra', 'Bunker', 'Setor', 'Módulo', 'Modulo', 'Núcleo', 'Nucleo', 'Protocolo',
  'Horizonte', 'Relatório', 'Relatorio', 'Arquivo', 'Caderno', 'Diário', 'Diario',
  'Bilhete', 'Foto', 'Fotografia', 'Telefone', 'Celular', 'Computador', 'Tela', 'Caixa',
  'Bolsa', 'Mala', 'Casaco', 'Lanterna', 'Relógio', 'Relogio', 'Medalhão', 'Medalhao',
  'Amuleto', 'Pergaminho', 'Escudo', 'Adaga', 'Taverna', 'Armazém', 'Armazem', 'Navio',
  'Barca',
  // EN common sentence starters
  'The', 'And', 'But', 'When', 'Where', 'What', 'Who', 'Why', 'How', 'Then', 'After',
  'Before', 'Now', 'Here', 'There', 'This', 'That', 'These', 'Those', 'They', 'Them',
  'She', 'Her', 'His', 'Him', 'Our', 'Your', 'From', 'With', 'Into', 'Over', 'Under',
  'Chapter', 'Part', 'Prologue', 'Epilogue', 'Page', 'Yes', 'Not', 'All', 'Some', 'One',
  'Two', 'Three', 'Just', 'Only', 'Still', 'Never', 'Always', 'Maybe', 'While', 'During',
]);

const NAME_WHITELIST_CEDILLA = new Set(['Gonçalo', 'Lourenço', 'Conceição', 'Assunção', 'Graça', 'Esperança']);
const NAME_WHITELIST_SUFFIX = new Set([
  'Clemente', 'Conceição', 'Assunção', 'Fernando', 'Armando', 'Orlando', 'Rolando',
  'Bernardo', 'Maria', 'Valéria',
]);

const ITEM_TERMS = [
  'chave', 'carta', 'diário', 'diario', 'mapa', 'lanterna', 'espada', 'adaga', 'anel',
  'amuleto', 'coroa', 'medalhão', 'medalhao', 'frasco', 'poção', 'pocao', 'grimório',
  'grimorio', 'revólver', 'revolver', 'bilhete', 'relógio', 'relogio', 'selo', 'pergaminho',
  'fotografia', 'foto', 'bússola', 'bussola', 'livro', 'caderno', 'caixa', 'colar',
  'lâmina', 'lamina', 'escudo', 'tocha', 'máscara', 'mascara', 'chave mestra', 'cálice',
];

const LOCATION_CUES = [
  'bancada', 'oficina', 'escritório', 'escritorio', 'sala', 'quarto', 'cozinha',
  'apartamento', 'prédio', 'predio', 'casa', 'loja', 'café', 'cafe', 'bar', 'restaurante',
  'estúdio', 'estudio', 'galpão', 'galpao', 'garagem', 'clínica', 'clinica', 'delegacia',
  'universidade', 'faculdade', 'colégio', 'colegio', 'auditório', 'auditorio', 'arquivo',
  'armazém', 'armazem', 'subestação', 'subestacao', 'bunker', 'cúpula', 'cupula',
  'castelo', 'mansão', 'mansao', 'floresta', 'estação', 'estacao', 'porto', 'templo',
  'farol', 'taverna', 'biblioteca', 'torre', 'catedral', 'ruínas', 'ruinas', 'caverna',
  'praça', 'praca', 'hospital', 'escola', 'salão', 'salao', 'porão', 'porao',
  'cais', 'ponte', 'vila', 'aldeia', 'deserto', 'palácio', 'palacio', 'cripta', 'laboratório',
  'laboratorio', 'hotel', 'vagão', 'vagao', 'convés', 'conves', 'jardim', 'subsolo', 'corredor',
];

const FANTASY_CUE_RE = /\b(reino|castelo|espada|magia|drag[ãa]o|cidadela|masmorra|coroa)\b/i;

const FALLBACK_LOCATIONS: Record<RuleProfileId, string[]> = {
  d20_light: ['Ambiente Principal', 'Corredor Lateral', 'Área Reservada'],
  narrative_2d6: ['Pátio Interno', 'Corredor Silencioso', 'Café da Esquina'],
  investigation: ['Arquivo Fechado', 'Corredor das Sombras', 'Sala do Relógio'],
};

const MEDIEVAL_FALLBACK_LOCATIONS = ['Pátio da Cidadela', 'Estrada Antiga', 'Salão das Bandeiras'];

const FALLBACK_ITEMS: Record<RuleProfileId, string[]> = {
  d20_light: ['Selo do Reino', 'Pergaminho Antigo', 'Chave de Bronze', 'Frasco Rubro'],
  narrative_2d6: ['Carta Rasgada', 'Fotografia Desbotada', 'Chave Pequena', 'Caderno de Notas'],
  investigation: ['Diário Manchado', 'Chave de Latão', 'Bilhete Cifrado', 'Lente Quebrada'],
};

const SPEECH_VERBS =
  'disse|perguntou|respondeu|sussurrou|explicou|gritou|alertou|pediu|contou|insistiu|murmurou|falou|afirmou|retrucou';
const ACTION_VERBS =
  'abriu|olhou|pegou|entrou|saiu|examinou|encontrou|descobriu|aguardava|segurava|percebeu|revisava|ergueu|sorriu|acenou|chamou|correu|parou|apontou';

const PLACE_PREFIX_RE =
  /\b(?:porto|castelo|mans[ãa]o|floresta|esta[çc][ãa]o|templo|farol|taverna|biblioteca|torre|cidade|vila|ilha|pal[áa]cio|cripta|hotel|catedral|navio|rua|avenida|pra[çc]a|sal[ãa]o|p[áa]tio|bunker|c[úu]pula)\s+(?:de|da|do|das|dos)?\s*$/i;

function normalizeCap(word: string): string {
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function isNonNameWord(word: string): boolean {
  if (STOPWORDS.has(word) || STOPWORDS.has(normalizeCap(word))) return true;
  if (NAME_WHITELIST_SUFFIX.has(word)) return false;
  if (/mente$/i.test(word)) return true;
  if (/(?:ç[ãa]o|ç[õo]es|s[ãa]o|s[õo]es|dade|dades|mento|mentos|agem|agens|[êe]ncia|[âa]ncia|ismo)$/i.test(word)) {
    return true;
  }
  if (/(?:ando|endo|indo|aram|eram|iram|avam|iam|emos|amos|imos|aria|eria|iria|asse|esse|isse|arem|erem|irem)$/i.test(word)) {
    return true;
  }
  if (word.includes('ç') && !NAME_WHITELIST_CEDILLA.has(word)) return true;
  return false;
}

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

interface CandidateStats {
  name: string;
  compoundCount: number;
  speechOrActionCount: number;
  midCount: number;
  startCount: number;
  score: number;
}

function isSentenceStart(text: string, index: number): boolean {
  let i = index - 1;
  while (i >= 0 && (text[i] === ' ' || text[i] === '\t')) i--;
  if (i < 0) return true;
  return /[\n\r.!?…:;—–\-"“”'‘«([]/.test(text[i]);
}

function extractNpcs(text: string, tone: string): NPC[] {
  // Mapa de frequência minúscula para distinguir vocabulário comum de nomes próprios
  const lowerFreq = new Map<string, number>();
  const lowerRe = /\b([a-zà-ý]{3,20})\b/g;
  let lm: RegExpExecArray | null;
  while ((lm = lowerRe.exec(text)) !== null) {
    const w = lm[1];
    lowerFreq.set(w, (lowerFreq.get(w) ?? 0) + 1);
  }

  const statsMap = new Map<string, CandidateStats>();
  const ensureStats = (name: string): CandidateStats => {
    let s = statsMap.get(name);
    if (!s) {
      s = { name, compoundCount: 0, speechOrActionCount: 0, midCount: 0, startCount: 0, score: 0 };
      statsMap.set(name, s);
    }
    return s;
  };

  const beforeSpeechRe = new RegExp(`(?:${SPEECH_VERBS})\\s+$`, 'i');
  const afterSpeechOrActionRe = new RegExp(`^\\s+(?:${SPEECH_VERBS}|${ACTION_VERBS})\\b`, 'i');
  const nameRe = /\b([A-ZÀ-Ý][a-zà-ý]{2,18})(?:\s+([A-ZÀ-Ý][a-zà-ý]{2,18}))?\b/g;

  let m: RegExpExecArray | null;
  while ((m = nameRe.exec(text)) !== null) {
    const first = m[1];
    const second = m[2];
    if (isNonNameWord(first)) continue;

    // Ignorar se precedido diretamente por prefixo de lugar/embarcação
    const prev25 = text.slice(Math.max(0, m.index - 28), m.index);
    if (PLACE_PREFIX_RE.test(prev25)) continue;

    const validSecond = Boolean(second && !isNonNameWord(second));
    const candidate = validSecond ? `${first} ${second}` : first;
    if (candidate.length < 3) continue;

    const st = ensureStats(candidate);
    const isStart = isSentenceStart(text, m.index);
    const prevChunk = text.slice(Math.max(0, m.index - 24), m.index);
    const nextChunk = text.slice(m.index + candidate.length, Math.min(text.length, m.index + candidate.length + 24));

    const isVocative = /,\s*$/.test(prevChunk) && /^[.!?,;—–\s\n]/.test(nextChunk);
    const hasSpeechOrAction =
      beforeSpeechRe.test(prevChunk) || afterSpeechOrActionRe.test(nextChunk) || isVocative;

    if (validSecond) {
      st.compoundCount += 1;
      st.score += 4;
    }
    if (hasSpeechOrAction) {
      st.speechOrActionCount += 1;
      st.score += 3;
    }
    if (!isStart) {
      st.midCount += 1;
      st.score += 2;
    } else {
      st.startCount += 1;
      st.score += 1;
    }
  }

  // Filtragem estrita contra falsos positivos em início de frase/diálogo
  const accepted: CandidateStats[] = [];
  for (const st of statsMap.values()) {
    const firstWordLower = st.name.split(' ')[0].toLowerCase();
    const lowerCount = lowerFreq.get(firstWordLower) ?? 0;
    const isValid =
      st.compoundCount > 0 ||
      st.speechOrActionCount > 0 ||
      (st.midCount >= 1 && st.midCount + st.startCount >= 2 && st.midCount >= lowerCount) ||
      (st.startCount >= 3 && lowerCount === 0);
    if (isValid) accepted.push(st);
  }

  accepted.sort((a, b) => b.score - a.score || (b.compoundCount - a.compoundCount));

  const picked: string[] = [];
  for (const st of accepted) {
    const firstWord = st.name.split(' ')[0];
    if (
      picked.some(
        (p) =>
          p === st.name ||
          p.startsWith(firstWord + ' ') ||
          (st.name.includes(' ') && p === firstWord),
      )
    ) {
      continue;
    }
    picked.push(st.name);
    if (picked.length >= 6) break;
  }

  const sentences = splitSentences(text);
  const stripLeadPunct = (s: string) => s.replace(/^[—–\-"“”\s]+/, '').trim();
  const npcs: NPC[] = picked.map((name, idx) => {
    const mentions = sentences.filter((s) => s.includes(name));
    const goalSnippet = mentions[0]
      ? truncate(stripLeadPunct(mentions[0]), 110)
      : `Envolvido diretamente nos acontecimentos atuais (${tone.toLowerCase()}).`;
    const secretSnippet = mentions[1]
      ? `Indício nos registros: "${truncate(stripLeadPunct(mentions[1]), 110)}"`
      : `Esconde um detalhe decisivo sobre os próximos passos de ${name}.`;
    return {
      id: `npc-${idx + 1}`,
      name,
      goal: goalSnippet,
      secret: secretSnippet,
    };
  });

  // Só usa NPCs genéricos se realmente nenhum personagem real foi identificado
  if (npcs.length === 0) {
    return [
      { id: 'npc-f1', name: 'O Guardião', goal: 'Protege o acesso às áreas restritas da história.', secret: 'Sabe mais sobre a origem do conflito do que revela.' },
      { id: 'npc-f2', name: 'A Testemunha', goal: 'Deseja sair ilesa antes que a verdade venha à tona.', secret: 'Guardou uma mensagem crucial no último encontro.' },
    ];
  }

  return npcs.slice(0, 6);
}

function extractLocations(text: string, suggested: RuleProfileId): string[] {
  const found: string[] = [];
  const lower = text.toLowerCase();

  // Expressões explícitas como "castelo de X", "estação Aurora", "bancada da oficina"
  const placeRe =
    /\b(?:castelo|mans[ãa]o|floresta|esta[çc][ãa]o|porto|templo|farol|taverna|biblioteca|torre|cidade|vila|ilha|pal[áa]cio|cripta|hotel|catedral|bancada|oficina|escrit[óo]rio|garagem|delegacia|cl[íi]nica|universidade|faculdade|col[ée]gio|audit[óo]rio|subesta[çc][ãa]o)\s+(?:de|da|do|das|dos)?\s*([A-ZÀ-Ý][a-zà-ý]+(?:\s+[A-ZÀ-Ý][a-zà-ý]+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = placeRe.exec(text)) !== null) {
    const phrase = m[0].replace(/\s+/g, ' ').trim();
    const label = phrase.charAt(0).toUpperCase() + phrase.slice(1);
    if (!found.some((f) => f.toLowerCase() === label.toLowerCase())) found.push(label);
    if (found.length >= 5) break;
  }

  if (found.length < 4) {
    for (const cue of LOCATION_CUES) {
      const cueRe = new RegExp(`\\b${cue}\\b`, 'i');
      if (cueRe.test(lower)) {
        const label = cue.charAt(0).toUpperCase() + cue.slice(1);
        if (!found.some((f) => f.toLowerCase().includes(cue))) found.push(label);
      }
      if (found.length >= 5) break;
    }
  }

  const fallbacks =
    suggested === 'd20_light' && FANTASY_CUE_RE.test(text)
      ? MEDIEVAL_FALLBACK_LOCATIONS
      : FALLBACK_LOCATIONS[suggested];

  for (const fb of fallbacks) {
    if (found.length >= 3) break;
    if (!found.some((f) => f.toLowerCase() === fb.toLowerCase())) found.push(fb);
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

/** Detecta idioma predominante da obra (PT-BR ou Inglês) para configurar a voz automática. */
export function detectStoryLanguage(text: string): 'pt-BR' | 'en-US' {
  const tokens = text.toLowerCase().match(/[a-zà-ý]+/g) ?? [];
  const enWords = new Set(['the', 'and', 'that', 'with', 'from', 'have', 'this', 'they', 'were', 'their', 'would', 'into', 'was', 'his', 'her']);
  const ptWords = new Set(['que', 'não', 'nao', 'para', 'uma', 'com', 'por', 'mais', 'como', 'mas', 'dos', 'das', 'está', 'esta', 'foi', 'seu', 'sua']);
  let en = 0;
  let pt = 0;
  for (const t of tokens) {
    if (enWords.has(t)) en++;
    if (ptWords.has(t)) pt++;
  }
  if (en >= 4 && en > pt * 1.35) return 'en-US';
  return 'pt-BR';
}

function summarizeChapterText(text: string, maxLen = 240): string {
  const sentences = splitSentences(text);
  if (sentences.length === 0) return truncate(text, maxLen);
  const picked = sentences.slice(0, 2).join(' ');
  return truncate(picked, maxLen);
}

/** Monta o arco real da obra (capítulo a capítulo + desfecho) para revelação no final do Modo Descoberta. */
export function buildCanonicalStory(chapters: Chapter[]): CanonicalStoryArc {
  const n = chapters.length;
  if (n === 0) {
    return { overview: 'Sem texto disponível.', chapters: [], realEnding: 'Sem desfecho registrado.' };
  }

  let selectedIndices: number[] = [];
  if (n <= 8) {
    selectedIndices = chapters.map((_, i) => i);
  } else {
    const picked = new Set<number>([0, n - 1]);
    for (let k = 1; k <= 6; k++) {
      picked.add(Math.round((k * (n - 1)) / 7));
    }
    selectedIndices = Array.from(picked).sort((a, b) => a - b);
  }

  const summaries: CanonicalChapterSummary[] = selectedIndices.map((idx) => ({
    index: idx + 1,
    title: chapters[idx].title || `Capítulo ${idx + 1}`,
    summary: summarizeChapterText(chapters[idx].text, 240),
  }));

  const lastSentences = splitSentences(chapters[n - 1].text);
  const endingRaw =
    lastSentences.length >= 2
      ? lastSentences.slice(-3).join(' ')
      : lastSentences.join(' ') || chapters[n - 1].text;

  return {
    overview: summarizeChapterText(chapters[0].text, 260),
    chapters: summaries,
    realEnding: truncate(endingRaw, 340),
  };
}

/** Recalcula cenário, abertura e ganchos quando o usuário edita NPCs ou locais manualmente. */
export function rebuildLoreSummary(lore: LorePack, latestTitle?: string): LorePack {
  const mainNpc = lore.npcs[0]?.name ?? 'um contato local';
  const secondNpc = lore.npcs[1]?.name ?? 'uma figura desconhecida';
  const mainPlace = lore.locations[0] ?? 'o ponto central da história';
  const mainItem = lore.items[0] ?? 'uma pista decisiva';
  const chapterLabel = latestTitle ?? (lore.blindMode ? 'Cena Inicial' : `Cap. ${lore.chapterLimit}`);
  const snippet = lore.passages[0] ? ` “${truncate(lore.passages[0], 220)}”` : '';

  if (lore.blindMode) {
    const setting = `${lore.title} — ${lore.tone}. Modo Descoberta (nenhum capítulo lido): o Mestre conduz a história do zero como um RPG vivo — suas decisões podem mudar os acontecimentos, e no final o enredo real da obra será revelado.`;
    const openingScene =
      `Vocês entram na história desde a primeira cena, em ${mainPlace}.${snippet} ` +
      `Nada está escrito em pedra: ${mainNpc} está por perto, indícios sobre ${mainItem.toLowerCase()} acabam de surgir e os dados decidirão que rumo esta versão da trama vai tomar.`;
    const hooks = [
      `Abordar ${mainNpc} em ${mainPlace} para sentir o clima da cena`,
      `Examinar ${mainItem.toLowerCase()} e descobrir o que está acontecendo`,
      `Observar ${mainPlace} com cautela antes de escolher o primeiro passo`,
    ];
    return { ...lore, setting, openingScene, hooks };
  }

  const setting = `${lore.title} — ${lore.tone}. A campanha parte de "${chapterLabel}" (capítulos 1–${lore.chapterLimit} de ${lore.totalChapters}), com o grupo em torno de ${mainPlace}.`;
  const openingScene =
    `A mesa se abre em ${mainPlace}, logo após os eventos de "${chapterLabel}".${snippet} ` +
    `Sinais ligados a ${mainNpc} e rumores envolvendo ${mainItem.toLowerCase()} colocam o grupo diante de uma escolha imediata.`;
  const hooks = [
    `Procurar ${mainNpc} em ${mainPlace} para saber o que realmente aconteceu`,
    `Examinar ${mainItem.toLowerCase()} em busca de pistas sobre ${secondNpc}`,
    `Observar discretamente os arredores de ${mainPlace} antes de agir`,
  ];

  return {
    ...lore,
    setting,
    openingScene,
    hooks,
  };
}

export function extractLore(input: {
  title: string;
  sourceName?: string;
  chapters: Chapter[];
  chapterLimit: number;
}): LorePack {
  const totalChapters = input.chapters.length;
  const blindMode = input.chapterLimit <= 0;
  const safeLimit = blindMode ? 0 : Math.max(1, Math.min(input.chapterLimit, totalChapters || 1));

  // No Modo Descoberta (0 capítulos lidos), a prévia/NPCs iniciais vêm só do Cap. 1 (sem spoilers tardios),
  // enquanto o índice BM25 recebe todos os capítulos para liberação progressiva por Ato e o arco real fica guardado para o final.
  const previewChapters = blindMode ? input.chapters.slice(0, 1) : limitToChapter(input.chapters, safeLimit);
  const previewText = previewChapters.map((c) => `${c.title}\n${c.text}`).join('\n\n');
  const fullText = blindMode
    ? input.chapters.map((c) => `${c.title}\n${c.text}`).join('\n\n')
    : previewText;

  const suggestedRules = detectProfile(`${input.title}\n${previewText}`);
  const tone = detectTone(`${input.title}\n${previewText}`, suggestedRules);
  const npcs = extractNpcs(previewText, tone);
  const locations = extractLocations(`${input.title}\n${previewText}`, suggestedRules);
  const items = extractItems(previewText, suggestedRules);
  const passages = extractPassages(previewChapters);
  const chunks = blindMode ? buildStoryChunks(input.chapters) : buildStoryChunks(previewChapters);
  const language = detectStoryLanguage(`${input.title}\n${fullText}`);

  // Anti-spoiler estrito: em leitura parcial (1 <= safeLimit < totalChapters), canonicalStory fica ausente.
  const canonicalStory =
    blindMode || safeLimit >= totalChapters
      ? buildCanonicalStory(blindMode ? input.chapters : previewChapters)
      : undefined;

  const lastChapter = previewChapters[previewChapters.length - 1];
  const latestTitle = blindMode ? 'Cena Inicial' : lastChapter?.title || 'Início';

  const base: LorePack = {
    title: input.title,
    sourceName: input.sourceName,
    chapterLimit: safeLimit,
    totalChapters,
    setting: '',
    tone,
    openingScene: '',
    npcs,
    hooks: [],
    locations,
    items,
    passages,
    chunks,
    suggestedRules,
    blindMode,
    language,
    canonicalStory,
  };

  return rebuildLoreSummary(base, latestTitle);
}
