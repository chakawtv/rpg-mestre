export interface Chapter {
  title: string;
  text: string;
}

/** Remove ruído: numeração de página solta, cabeçalhos repetidos e linhas vazias excessivas. */
export function cleanText(raw: string): string {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim());
  const freq = new Map<string, number>();
  for (const l of lines) if (l) freq.set(l, (freq.get(l) ?? 0) + 1);

  const kept = lines.filter((l) => {
    if (!l) return true;
    // Numerações de página: "12", "- 12 -", "Página 12", "Pág. 4", "12 / 240", "12 de 240"
    if (/^(p[áa]gina|page|p[áa]g\.?)\s*\d{1,5}(\s*(de|\/)\s*\d{1,5})?$/i.test(l)) return false;
    if (/^[-–—·•]?\s*\d{1,4}\s*[-–—·•]?$/.test(l)) return false;
    if (/^\d{1,4}\s*(\/|de|of)\s*\d{1,4}$/i.test(l)) return false;
    // Cabeçalhos ou rodapés curtos muito repetidos
    if (
      l.length > 0 &&
      l.length < 60 &&
      (freq.get(l) ?? 0) >= 4 &&
      !/^(cap[ií]tulo|cap\.?|chapter|parte|ato|pr[óo]logo|ep[íi]logo)/i.test(l)
    ) {
      return false;
    }
    return true;
  });

  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const CHAPTER_RE =
  /^(?:cap[ií]tulo|cap\.?|chapter|parte|ato)\s+[\dIVXLC]+(?:\s*[:.\-–—].*)?$|^(?:pr[óo]logo|ep[íi]logo|introdu[çc][ãa]o)(?:\s*[:.\-–—].*)?$|^#{1,2}\s+.+$/i;

function splitIntoBalancedBlocks(text: string, targetChars = 1600): Chapter[] {
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const blocks: Chapter[] = [];
  let buf: string[] = [];
  let len = 0;

  for (const p of paragraphs) {
    if (len > 0 && len + p.length > targetChars) {
      blocks.push({ title: `Parte ${blocks.length + 1}`, text: buf.join('\n\n') });
      buf = [];
      len = 0;
    }
    buf.push(p);
    len += p.length + 2;
  }
  if (buf.length > 0) {
    blocks.push({ title: `Parte ${blocks.length + 1}`, text: buf.join('\n\n') });
  }
  return blocks;
}

export function splitChapters(text: string): Chapter[] {
  const normalized = text.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  const chapters: Chapter[] = [];
  let cur: Chapter | null = null;
  for (const line of normalized.split('\n')) {
    const trimmed = line.trim();
    if (CHAPTER_RE.test(trimmed)) {
      if (cur && cur.text.trim()) chapters.push(cur);
      cur = { title: trimmed.replace(/^#+\s*/, ''), text: '' };
    } else {
      if (!cur) cur = { title: 'Introdução', text: '' };
      cur.text += line + '\n';
    }
  }
  if (cur) chapters.push(cur);

  const cleaned = chapters
    .map((c) => ({ title: c.title.trim(), text: c.text.trim() }))
    .filter((c) => c.text.length > 0 || (chapters.length > 1 && c.title.length > 0));

  // Fallback para PDFs/fanfics longos sem cabeçalho explícito de capítulo
  if (cleaned.length === 1 && cleaned[0].text.length > 1800) {
    return splitIntoBalancedBlocks(cleaned[0].text, 1600);
  }
  return cleaned;
}

/** Anti-spoiler: mantém apenas os capítulos 1..upTo (1-indexado). */
export function limitToChapter(chapters: Chapter[], upTo: number): Chapter[] {
  return chapters.slice(0, Math.max(0, upTo));
}
