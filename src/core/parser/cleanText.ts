export interface Chapter {
  title: string;
  text: string;
}

/** Remove ruído: numeração de página solta, cabeçalhos repetidos, linhas vazias excessivas. */
export function cleanText(raw: string): string {
  const lines = raw.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim());
  const freq = new Map<string, number>();
  for (const l of lines) if (l) freq.set(l, (freq.get(l) ?? 0) + 1);
  const kept = lines.filter((l) => {
    if (/^(página|page|pág\.?)?\s*\d{1,4}$/i.test(l)) return false;
    if (l.length > 0 && l.length < 60 && (freq.get(l) ?? 0) >= 4 && !/^(cap[ií]tulo|chapter)/i.test(l)) return false;
    return true;
  });
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const CHAPTER_RE = /^(cap[ií]tulo|chapter|parte)\s+[\dIVXLC]+.*$|^#{1,2}\s+.+$/i;

export function splitChapters(text: string): Chapter[] {
  const chapters: Chapter[] = [];
  let cur: Chapter | null = null;
  for (const line of text.split('\n')) {
    if (CHAPTER_RE.test(line)) {
      if (cur) chapters.push(cur);
      cur = { title: line.replace(/^#+\s*/, ''), text: '' };
    } else {
      if (!cur) cur = { title: 'Introdução', text: '' };
      cur.text += line + '\n';
    }
  }
  if (cur) chapters.push(cur);
  return chapters.map((c) => ({ ...c, text: c.text.trim() })).filter((c) => c.text || c.title);
}

/** Anti-spoiler: mantém apenas os capítulos 1..upTo (1-indexado). */
export function limitToChapter(chapters: Chapter[], upTo: number): Chapter[] {
  return chapters.slice(0, Math.max(0, upTo));
}
