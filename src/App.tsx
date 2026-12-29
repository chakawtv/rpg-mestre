import { useEffect, useMemo, useState } from 'react';
import { PROFILES } from './core/rules/profiles';
import { advanceTurn } from './core/rules/RuleEngine';
import {
  DEFAULT_DRAFTS,
  getArchetypePreset,
  getArchetypesForTone,
  makePlayersFromDrafts,
  protagonistDraftsFromLore,
  rollRandomDrafts,
  type PlayerDraft,
} from './core/rules/characters';
import { executePlayerTurn } from './core/multiplayer/room';
import { createInitialLog } from './core/narrator/MockNarrator';
import { isAiActive, SmartNarrator } from './core/narrator/GeminiNarrator';
import { createInitialPlot, applyPlotEdit, ensurePlotState } from './core/plot/plotEngine';
import {
  clearLocalCampaign,
  downloadJsonFile,
  loadLocalCampaign,
  parseCampaignBundle,
  saveLocalCampaign,
  serializeCampaignBundle,
} from './core/storage/campaignCache';
import StoryStudio from './components/StoryStudio';
import RuleSelector from './components/RuleSelector';
import GameTable from './components/GameTable';
import AiSettingsModal from './components/AiSettingsModal';
import OnlineApp from './OnlineApp';
import type { Attribute, GameState, LorePack, PlotEdit, RuleProfileId } from './types';

const ATTR_SHORT: { key: Attribute; label: string }[] = [
  { key: 'forca', label: 'FOR' },
  { key: 'agilidade', label: 'AGI' },
  { key: 'mente', label: 'MEN' },
  { key: 'presenca', label: 'PRE' },
];

