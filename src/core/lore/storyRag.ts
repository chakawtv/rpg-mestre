import type { LorePack, StoryChunk } from '../../types';
import type { Chapter } from '../parser/cleanText';

const STOPWORDS = new Set([
  'que', 'com', 'para', 'por', 'uma', 'umas', 'uns', 'dos', 'das', 'nos', 'nas',
  'del', 'dele', 'dela', 'eles', 'elas', 'esse', 'essa', 'este', 'esta', 'isso',
  'isto', 'aquele', 'aquela', 'seu', 'sua', 'seus', 'suas', 'meu', 'minha', 'nosso',
  'nossa', 'mais', 'menos', 'muito', 'muita', 'pouco', 'sobre', 'entre', 'apos',
  'antes', 'depois', 'quando', 'onde', 'como', 'porque', 'mas', 'porem', 'entao',
  'ainda', 'mesmo', 'nao', 'sim', 'era', 'eram', 'foi', 'foram', 'ser', 'sao',
  'esta', 'estava', 'tinha', 'tinham', 'sem', 'sob', 'ate', 'pelo', 'pela', 'pelos',
  'pelas', 'num', 'numa', 'ao', 'aos', 'em', 'na', 'no', 'de', 'da', 'do', 'se',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'was', 'were', 'are', 'not',
  'but', 'had', 'has', 'have', 'into', 'over', 'under', 'then', 'when', 'where',
]);

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function tokenize(text: string): string[] {
  const norm = normalizeText(text);
  const raw = norm.match(/[a-z0-9]{3,}/g) ?? [];
  return raw.filter((tok) => !STOPWORDS.has(tok));
}

function truncateClean(text: string, maxLen = 420): string {
  const single = text.replace(/\s+/g, ' ').trim();
  if (single.length <= maxLen) return single;
  const cut = single.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 80 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, '') + '…';
}

