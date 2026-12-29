/**
 * Leitor ZIP nativo (zero dependências) via DataView + DecompressionStream('deflate-raw')
 * para extrair texto de arquivos .docx e .epub diretamente no navegador.
 */

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;

function readZipDirectory(buffer: ArrayBuffer): Map<string, ZipEntry> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const minPos = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;

  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Arquivo compactado inválido ou corrompido (assinatura ZIP ausente).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map<string, ZipEntry>();
  let pos = cdOffset;

  for (let i = 0; i < totalEntries && pos + 46 <= bytes.length; i++) {
    if (view.getUint32(pos, true) !== CD_SIG) break;
    const method = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const uncompressedSize = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    entries.set(name, { name, method, compressedSize, uncompressedSize, localHeaderOffset });
    pos += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

async function inflateRawBytes(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Este navegador não suporta descompressão nativa (DecompressionStream).');
  }
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const stream = new Blob([copy.buffer]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function readZipEntryText(buffer: ArrayBuffer, entry: ZipEntry): Promise<string> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const lh = entry.localHeaderOffset;
  if (lh + 30 > bytes.length || view.getUint32(lh, true) !== LFH_SIG) {
    throw new Error(`Cabeçalho inválido para entrada ZIP "${entry.name}".`);
  }
  const nameLen = view.getUint16(lh + 26, true);
  const extraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + nameLen + extraLen;
  const compressed = bytes.subarray(dataStart, dataStart + entry.compressedSize);

  let rawBytes: Uint8Array;
  if (entry.method === 0) {
    rawBytes = compressed;
  } else if (entry.method === 8) {
    rawBytes = await inflateRawBytes(compressed);
  } else {
    throw new Error(`Método de compressão ZIP não suportado (${entry.method}) em "${entry.name}".`);
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(rawBytes);
  } catch {
    return new TextDecoder('windows-1252').decode(rawBytes);
  }
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num: string) => String.fromCodePoint(parseInt(num, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function normalizeZipPath(baseDir: string, relative: string): string {
  const cleanRel = relative.split('#')[0].replace(/^\//, '');
  const parts = (baseDir ? `${baseDir}/${cleanRel}` : cleanRel).split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

function xmlToPlainParagraphs(xml: string, isDocx: boolean): string {
  if (isDocx) {
    const withBreaks = xml
      .replace(/<w:tab\b[^>]*\/>/gi, ' ')
      .replace(/<w:br\b[^>]*\/>/gi, '\n')
      .replace(/<\/w:p>/gi, '\n\n');
    const chunks: string[] = [];
    const tokenRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|\n\n|\n/gi;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(withBreaks)) !== null) {
      if (m[1] !== undefined) chunks.push(decodeXmlEntities(m[1]));
      else chunks.push(m[0]);
    }
    return chunks.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // XHTML / HTML de capítulo EPUB
  const stripped = xml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote|section|article)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');
  return decodeXmlEntities(stripped)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  const entries = readZipDirectory(buffer);
  const docEntry = entries.get('word/document.xml');
  if (!docEntry) {
    throw new Error('O arquivo .docx não contém word/document.xml válido.');
  }
  const xml = await readZipEntryText(buffer, docEntry);
  const text = xmlToPlainParagraphs(xml, true);
  if (text.length < 20) {
    throw new Error('O documento .docx não possui texto suficiente (mínimo de 20 caracteres).');
  }
  return text;
}

export async function extractEpubText(
  buffer: ArrayBuffer,
): Promise<{ text: string; sectionCount: number }> {
  const entries = readZipDirectory(buffer);
  const orderedPaths: string[] = [];

  const containerEntry = entries.get('META-INF/container.xml');
  if (containerEntry) {
    const containerXml = await readZipEntryText(buffer, containerEntry);
    const opfMatch = containerXml.match(/full-path\s*=\s*["']([^"']+\.opf)["']/i);
    if (opfMatch) {
      const opfPath = normalizeZipPath('', opfMatch[1]);
      const opfEntry = entries.get(opfPath);
      if (opfEntry) {
        const opfXml = await readZipEntryText(buffer, opfEntry);
        const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';

        const manifest = new Map<string, string>();
        const itemRe = /<item\b([^>]+)>/gi;
        let im: RegExpExecArray | null;
        while ((im = itemRe.exec(opfXml)) !== null) {
          const attrs = im[1];
          const idM = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
          const hrefM = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
          if (idM && hrefM) {
            manifest.set(idM[1], normalizeZipPath(opfDir, decodeURIComponent(hrefM[1])));
          }
        }

        const itemRefRe = /<itemref\b[^>]*\bidref\s*=\s*["']([^"']+)["'][^>]*>/gi;
        let rm: RegExpExecArray | null;
        while ((rm = itemRefRe.exec(opfXml)) !== null) {
          const target = manifest.get(rm[1]);
          if (target && entries.has(target)) orderedPaths.push(target);
        }
      }
    }
  }

  // Fallback se não houver OPF/spine válido
  if (orderedPaths.length === 0) {
    const htmlEntries = Array.from(entries.keys())
      .filter((k) => /\.(xhtml|html|htm)$/i.test(k) && !/(nav|toc)\./i.test(k))
      .sort((a, b) => a.localeCompare(b));
    orderedPaths.push(...htmlEntries);
  }

  const sections: string[] = [];
  for (const path of orderedPaths) {
    const entry = entries.get(path);
    if (!entry) continue;
    const rawHtml = await readZipEntryText(buffer, entry);
    const plain = xmlToPlainParagraphs(rawHtml, false);
    if (plain.length >= 20) sections.push(plain);
  }

  const text = sections.join('\n\n').trim();
  if (text.length < 20) {
    throw new Error('O livro .epub não contém texto legível suficiente.');
  }
  return { text, sectionCount: sections.length };
}