function LocalApp({ aiEnabled }: { aiEnabled: boolean }) {
  const [count, setCount] = useState(2);
  const [drafts, setDrafts] = useState<PlayerDraft[]>(() => DEFAULT_DRAFTS.map((d) => ({ ...d })));
  const [choice, setChoice] = useState<RuleProfileId | 'auto'>('auto');
  const [lore, setLore] = useState<LorePack | null>(null);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 9000) + 100);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [savedLocal, setSavedLocal] = useState<GameState | null>(() => loadLocalCampaign());
  const [state, setState] = useState<GameState | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState('');
  const [error, setError] = useState('');

  const narrator = useMemo(() => new SmartNarrator((warn) => setInfo(warn)), []);
  const archetypeOptions = useMemo(() => getArchetypesForTone(lore?.tone), [lore?.tone]);

  useEffect(() => {
    if (state) {
      saveLocalCampaign(state);
      setSavedLocal(state);
    }
  }, [state]);

  // Adapta arquétipos padrão automaticamente quando o tom da história muda
  useEffect(() => {
    setDrafts((prev) =>
      prev.map((d, idx) => {
        const stillValid = archetypeOptions.some((a) => a.name === d.archetype);
        if (stillValid) return d;
        return { ...d, archetype: archetypeOptions[idx % archetypeOptions.length].name };
      }),
    );
  }, [archetypeOptions]);

  const effectiveRuleId: RuleProfileId =
    choice === 'auto' ? lore?.suggestedRules ?? 'd20_light' : choice;
  const activeRuleProfile = PROFILES[effectiveRuleId];

  const updateDraft = (index: number, patch: Partial<PlayerDraft>) => {
    setDrafts((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  };

  const handleUseStoryCharacters = () => {
    if (!lore) return;
    const next = protagonistDraftsFromLore(lore, 4);
    setDrafts(next);
    const suggestedCount = Math.max(1, Math.min(4, lore.npcs.length));
    setCount(suggestedCount);
  };

  const handleStart = () => {
    setInfo('');
    setError('');
    const rules = PROFILES[effectiveRuleId];
    const players = makePlayersFromDrafts(drafts, count, rules);
    const initial = createInitialLog(lore, rules);
    setState({
      rules,
      players,
      lore,
      activeIndex: 0,
      turn: 1,
      seed,
      log: initial.log,
      pendingChallenge: initial.pendingChallenge,
      worldFacts: [],
      plot: createInitialPlot(lore, players, rules.id, seed),
    });
  };

  const handleContinueSaved = () => {
    if (savedLocal) {
      setInfo('');
      setError('');
      setState(ensurePlotState(savedLocal));
    }
  };

  const handleDiscardSaved = () => {
    clearLocalCampaign();
    setSavedLocal(null);
  };

  const handleExportLocal = () => {
    if (!state) return;
    const slug = (state.lore?.title ?? 'campanha-livre')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const content = serializeCampaignBundle({
      version: 1,
      kind: 'local',
      exportedAt: Date.now(),
      state,
    });
    downloadJsonFile(`rpg-${slug || 'campanha'}-t${state.turn}.json`, content);
    setInfo('Backup JSON exportado.');
  };

  const handleImportLocal = async (file: File) => {
    setError('');
    setInfo('');
    try {
      const raw = await file.text();
      const bundle = parseCampaignBundle(raw);
      const loadedState = bundle.kind === 'room' ? bundle.room.state : bundle.state;
      const normalized = ensurePlotState(loadedState);
      saveLocalCampaign(normalized);
      setSavedLocal(normalized);
      setState(normalized);
      setInfo('Campanha importada com sucesso!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao importar JSON.');
    }
  };

  const handleAct = async (
    action: string,
    attr: Attribute,
    itemName?: string,
    autoAttr?: boolean,
  ) => {
    if (!state || state.activeIndex < 0) return;
    setBusy(true);
    setError('');
    setInfo('');
    const actor = state.players[state.activeIndex];
    const result = await executePlayerTurn(state, actor.id, action, attr, narrator, {
      itemName,
      autoAttr,
      advanceMasterAutomatically: false,
    });
    if ('error' in result) {
      setError(result.error);
    } else {
      setState(result.nextState);
    }
    setBusy(false);
  };

  const handleEditPlot = (edit: PlotEdit) => {
    setState((prev) => (prev ? applyPlotEdit(prev, edit) : prev));
  };

  const handleMasterTurn = () => {
    if (!state || state.activeIndex !== -1) return;
    const place = state.plot?.location ?? state.lore?.locations[state.turn % Math.max(1, state.lore.locations.length)];
    setState({
      ...state,
      ...advanceTurn(state),
      log: [
        ...state.log,
        {
          turn: state.turn,
          actor: 'Mestre',
          kind: 'master',
          text: place
            ? `Os sinais em ${place} se intensificam. Uma nova rodada se inicia.`
            : 'O Mestre observa as consequências da rodada e abre um novo turno.',
        },
      ],
    });
  };

  if (state) {
    return (
      <GameTable
        state={state}
        busy={busy}
        error={error}
        info={info}
        onAct={handleAct}
        onMasterTurn={handleMasterTurn}
        onEditPlot={handleEditPlot}
        onExport={handleExportLocal}
        onExit={() => setState(null)}
      />
    );
  }

  return (
    <div className="animate-fade-in space-y-6">
      {savedLocal ? (
        <section className="surface-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl border-[rgba(214,163,84,0.38)] p-4 sm:p-5">
          <div>
            <div className="font-mono-code text-[10px] uppercase tracking-[0.14em] text-[#d6a354]">
              Crônica local salva em cache
            </div>
            <h2 className="mt-0.5 font-serif-editorial text-xl font-semibold text-[#f3efe6]">
              {savedLocal.lore ? savedLocal.lore.title : 'Campanha Livre'} — Turno {savedLocal.turn}
            </h2>
            <p className="text-xs text-[#a8abb6]">
              {savedLocal.rules.name} · {savedLocal.players.map((p) => p.name).join(', ')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              id="resume-local-btn"
              onClick={handleContinueSaved}
              className="btn-gold rounded-xl px-4 py-2 text-xs font-semibold"
            >
              Continuar campanha
            </button>
            <label className="btn-ghost cursor-pointer rounded-xl px-3.5 py-2 text-xs font-medium">
              Importar .json
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportLocal(f);
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={handleDiscardSaved}
              className="btn-ghost rounded-xl px-3.5 py-2 text-xs text-[#a8abb6]"
            >
              Descartar
            </button>
          </div>
        </section>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[rgba(236,224,200,0.09)] bg-[#13151a] px-4 py-2.5">
          <span className="text-xs text-[#a8abb6]">
            Tem um backup de outra sessão ou aparelho?
          </span>
          <label className="btn-ghost cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium">
            Importar campanha (.json)
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportLocal(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      )}

      {(error || info) && (
        <div className="space-y-2">
          {info && (
            <div className="rounded-xl border border-[rgba(214,163,84,0.35)] bg-[#d6a354]/10 px-4 py-2 text-xs text-[#f0d8a8]">
              {info}
            </div>
          )}
          {error && (
            <div role="alert" className="rounded-xl border border-[rgba(207,84,84,0.45)] bg-[#cf5454]/12 px-4 py-2 text-xs text-[#f4c7c7]">
              {error}
            </div>
          )}
        </div>
      )}

      <div className="surface-panel space-y-7 rounded-2xl p-5 sm:p-7">
        {/* Passo 1: História */}
        <StoryStudio
          lore={lore}
          onLoreChange={setLore}
          idPrefix="local"
          aiEnabled={aiEnabled}
        />

        <div className="border-t border-[rgba(236,224,200,0.1)]" />

        {/* Passo 2: Base de Regras */}
        <RuleSelector
          value={choice}
          onChange={setChoice}
          detectedRule={lore?.suggestedRules}
          idPrefix="local-rule"
        />

        <div className="border-t border-[rgba(236,224,200,0.1)]" />

        {/* Passo 3: Grupo de 1 a 4 Jogadores */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-serif-editorial text-xl font-semibold text-[#f3efe6]">
                Grupo de Jogadores
              </h2>
              <p className="text-sm text-[#a8abb6]">
                Arquétipos adaptados ao tom{' '}
                <strong className="text-[#d6a354]">{lore?.tone ?? 'Fantasia & Aventura'}</strong>.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {lore && lore.npcs.length > 0 && (
                <button
                  type="button"
                  id="use-story-chars-btn"
                  onClick={handleUseStoryCharacters}
                  className="btn-gold rounded-lg px-3 py-1.5 text-xs font-semibold"
                >
                  Assumir personagens da história
                </button>
              )}
              <button
                type="button"
                id="randomize-party-btn"
                onClick={() => setDrafts(rollRandomDrafts(count, lore?.tone))}
                className="btn-ghost rounded-lg px-3 py-1.5 text-xs font-medium"
              >
                Sortear grupo
              </button>
            </div>
          </div>

          {/* Botões segmentados de quantidade (1 a 4) */}
          <div className="grid grid-cols-4 gap-2" role="group" aria-label="Quantidade de jogadores">
            {[1, 2, 3, 4].map((n) => {
              const selected = count === n;
              return (
                <button
                  key={n}
                  type="button"
                  id={`player-count-${n}`}
                  aria-pressed={selected}
                  onClick={() => setCount(n)}
                  className={`rounded-xl border px-2 py-2.5 text-center transition-all ${
                    selected
                      ? 'border-[#d6a354] bg-[#d6a354]/16 text-[#f5e3be] shadow-[inset_0_1px_0_rgba(255,240,210,0.2)]'
                      : 'border-[rgba(236,224,200,0.12)] bg-[#13151a] text-[#a8abb6] hover:border-[rgba(236,224,200,0.28)]'
                  }`}
                >
                  <div className="font-mono-code text-lg font-semibold leading-none">{n}</div>
                  <div className="mt-1 text-[11px]">
                    {n === 1 ? 'jogador' : 'jogadores'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Cards dinâmicos 1..count */}
          <div className="grid gap-3 sm:grid-cols-2" data-testid="party-draft-grid">
            {drafts.slice(0, count).map((draft, i) => {
              const preset = getArchetypePreset(draft.archetype);
              const [lo, hi] = activeRuleProfile.attributeRange;
              const clampAttr = (val: number) => Math.max(lo, Math.min(hi, val));
              return (
                <div
                  key={`slot-${i}`}
                  className="surface-subtle animate-fade-in space-y-3 rounded-xl p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-code text-[10px] font-semibold uppercase tracking-[0.14em] text-[#d6a354]">
                      Ficha {i + 1} de {count}
                    </span>
                    <span className="font-mono-code text-[11px] text-[#767a88]">
                      {activeRuleProfile.startingHp} HP
                    </span>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#a8abb6]">Nome</span>
                      <input
                        id={`player-name-${i + 1}`}
                        type="text"
                        className="field-input w-full rounded-lg px-2.5 py-2 text-sm"
                        placeholder={`Jogador ${i + 1}`}
                        value={draft.name}
                        onChange={(e) => updateDraft(i, { name: e.target.value })}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#a8abb6]">Arquétipo</span>
                      <select
                        id={`player-archetype-${i + 1}`}
                        className="field-input w-full rounded-lg px-2.5 py-2 text-sm"
                        value={draft.archetype}
                        onChange={(e) => updateDraft(i, { archetype: e.target.value })}
                      >
                        {archetypeOptions.map((a) => (
                          <option key={a.name} value={a.name}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <p className="text-xs leading-snug text-[#a8abb6]">{preset.summary}</p>

                  <div className="grid grid-cols-4 gap-1.5 text-center">
                    {ATTR_SHORT.map((a) => {
                      const val = clampAttr(preset.attributes[a.key]);
                      return (
                        <div
                          key={a.key}
                          className="rounded-lg border border-[rgba(236,224,200,0.06)] bg-[#121419] py-1"
                        >
                          <div className="text-[9px] font-semibold tracking-wider text-[#767a88]">
                            {a.label}
                          </div>
                          <div className="font-mono-code text-xs font-semibold text-[#f3efe6]">
                            {val >= 0 ? `+${val}` : val}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {['Mochila', ...preset.items].map((it) => (
                      <span
                        key={it}
                        className="rounded bg-[#121419] px-2 py-0.5 text-[11px] text-[#a8abb6]"
                      >
                        {it}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[rgba(236,224,200,0.1)] pt-5">
          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-xs text-[#a8abb6] underline underline-offset-2 hover:text-[#f3efe6]"
            >
              {showAdvanced ? 'Ocultar opções avançadas' : 'Opções avançadas (seed dos dados)'}
            </button>
            {showAdvanced && (
              <div className="mt-2 flex items-center gap-2 text-xs text-[#a8abb6]">
                <label htmlFor="seed-input">Seed determinística:</label>
                <input
                  id="seed-input"
                  type="number"
                  className="field-input w-28 rounded-lg px-2 py-1 font-mono-code text-xs"
                  value={seed}
                  onChange={(e) => setSeed(Number(e.target.value) || 0)}
                />
              </div>
            )}
          </div>

          <button
            type="button"
            id="start-local-game"
            onClick={handleStart}
            className="btn-gold w-full rounded-xl px-7 py-3 text-sm font-semibold sm:w-auto"
          >
            Iniciar Crônica ({count} {count === 1 ? 'jogador' : 'jogadores'})
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [online, setOnline] = useState(() => !!new URLSearchParams(location.search).get('sala'));
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(() => isAiActive());

  return (
    <div className="min-h-screen px-4 py-7 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[rgba(236,224,200,0.1)] pb-5">
          <div>
            <div className="font-mono-code text-[11px] uppercase tracking-[0.2em] text-[#d6a354]">
              RPG de Mesa Guiado por Histórias
            </div>
            <h1 className="mt-1 font-serif-editorial text-3xl font-semibold tracking-[-0.015em] text-[#f3efe6] sm:text-4xl">
              Grimório &amp; Mesa
            </h1>
            <p className="mt-1 text-sm text-[#a8abb6]">
              Importe um livro, PDF ou fanfic, trave os spoilers e jogue solo ou em grupo via P2P.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              id="open-ai-settings-btn"
              onClick={() => setAiModalOpen(true)}
              className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                aiEnabled
                  ? 'border-[rgba(76,159,117,0.5)] bg-[#4c9f75]/15 text-[#8bd6b1]'
                  : 'border-[rgba(236,224,200,0.14)] bg-[#14161b] text-[#c9c5bb] hover:border-[rgba(214,163,84,0.4)]'
              }`}
            >
              {aiEnabled ? '● Mestre: Gemini IA' : 'Mestre: Mini-RAG'}
            </button>

            <nav
              aria-label="Modo de jogo"
              className="inline-flex rounded-xl border border-[rgba(236,224,200,0.12)] bg-[#14161b] p-1"
            >
              <button
                type="button"
                id="mode-local-btn"
                onClick={() => setOnline(false)}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
                  !online
                    ? 'bg-[#d6a354] text-[#17130c] shadow-sm'
                    : 'text-[#a8abb6] hover:text-[#f3efe6]'
                }`}
              >
                Mesa Local
              </button>
              <button
                type="button"
                id="mode-online-btn"
                onClick={() => setOnline(true)}
                className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all ${
                  online
                    ? 'bg-[#d6a354] text-[#17130c] shadow-sm'
                    : 'text-[#a8abb6] hover:text-[#f3efe6]'
                }`}
              >
                Online P2P (Código)
              </button>
            </nav>
          </div>
        </header>

        <main>
          {online ? (
            <OnlineApp onBack={() => setOnline(false)} aiEnabled={aiEnabled} />
          ) : (
            <LocalApp aiEnabled={aiEnabled} />
          )}
        </main>
      </div>

      <AiSettingsModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        onConfigChange={() => setAiEnabled(isAiActive())}
      />
    </div>
  );
}
