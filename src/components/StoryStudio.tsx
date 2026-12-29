import { useRef, useState } from 'react';
import { cleanText, splitChapters, type Chapter } from '../core/parser/cleanText';
import { readStoryFile } from '../core/parser/fileReader';
import { extractLore, rebuildLoreSummary } from '../core/lore/extractLore';
import { SAMPLE_STORIES, type SampleStory } from '../core/lore/sampleStories';
import { refineLoreWithGemini } from '../core/narrator/GeminiNarrator';
import { PROFILES } from '../core/rules/profiles';
import type { LorePack } from '../types';

interface StoryStudioProps {
  lore: LorePack | null;
  onLoreChange: (lore: LorePack | null) => void;
  idPrefix?: string;
  aiEnabled?: boolean;
}

interface LoadedSource {
  title: string;
  sourceName?: string;
  chapters: Chapter[];
  chapterLimit: number;
  pageCount?: number;
}

export default function StoryStudio({
  lore,
  onLoreChange,
  idPrefix = 'story',
  aiEnabled = false,
}: StoryStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [source, setSource] = useState<LoadedSource | null>(null);
  const [dragging, setDragging] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [status, setStatus] = useState('');
  const [refining, setRefining] = useState(false);
  const [error, setError] = useState('');
  const [addingNpc, setAddingNpc] = useState(false);
  const [newNpcName, setNewNpcName] = useState('');
  const [addingLoc, setAddingLoc] = useState(false);
  const [newLocName, setNewLocName] = useState('');

  const applyStory = (title: string, rawText: string, sourceName?: string, pageCount?: number) => {
    const cleaned = cleanText(rawText);
    const chapters = splitChapters(cleaned);
    if (chapters.length === 0) {
      throw new Error('Não foi possível identificar texto válido neste arquivo.');
    }
    const defaultLimit = 0;
    const nextSource: LoadedSource = {
      title,
      sourceName,
      chapters,
      chapterLimit: defaultLimit,
      pageCount,
    };
    setSource(nextSource);
    const extracted = extractLore({
      title,
      sourceName,
      chapters,
      chapterLimit: defaultLimit,
    });
    onLoreChange(extracted);
    setShowPaste(false);
    setError('');
    setStatus('');
  };

  const handleFile = async (file: File) => {
    setError('');
    setStatus('Preparando leitura do arquivo…');
    try {
      const result = await readStoryFile(file, (msg) => setStatus(msg));
      applyStory(result.title, result.rawText, result.sourceName, result.pageCount);
    } catch (err) {
      setStatus('');
      setError(err instanceof Error ? err.message : 'Falha ao ler o arquivo selecionado.');
    }
  };

  const handleSample = (sample: SampleStory) => {
    setError('');
    try {
      applyStory(sample.title, sample.rawText, 'Exemplo integrado');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar exemplo.');
    }
  };

  const handlePasteSubmit = () => {
    setError('');
    if (pasteText.trim().length < 20) {
      setError('Cole pelo menos um parágrafo curto (20+ caracteres) para gerar a campanha.');
      return;
    }
    try {
      applyStory(pasteTitle.trim() || 'História Colada', pasteText, 'Texto colado');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao processar o texto colado.');
    }
  };

  const handleLimitChange = (newLimit: number) => {
    if (!source) return;
    const clamped = Math.max(0, Math.min(newLimit, source.chapters.length));
    const nextSource = { ...source, chapterLimit: clamped };
    setSource(nextSource);
    onLoreChange(
      extractLore({
        title: source.title,
        sourceName: source.sourceName,
        chapters: source.chapters,
        chapterLimit: clamped,
      }),
    );
  };

  const handleRefineWithAi = async () => {
    if (!lore) return;
    setError('');
    setRefining(true);
    try {
      const refined = await refineLoreWithGemini(lore);
      onLoreChange(refined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível refinar o Lore Pack com IA.');
    } finally {
      setRefining(false);
    }
  };

  const handleRemove = () => {
    setSource(null);
    setError('');
    setStatus('');
    onLoreChange(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const latestTitle = source?.chapters[source.chapterLimit - 1]?.title;

  const handleRemoveNpc = (id: string) => {
    if (!lore) return;
    const nextNpcs = lore.npcs.filter((n) => n.id !== id);
    onLoreChange(rebuildLoreSummary({ ...lore, npcs: nextNpcs }, latestTitle));
  };

  const handleAddNpc = () => {
    if (!lore) return;
    const clean = newNpcName.trim().slice(0, 32);
    if (!clean) return;
    if (lore.npcs.some((n) => n.name.toLowerCase() === clean.toLowerCase())) {
      setNewNpcName('');
      setAddingNpc(false);
      return;
    }
    const nextNpcs = [
      ...lore.npcs,
      {
        id: `npc-u-${Date.now().toString(36)}`,
        name: clean,
        goal: `Envolvido diretamente nos acontecimentos de ${lore.title}.`,
        secret: `Guarda um detalhe relevante sobre ${clean}.`,
      },
    ];
    onLoreChange(rebuildLoreSummary({ ...lore, npcs: nextNpcs }, latestTitle));
    setNewNpcName('');
    setAddingNpc(false);
  };

  const handleRemoveLocation = (locName: string) => {
    if (!lore) return;
    const nextLocs = lore.locations.filter((l) => l !== locName);
    onLoreChange(rebuildLoreSummary({ ...lore, locations: nextLocs }, latestTitle));
  };

  const handleAddLocation = () => {
    if (!lore) return;
    const clean = newLocName.trim().slice(0, 36);
    if (!clean) return;
    if (lore.locations.some((l) => l.toLowerCase() === clean.toLowerCase())) {
      setNewLocName('');
      setAddingLoc(false);
      return;
    }
    const nextLocs = [...lore.locations, clean];
    onLoreChange(rebuildLoreSummary({ ...lore, locations: nextLocs }, latestTitle));
    setNewLocName('');
    setAddingLoc(false);
  };

  const activeLore = lore;
  const lockedChapters = source ? Math.max(0, source.chapters.length - source.chapterLimit) : 0;
  const indexedCount = activeLore?.chunks?.length ?? activeLore?.passages.length ?? 0;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-serif-editorial text-xl font-semibold text-[#f3efe6]">
            Fonte da História
          </h2>
          <p className="text-sm text-[#a8abb6]">
            Suba um livro ou fanfic em PDF, EPUB, DOCX, TXT, MD ou HTML. Tudo é indexado no seu navegador.
          </p>
        </div>
        {!activeLore && (
          <button
            type="button"
            onClick={() => setShowPaste((v) => !v)}
            className="btn-ghost rounded-lg px-3 py-1.5 text-xs font-medium"
          >
            {showPaste ? 'Fechar texto' : 'Colar texto'}
          </button>
        )}
      </div>

      {!activeLore ? (
        <div className="space-y-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFile(file);
            }}
            className={`rounded-xl border border-dashed p-5 text-center transition-colors ${
              dragging
                ? 'border-[#d6a354] bg-[#d6a354]/10'
                : 'border-[rgba(236,224,200,0.2)] bg-[#13151a]'
            }`}
          >
            <input
              ref={fileInputRef}
              id={`${idPrefix}-file-input`}
              type="file"
              accept=".pdf,.epub,.docx,.txt,.md,.markdown,.html,.htm,application/pdf,application/epub+zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,text/html"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
              }}
            />
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full border border-[rgba(214,163,84,0.35)] bg-[#d6a354]/10 text-[#d6a354]">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="12" y1="18" x2="12" y2="12" />
                <polyline points="9 15 12 12 15 15" />
              </svg>
            </div>
            <p className="text-sm font-medium text-[#f3efe6]">
              Arraste seu arquivo aqui ou escolha do aparelho
            </p>
            <p className="mt-1 text-xs text-[#767a88]">
              Aceita .PDF (texto selecionável), .EPUB, .DOCX, .TXT, .MD e .HTML
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                id={`${idPrefix}-upload-btn`}
                onClick={() => fileInputRef.current?.click()}
                className="btn-gold rounded-lg px-4 py-2 text-xs font-semibold"
              >
                Selecionar arquivo
              </button>
            </div>
            {status && (
              <p className="mt-3 font-mono-code text-xs text-[#d6a354]" aria-live="polite">
                {status}
              </p>
            )}
          </div>

          {showPaste && (
            <div className="surface-subtle animate-fade-in space-y-2.5 rounded-xl p-4">
              <input
                id={`${idPrefix}-paste-title`}
                type="text"
                className="field-input w-full rounded-lg px-3 py-2 text-sm"
                placeholder="Título da história (opcional)"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
              />
              <textarea
                id={`${idPrefix}-paste-text`}
                className="field-input w-full rounded-lg px-3 py-2 text-sm leading-relaxed"
                rows={5}
                placeholder="Cole aqui capítulos, resumo ou trechos de livro/fanfic…"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPaste(false)}
                  className="btn-ghost rounded-lg px-3 py-1.5 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  id={`${idPrefix}-paste-apply`}
                  onClick={handlePasteSubmit}
                  className="btn-gold rounded-lg px-3.5 py-1.5 text-xs font-semibold"
                >
                  Gerar Lore Pack
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#767a88]">
              Ou teste agora com um exemplo pronto
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {SAMPLE_STORIES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  id={`${idPrefix}-sample-${s.id}`}
                  onClick={() => handleSample(s)}
                  className="btn-ghost flex flex-col items-start rounded-xl px-3.5 py-3 text-left"
                >
                  <span className="font-mono-code text-[10px] uppercase tracking-wider text-[#d6a354]">
                    {s.badge}
                  </span>
                  <span className="mt-1 font-serif-editorial text-base font-semibold text-[#f3efe6]">
                    {s.title}
                  </span>
                  <span className="mt-1 text-xs leading-snug text-[#a8abb6]">{s.blurb}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="surface-subtle animate-fade-in space-y-4 rounded-xl p-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[rgba(236,224,200,0.1)] pb-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono-code rounded border border-[rgba(76,159,117,0.4)] bg-[#4c9f75]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#80cfab]">
                  História ativa
                </span>
                <span className="font-mono-code rounded border border-[rgba(214,163,84,0.3)] bg-[#d6a354]/10 px-2 py-0.5 text-[10px] text-[#e7cf9e]">
                  Mini-RAG: {indexedCount} trecho(s)
                </span>
                <span className="font-mono-code text-[11px] text-[#a8abb6]">
                  {activeLore.tone}
                </span>
                {source?.pageCount && (
                  <span className="font-mono-code text-[11px] text-[#767a88]">
                    {source.pageCount} pág.
                  </span>
                )}
              </div>
              <h3 className="mt-1.5 font-serif-editorial text-2xl font-semibold leading-tight text-[#f3efe6]">
                {activeLore.title}
              </h3>
              <p className="mt-1 text-xs text-[#a8abb6]">
                Regra sugerida:{' '}
                <strong className="text-[#d6a354]">
                  {PROFILES[activeLore.suggestedRules].name}
                </strong>{' '}
                · {activeLore.sourceName ?? 'Arquivo importado'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {aiEnabled && (
                <button
                  type="button"
                  id={`${idPrefix}-refine-ai-btn`}
                  disabled={refining}
                  onClick={() => void handleRefineWithAi()}
                  className="btn-gold rounded-lg px-3 py-1.5 text-xs font-semibold"
                >
                  {refining ? 'Refinando…' : 'Refinar Lore com IA'}
                </button>
              )}
              <button
                type="button"
                onClick={handleRemove}
                className="btn-ghost rounded-lg px-3 py-1.5 text-xs text-[#d7b5b5]"
              >
                Remover história
              </button>
            </div>
          </div>

          {source && (
            <div className="space-y-3 rounded-lg border border-[rgba(236,224,200,0.09)] bg-[#121419] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={`${idPrefix}-spoiler-select`}
                  className="text-xs font-semibold uppercase tracking-wider text-[#d6a354]"
                >
                  Modo de Leitura / Anti-Spoiler — Até onde você leu?
                </label>
                <span className="font-mono-code text-xs text-[#a8abb6]">
                  {source.chapterLimit === 0
                    ? `0/${source.chapters.length} · Modo Descoberta`
                    : `${source.chapterLimit}/${source.chapters.length} ativos${lockedChapters > 0 ? ` · ${lockedChapters} bloqueado(s)` : ''}`}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={source.chapterLimit === 0}
                  onClick={() => handleLimitChange(0)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    source.chapterLimit === 0
                      ? 'border-[#d6a354] bg-[#d6a354]/20 text-[#f5e3be]'
                      : 'border-[rgba(236,224,200,0.14)] bg-[#14161b] text-[#a8abb6] hover:border-[#d6a354]/50'
                  }`}
                >
                  Não li nada (RPG + Livro no final)
                </button>
                {source.chapters.length > 1 && (
                  <button
                    type="button"
                    aria-pressed={source.chapterLimit >= 1 && source.chapterLimit < source.chapters.length}
                    onClick={() =>
                      handleLimitChange(
                        Math.max(1, Math.min(source.chapterLimit || 1, source.chapters.length - 1)),
                      )
                    }
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      source.chapterLimit >= 1 && source.chapterLimit < source.chapters.length
                        ? 'border-[#d6a354] bg-[#d6a354]/20 text-[#f5e3be]'
                        : 'border-[rgba(236,224,200,0.14)] bg-[#14161b] text-[#a8abb6] hover:border-[#d6a354]/50'
                    }`}
                  >
                    Li até uma parte
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={source.chapterLimit === source.chapters.length}
                  onClick={() => handleLimitChange(source.chapters.length)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    source.chapterLimit === source.chapters.length
                      ? 'border-[#d6a354] bg-[#d6a354]/20 text-[#f5e3be]'
                      : 'border-[rgba(236,224,200,0.14)] bg-[#14161b] text-[#a8abb6] hover:border-[#d6a354]/50'
                  }`}
                >
                  Já li tudo ({source.chapters.length})
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <input
                  type="range"
                  min={0}
                  max={source.chapters.length}
                  value={source.chapterLimit}
                  onChange={(e) => handleLimitChange(Number(e.target.value))}
                  className="range-gold w-full cursor-pointer"
                  aria-label="Limite de capítulos anti-spoiler"
                />
                <select
                  id={`${idPrefix}-spoiler-select`}
                  className="field-input rounded-lg px-2.5 py-1.5 text-xs sm:max-w-[260px]"
                  value={source.chapterLimit}
                  onChange={(e) => handleLimitChange(Number(e.target.value))}
                >
                  <option value={0}>0. Nenhum capítulo lido (Mestre conta do zero)</option>
                  {source.chapters.map((ch, idx) => (
                    <option key={`${ch.title}-${idx}`} value={idx + 1}>
                      {idx + 1}. {ch.title}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-[#767a88]">
                {source.chapterLimit === 0
                  ? 'O Mestre inicia pela abertura sem spoilers, conduz a campanha como RPG (mesmo que mude os eventos!) e revela a história real do livro no final.'
                  : lockedChapters > 0
                    ? `Capítulos após "${source.chapters[source.chapterLimit - 1]?.title}" ficam completamente fora do índice BM25 e da IA.`
                    : 'Todos os capítulos detectados estão liberados para a campanha.'}
              </p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
                  Personagens detectados ({activeLore.npcs.length})
                </span>
                <button
                  type="button"
                  onClick={() => setAddingNpc((v) => !v)}
                  className="text-[11px] font-medium text-[#d6a354] hover:underline"
                >
                  {addingNpc ? 'Cancelar' : '+ Personagem'}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeLore.npcs.map((n) => (
                  <span
                    key={n.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[rgba(236,224,200,0.12)] bg-[#14161b] py-1 pl-2.5 pr-1.5 text-xs text-[#f3efe6]"
                  >
                    <span>{n.name}</span>
                    <button
                      type="button"
                      aria-label={`Remover ${n.name}`}
                      onClick={() => handleRemoveNpc(n.id)}
                      className="rounded px-1 text-[#767a88] transition-colors hover:bg-[#cf5454]/20 hover:text-[#f0a8a8]"
                    >
                      ×
                    </button>
                  </span>
                ))}
                {activeLore.npcs.length === 0 && (
                  <span className="text-xs italic text-[#767a88]">
                    Nenhum personagem listado. Adicione manualmente.
                  </span>
                )}
              </div>
              {addingNpc && (
                <div className="flex gap-1.5 pt-1">
                  <input
                    type="text"
                    className="field-input min-w-0 flex-1 rounded-lg px-2.5 py-1 text-xs"
                    placeholder="Nome do personagem…"
                    value={newNpcName}
                    onChange={(e) => setNewNpcName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddNpc();
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleAddNpc}
                    className="btn-gold rounded-lg px-3 py-1 text-xs font-semibold"
                  >
                    Adicionar
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
                    Locais ({activeLore.locations.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setAddingLoc((v) => !v)}
                    className="text-[11px] font-medium text-[#d6a354] hover:underline"
                  >
                    {addingLoc ? 'Cancelar' : '+ Local'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeLore.locations.map((loc) => (
                    <span
                      key={loc}
                      className="inline-flex items-center gap-1 rounded-md border border-[rgba(214,163,84,0.28)] bg-[#d6a354]/10 py-1 pl-2.5 pr-1.5 text-xs text-[#f2cf8c]"
                    >
                      <span>{loc}</span>
                      <button
                        type="button"
                        aria-label={`Remover ${loc}`}
                        onClick={() => handleRemoveLocation(loc)}
                        className="rounded px-1 text-[#b99a62] transition-colors hover:bg-[#cf5454]/20 hover:text-[#f0a8a8]"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                {addingLoc && (
                  <div className="flex gap-1.5 pt-1">
                    <input
                      type="text"
                      className="field-input min-w-0 flex-1 rounded-lg px-2.5 py-1 text-xs"
                      placeholder="Nome do local…"
                      value={newLocName}
                      onChange={(e) => setNewLocName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddLocation();
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddLocation}
                      className="btn-gold rounded-lg px-3 py-1 text-xs font-semibold"
                    >
                      Adicionar
                    </button>
                  </div>
                )}
              </div>

              {activeLore.items.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
                    Itens em jogo
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeLore.items.slice(0, 4).map((item) => (
                      <span
                        key={item}
                        className="rounded-md border border-[rgba(236,224,200,0.12)] bg-[#14161b] px-2 py-1 text-xs text-[#c9c5bb]"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
              Ganchos iniciais para o grupo
            </div>
            <ul className="space-y-1 text-xs leading-relaxed text-[#a8abb6]">
              {activeLore.hooks.map((h) => (
                <li key={h} className="flex gap-2">
                  <span className="text-[#d6a354]">•</span>
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[rgba(207,84,84,0.45)] bg-[#cf5454]/12 px-3.5 py-2.5 text-sm text-[#f4c7c7]"
        >
          {error}
        </div>
      )}
    </section>
  );
}
