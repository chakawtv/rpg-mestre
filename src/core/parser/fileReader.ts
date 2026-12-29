import { extractDocxText, extractEpubText } from './zipReader';

export interface StoryReadResult {
  title: string;
  sourceName: string;
  rawText: string;
  pageCount?: number;
}

export function deriveTitleFromFilename(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '');
  const spaced = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) return 'História Importada';
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function decodeTextBuffer(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

function extractHtmlText(html: string): string {
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, '\n');
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, noscript').forEach((el) => el.remove());
  return doc.body?.innerText || doc.body?.textContent || '';
}

async function readPdfFile(
  file: File,
  onProgress?: (status: string) => void,
): Promise<{ rawText: string; pageCount: number }> {
  onProgress?.('Carregando leitor de PDF…');
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    onProgress?.(`Lendo PDF: página ${pageNum} de ${pdf.numPages}…`);
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';

    for (const item of content.items) {
      if ('str' in item) {
        const text = item.str;
        currentLine += text;
        if (item.hasEOL) {
          lines.push(currentLine.trimEnd());
          currentLine = '';
        } else if (text.length > 0 && !text.endsWith(' ')) {
          currentLine += ' ';
        }
      }
    }
    if (currentLine.trim()) lines.push(currentLine.trimEnd());
    pages.push(lines.join('\n'));
  }

  const rawText = pages.join('\n\n').trim();
  if (rawText.length < 20) {
    throw new Error(
      'Este PDF parece ser composto apenas por imagens (escaneado) e não possui texto selecionável. Tente um PDF com texto ou exporte para .txt/.md.',
    );
  }
  return { rawText, pageCount: pdf.numPages };
}

export async function readStoryFile(
  file: File,
  onProgress?: (status: string) => void,
): Promise<StoryReadResult> {
  const name = file.name || 'historia.txt';
  const lower = name.toLowerCase();
  const title = deriveTitleFromFilename(name);

  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    const { rawText, pageCount } = await readPdfFile(file, onProgress);
    return { title, sourceName: name, rawText, pageCount };
  }

  if (
    lower.endsWith('.docx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    onProgress?.('Extraindo texto do documento DOCX…');
    const rawText = await extractDocxText(await file.arrayBuffer());
    return { title, sourceName: name, rawText };
  }

  if (lower.endsWith('.epub') || file.type === 'application/epub+zip') {
    onProgress?.('Extraindo capítulos do livro EPUB…');
    const { text, sectionCount } = await extractEpubText(await file.arrayBuffer());
    return { title, sourceName: name, rawText: text, pageCount: sectionCount };
  }

  onProgress?.('Lendo arquivo de texto…');
  const buffer = await file.arrayBuffer();
  const decoded = decodeTextBuffer(buffer);

  if (lower.endsWith('.html') || lower.endsWith('.htm') || file.type === 'text/html') {
    const text = extractHtmlText(decoded).trim();
    if (text.length < 20) {
      throw new Error('O arquivo HTML não contém texto suficiente para gerar a aventura.');
    }
    return { title, sourceName: name, rawText: text };
  }

  if (decoded.trim().length < 20) {
    throw new Error('O arquivo está vazio ou possui texto curto demais (mínimo de 20 caracteres).');
  }
  return { title, sourceName: name, rawText: decoded };
}