function splitLongParagraph(text: string, target = 360): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= target + 80) return clean ? [clean] : [];
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  const out: string[] = [];
  let buf = '';
  for (const s of sentences) {
    if (buf && buf.length + s.length + 1 > target + 60) {
      out.push(buf.trim());
      buf = s;
    } else {
      buf = buf ? `${buf} ${s}` : s;
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out.map((b) => truncateClean(b, 420));
}

/** Constrói blocos indexáveis (160–420 chars) estritamente a partir dos capítulos permitidos. */
export function buildStoryChunks(allowedChapters: Chapter[], maxChunks = 72): StoryChunk[] {
  const perChapter: StoryChunk[][] = [];

  allowedChapters.forEach((chapter, chIdx) => {
    const rawParas = chapter.text
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter((p) => p.length > 0);

    const units: string[] = [];
    let buffer = '';
    for (const para of rawParas) {
      const parts = splitLongParagraph(para, 340);
      for (const part of parts) {
        if (buffer && buffer.length + part.length + 1 <= 380) {
          buffer = `${buffer} ${part}`;
        } else {
          if (buffer.length >= 60) units.push(buffer);
          buffer = part;
        }
      }
    }
    if (buffer.length >= 40) units.push(buffer);

    const list = units.map((text, idx) => ({
      id: `c${chIdx + 1}-${idx + 1}`,
      chapterIndex: chIdx + 1,
      chapterTitle: chapter.title,
      text: truncateClean(text, 420),
    }));
    perChapter.push(list);
  });

  const flat = perChapter.flat();
  if (flat.length <= maxChunks) return flat;

  // Preserva sempre o fim do último capítulo lido e distribui o restante entre os capítulos anteriores.
  const latest = perChapter[perChapter.length - 1] ?? [];
  const keepLatestCount = Math.min(latest.length, Math.max(12, Math.floor(maxChunks * 0.4)));
  const keptLatest = latest.slice(0, keepLatestCount);
  const remainingBudget = maxChunks - keptLatest.length;

  const earlier = flat.slice(0, flat.length - latest.length);
  const sampledEarlier: StoryChunk[] = [];
  if (earlier.length > 0 && remainingBudget > 0) {
    const step = earlier.length / remainingBudget;
    for (let i = 0; i < remainingBudget && i < earlier.length; i++) {
      sampledEarlier.push(earlier[Math.floor(i * step)]);
    }
  }
  return [...sampledEarlier, ...keptLatest].slice(0, maxChunks);
}

/** Busca BM25 local (zero custo) nos trechos permitidos pelo filtro anti-spoiler (ou teto progressivo por Ato). */
export function retrieveRelevantChunks(
  lore: LorePack | null,
  query: string,
  topK = 3,
  maxChapterIndex?: number,
): StoryChunk[] {
  if (!lore || topK <= 0) return [];

  const fullSource: StoryChunk[] =
    lore.chunks && lore.chunks.length > 0
      ? lore.chunks
      : lore.passages.map((text, i) => ({
          id: `legacy-${i + 1}`,
          chapterIndex: lore.chapterLimit || 1,
          chapterTitle: `Capítulo ${lore.chapterLimit || 1}`,
          text,
        }));

  if (fullSource.length === 0) return [];

  let source = fullSource;
  if (typeof maxChapterIndex === 'number' && maxChapterIndex > 0) {
    const filtered = fullSource.filter((c) => c.chapterIndex <= maxChapterIndex);
    source = filtered.length > 0 ? filtered : fullSource.filter((c) => c.chapterIndex === 1);
    if (source.length === 0) source = fullSource.slice(0, Math.max(1, topK));
  }

  const queryTokens = Array.from(new Set(tokenize(query)));
  const queryNorm = normalizeText(query);

  // Nomes de NPCs/locais/itens exatos mencionados na ação ganham reforço extra
  const exactEntities = [
    ...lore.npcs.map((n) => normalizeText(n.name)),
    ...lore.locations.map((l) => normalizeText(l)),
    ...lore.items.map((it) => normalizeText(it)),
  ].filter((name) => name.length >= 3 && queryNorm.includes(name));

  if (queryTokens.length === 0 && exactEntities.length === 0) {
    return source.slice(-topK).reverse();
  }

  const docs = source.map((chunk) => {
    const combined = `${chunk.chapterTitle} ${chunk.text}`;
    const tokens = tokenize(combined);
    const freq = new Map<string, number>();
    for (const t of tokens) freq.set(t, (freq.get(t) ?? 0) + 1);
    return {
      chunk,
      tokens,
      freq,
      normText: normalizeText(combined),
      length: tokens.length || 1,
    };
  });

  const N = docs.length;
  const avgdl = docs.reduce((acc, d) => acc + d.length, 0) / N || 1;
  const k1 = 1.5;
  const b = 0.75;

  const idf = new Map<string, number>();
  for (const term of queryTokens) {
    let df = 0;
    for (const d of docs) {
      if ((d.freq.get(term) ?? 0) > 0) df++;
    }
    idf.set(term, Math.log(1 + (N - df + 0.5) / (df + 0.5)));
  }

  const scored = docs.map((d) => {
    let score = 0;
    for (const term of queryTokens) {
      const tf = d.freq.get(term) ?? 0;
      if (tf > 0) {
        const denom = tf + k1 * (1 - b + (b * d.length) / avgdl);
        score += (idf.get(term) ?? 0) * ((tf * (k1 + 1)) / denom);
      } else {
        // Prefixo simples para flexões em português (ex.: "examin" / "examinar")
        if (term.length >= 5) {
          const stem = term.slice(0, 5);
          if (d.normText.includes(stem)) score += (idf.get(term) ?? 0.3) * 0.45;
        }
      }
    }
    for (const entity of exactEntities) {
      if (d.normText.includes(entity)) score += 2.2;
    }
    // Pequeno desempate favorecendo capítulos mais recentes dentro do limite anti-spoiler
    const recencyTie = d.chunk.chapterIndex * 0.001;
    return { chunk: d.chunk, score, sortScore: score + recencyTie };
  });

  const positive = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.sortScore - a.sortScore);

  if (positive.length > 0) {
    return positive.slice(0, topK).map((s) => s.chunk);
  }

  // Sem match direto: retorna trechos do capítulo mais recente já lido
  const latestCh = Math.max(...source.map((c) => c.chapterIndex));
  return source
    .filter((c) => c.chapterIndex === latestCh)
    .slice(0, topK);
}
