import { useEffect, useRef, useState } from 'react';
import { evaluateAction } from '../core/rules/actionJudge';
import { getItemRollBonus, isHealingItem } from '../core/rules/characters';
import { buildSuggestedChoices } from '../core/plot/plotEngine';
import {
  isTtsSupported,
  loadVoiceConfig,
  saveVoiceConfig,
  speakStory,
  stopTts,
  type VoiceConfig,
} from '../core/audio/tts';
import SessionRecapBanner from './SessionRecapBanner';
import PlotTrackerPanel from './PlotTrackerPanel';
import JournalAndNpcsPanel from './JournalAndNpcsPanel';
import VoiceSettingsPanel from './VoiceSettingsPanel';
import type { Attribute, GameState, PlotEdit, RollResult, StateChange } from '../types';

const ATTR_META: { key: Attribute; label: string; short: string }[] = [
  { key: 'forca', label: 'Força', short: 'FOR' },
  { key: 'agilidade', label: 'Agilidade', short: 'AGI' },
  { key: 'mente', label: 'Mente', short: 'MEN' },
  { key: 'presenca', label: 'Presença', short: 'PRE' },
];

const OUTCOME_STYLE: Record<RollResult['outcome'], { label: string; cls: string }> = {
  critico: { label: 'Crítico', cls: 'border-[#d6a354]/55 bg-[#d6a354]/18 text-[#f2cf8c]' },
  sucesso: { label: 'Sucesso', cls: 'border-[#4c9f75]/50 bg-[#4c9f75]/18 text-[#8bd6b1]' },
  sucesso_parcial: { label: 'Parcial', cls: 'border-[#d98a3c]/50 bg-[#d98a3c]/18 text-[#f0be82]' },
  falha: { label: 'Falha', cls: 'border-[#cf5454]/45 bg-[#cf5454]/18 text-[#f0a8a8]' },
  falha_critica: { label: 'Falha crítica', cls: 'border-[#cf5454]/70 bg-[#cf5454]/28 text-[#ffd0d0]' },
};

const RISK_STYLE: Record<string, string> = {
  Fácil: 'text-[#8bd6b1]',
  Normal: 'text-[#e5cfa0]',
  Difícil: 'text-[#f0be82]',
  'Muito Difícil': 'text-[#f0a8a8]',
};

function formatChange(c: StateChange): string {
  if (c.type === 'hp') return `${c.delta > 0 ? '+' : ''}${c.delta} HP`;
  if (c.type === 'item_add') return `+ ${c.name} ×${c.qty}`;
  if (c.type === 'item_remove') return `- ${c.name} ×${c.qty}`;
  if (c.type === 'condition_add') return `+ ${c.condition}`;
  return `- ${c.condition}`;
}

export interface OnlineTableMeta {
  code: string;
  phase: 'lobby' | 'playing';
  you: string;
  hostId: string;
  maxPlayers: number;
  connectedIds: string[];
  onStart: () => void;
  onLeave: () => void;
}

interface GameTableProps {
  state: GameState;
  busy?: boolean;
  error?: string;
  info?: string;
  onAct: (action: string, attr: Attribute, itemName?: string, autoAttr?: boolean) => void;
  onMasterTurn?: () => void;
  onEditPlot?: (edit: PlotEdit) => void;
  onExport?: () => void;
  onExit: () => void;
  online?: OnlineTableMeta;
}

export default function GameTable({
  state,
  busy = false,
  error,
  info,
  onAct,
  onMasterTurn,
  onEditPlot,
  onExport,
  onExit,
  online,
}: GameTableProps) {
  const [action, setAction] = useState('');
  const [attrChoice, setAttrChoice] = useState<Attribute | 'auto'>('auto');
  const [selectedItem, setSelectedItem] = useState<string | undefined>(undefined);
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);
  const [voiceCfg, setVoiceCfg] = useState<VoiceConfig>(() => loadVoiceConfig());
  const [showVoicePanel, setShowVoicePanel] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [speakingIntro, setSpeakingIntro] = useState(false);
  const [revealedHookIds, setRevealedHookIds] = useState<Record<string, boolean>>({});
  const lastSpokenLogLen = useRef(0);

  const activePlayer = state.activeIndex >= 0 ? state.players[state.activeIndex] : null;
  const isLobby = online?.phase === 'lobby';
  const isMyTurn = online
    ? online.phase === 'playing' && activePlayer?.id === online.you
    : state.activeIndex >= 0;
  const isHost = online ? online.you === online.hostId : true;
  const inviteLink = online ? `${location.origin}${location.pathname}?sala=${online.code}` : '';
  const ttsAvailable = isTtsSupported();
  const suggestedChoices = buildSuggestedChoices(state, activePlayer);

  const updateVoiceConfig = (next: VoiceConfig) => {
    setVoiceCfg(next);
    saveVoiceConfig(next);
    if (!next.enabled) stopTts();
  };

  useEffect(() => () => stopTts(), []);

  useEffect(() => {
    if (!voiceCfg.enabled || !ttsAvailable) {
      lastSpokenLogLen.current = state.log.length;
      return;
    }
    // Lê automaticamente a abertura ao entrar numa campanha nova, ou cada nova entrada relevante
    if (lastSpokenLogLen.current === 0 && state.log.length === 1) {
      const opening = state.log[0];
      if (opening?.text) {
        speakStory(opening.text, { preferredLang: state.lore?.language });
      }
    } else if (state.log.length > lastSpokenLogLen.current) {
      const added = state.log.slice(lastSpokenLogLen.current);
      const toRead = added.filter(
        (entry) =>
          entry.kind === 'action' ||
          entry.kind === 'master' ||
          entry.kind === 'prologue' ||
          (entry.kind === 'plot' &&
            /(A história avança|Clímax iniciado|Desfecho alcançado|história real do livro)/i.test(
              entry.text,
            )),
      );
      if (toRead.length > 0) {
        speakStory(toRead.map((e) => e.text).join(' '), {
          preferredLang: state.lore?.language,
        });
      }
    }
    lastSpokenLogLen.current = state.log.length;
  }, [state.log, voiceCfg.enabled, ttsAvailable, state.lore?.language]);

  useEffect(() => {
    setSelectedItem(undefined);
    setAttrChoice('auto');
  }, [state.activeIndex, state.turn]);

  const previewText = action.trim() || state.pendingChallenge?.reason || 'Explorar o local com cuidado';
  const evalPreview = activePlayer
    ? evaluateAction({
        action: previewText,
        state,
        actor: activePlayer,
        chosenAttr: attrChoice,
        itemName: selectedItem,
      })
    : null;

  const usableItems = activePlayer
    ? activePlayer.inventory.filter((it) => it.qty > 0 && !/^mochila$/i.test(it.name))
    : [];

  const copyText = async (value: string, field: 'code' | 'link') => {
    try {
      await navigator.clipboard?.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // clipboard blocked
    }
  };

  const handleSubmit = () => {
    if (!evalPreview) return;
    onAct(previewText, evalPreview.effectiveAttr, selectedItem, attrChoice === 'auto');
    setAction('');
    setSelectedItem(undefined);
  };

  const attrLabel = (k?: Attribute) => ATTR_META.find((a) => a.key === k)?.label ?? '';

  return (
    <div className="animate-fade-in space-y-5">
      {/* Cabeçalho da Mesa */}
      <header className="surface-panel rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-mono-code text-[11px]">
              <span className="rounded border border-[rgba(214,163,84,0.35)] bg-[#d6a354]/12 px-2 py-0.5 text-[#e6c382]">
                {state.rules.name} ({state.rules.dice.count}d{state.rules.dice.sides})
              </span>
              <span className="rounded border border-[rgba(236,224,200,0.12)] bg-[#14161b] px-2 py-0.5 text-[#a8abb6]">
                Turno {state.turn}
              </span>
              {state.lore && (
                <span className="rounded border border-[rgba(76,159,117,0.35)] bg-[#4c9f75]/12 px-2 py-0.5 text-[#88d4ae]">
                  {state.lore.blindMode
                    ? 'Modo Descoberta (0 lidos) · Livro no final'
                    : `Cap. 1–${state.lore.chapterLimit}/${state.lore.totalChapters} · Mini-RAG`}
                </span>
              )}
              {online && (
                <span className="rounded border border-[rgba(76,159,117,0.35)] bg-[#4c9f75]/12 px-2 py-0.5 text-[#88d4ae]">
                  Cache + reconexão ativa
                </span>
              )}
            </div>
            <h2 className="font-serif-editorial text-2xl font-semibold leading-tight text-[#f3efe6] sm:text-3xl">
              {state.lore ? state.lore.title : 'Campanha Livre'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {ttsAvailable && (
              <>
                <button
                  type="button"
                  onClick={() => updateVoiceConfig({ ...voiceCfg, enabled: !voiceCfg.enabled })}
                  aria-pressed={voiceCfg.enabled}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                    voiceCfg.enabled
                      ? 'border-[#d6a354] bg-[#d6a354]/18 text-[#f2cf8c]'
                      : 'btn-ghost text-[#a8abb6]'
                  }`}
                >
                  {voiceCfg.enabled ? 'Leitura: Ativa' : 'Leitura: Desligada'}
                </button>
                <button
                  type="button"
                  aria-expanded={showVoicePanel}
                  onClick={() => setShowVoicePanel((v) => !v)}
                  className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                    showVoicePanel
                      ? 'border-[#d6a354] bg-[#d6a354]/14 text-[#f5e3be]'
                      : 'btn-ghost text-[#c9c5bb]'
                  }`}
                >
                  Vozes (PT/EN)
                </button>
              </>
            )}
            {onExport && (
              <button
                type="button"
                onClick={onExport}
                className="btn-ghost rounded-lg px-2.5 py-2 text-xs font-medium"
              >
                Exportar JSON
              </button>
            )}
            {online ? (
              <>
                <div className="flex items-center gap-2 rounded-xl border border-[rgba(214,163,84,0.35)] bg-[#121419] px-3 py-1.5">
                  <span className="text-[11px] uppercase tracking-wider text-[#a8abb6]">Sala</span>
                  <strong className="font-mono-code text-lg tracking-[0.18em] text-[#f3efe6]">
                    {online.code}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(online.code, 'code')}
                  className="btn-ghost rounded-lg px-3 py-2 text-xs font-medium"
                >
                  {copiedField === 'code' ? 'Código copiado!' : 'Copiar código'}
                </button>
                <button
                  type="button"
                  onClick={() => void copyText(inviteLink, 'link')}
                  className="btn-gold rounded-lg px-3 py-2 text-xs font-semibold"
                >
                  {copiedField === 'link' ? 'Link copiado!' : 'Copiar link'}
                </button>
                <button
                  type="button"
                  onClick={online.onLeave}
                  className="btn-ghost rounded-lg px-3 py-2 text-xs text-[#a8abb6]"
                >
                  Fechar mesa
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onExit}
                className="btn-ghost rounded-lg px-3.5 py-2 text-xs font-medium"
              >
                ← Configurar nova mesa
              </button>
            )}
          </div>
        </div>

        {/* Fila de turnos */}
        <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-[rgba(236,224,200,0.09)] pt-3.5">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
            Ordem:
          </span>
          {state.players.map((p, i) => {
            const current = !isLobby && i === state.activeIndex;
            return (
              <span
                key={p.id}
                className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                  current
                    ? 'border-[#d6a354] bg-[#d6a354]/18 font-semibold text-[#f7e2b9]'
                    : p.hp <= 0
                      ? 'border-[rgba(207,84,84,0.3)] bg-[#14161b] text-[#767a88] line-through'
                      : 'border-[rgba(236,224,200,0.12)] bg-[#14161b] text-[#a8abb6]'
                }`}
              >
                {p.name}
                {online && p.id === online.you ? ' (você)' : ''}
              </span>
            );
          })}
          <span
            className={`rounded-full border px-2.5 py-1 text-xs ${
              !isLobby && state.activeIndex === -1
                ? 'border-[#d6a354] bg-[#d6a354]/18 font-semibold text-[#f7e2b9]'
                : 'border-[rgba(236,224,200,0.12)] bg-[#14161b] text-[#767a88]'
            }`}
          >
            Mestre
          </span>
        </div>
      </header>

      {showVoicePanel && ttsAvailable && (
        <VoiceSettingsPanel
          config={voiceCfg}
          onChange={updateVoiceConfig}
          onClose={() => setShowVoicePanel(false)}
        />
      )}

      {(error || info) && (
        <div className="space-y-2">
          {info && (
            <div className="rounded-xl border border-[rgba(214,163,84,0.35)] bg-[#d6a354]/10 px-4 py-2.5 text-sm text-[#f0d8a8]">
              {info}
            </div>
          )}
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[rgba(207,84,84,0.45)] bg-[#cf5454]/12 px-4 py-2.5 text-sm text-[#f4c7c7]"
            >
              {error}
            </div>
          )}
        </div>
      )}

      {/* Corpo principal: Narrativa + Fichas */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(290px,0.95fr)]">
        <div className="space-y-5">
          <SessionRecapBanner state={state} onExport={onExport} />
          {state.lore && (
            <details
              open={state.log.length <= 2}
              className="surface-panel rounded-2xl p-5"
            >
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 list-none">
                <span className="font-serif-editorial text-xl font-semibold text-[#f3efe6]">
                  Prévia da história
                </span>
                {ttsAvailable && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      if (speakingIntro) {
                        stopTts();
                        setSpeakingIntro(false);
                        return;
                      }
                      const l = state.lore!;
                      const cast = l.npcs.slice(0, 5).map((n) => `${n.name}: ${n.goal}`).join('. ');
                      const text = [l.openingScene, l.setting, cast].filter(Boolean).join('. ');
                      const ok = speakStory(text, {
                        preferredLang: l.language,
                        onEnd: () => setSpeakingIntro(false),
                      });
                      if (ok) setSpeakingIntro(true);
                    }}
                    className="btn-ghost rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#f2cf8c]"
                  >
                    {speakingIntro ? '■ Parar leitura' : 'Contar abertura para a mesa'}
                  </button>
                )}
              </summary>
              <div className="mt-3 space-y-3 text-sm leading-relaxed text-[#c9ccd6]">
                <p>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#d6a354]">
                    O que está acontecendo
                  </span>
                  <br />
                  {state.lore.openingScene || state.lore.setting}
                </p>
                {state.lore.openingScene && state.lore.setting && (
                  <p>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#d6a354]">
                      O mundo
                    </span>
                    <br />
                    {state.lore.setting}
                  </p>
                )}
                {state.lore.tone && (
                  <p className="text-xs text-[#a8abb6]">Tom da aventura: {state.lore.tone}</p>
                )}
                {state.lore.npcs.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#d6a354]">
                      Rostos que você pode encontrar
                    </div>
                    <ul className="space-y-1">
                      {state.lore.npcs.slice(0, 5).map((n) => (
                        <li key={n.id} className="text-xs">
                          <span className="font-semibold text-[#f3efe6]">{n.name}</span> — {n.goal}
                        </li>
                      ))}
                    </ul>
                    <p className="text-[11px] italic text-[#767a88]">
                      Há mais por trás deles do que parece. Descubra jogando.
                    </p>
                  </div>
                )}
              </div>
            </details>
          )}
          {state.plot && (
            <PlotTrackerPanel
              plot={state.plot}
              canMove={Boolean(isMyTurn && !busy && !isLobby)}
              onTravel={(dest) => {
                if (!isMyTurn || busy || isLobby) return;
                setAction(`Ir para ${dest} observando o caminho`);
                setAttrChoice('agilidade');
              }}
            />
          )}
          {isLobby && online ? (
            <section className="surface-panel space-y-4 rounded-2xl p-5">
              <div>
                <h3 className="font-serif-editorial text-2xl font-semibold text-[#f3efe6]">
                  Aguardando o grupo na sala {online.code}
                </h3>
                <p className="mt-1 text-sm text-[#a8abb6]">
                  Compartilhe o código ou o link acima com seus amigos. {state.players.length} de{' '}
                  {online.maxPlayers} jogador(es) conectado(s).
                </p>
              </div>
              <div className="rounded-xl border border-[rgba(236,224,200,0.1)] bg-[#121419] p-3">
                <div className="mb-1 text-[11px] uppercase tracking-wider text-[#767a88]">
                  Link de convite direto
                </div>
                <div className="font-mono-code break-all text-xs text-[#e5cfa0]">{inviteLink}</div>
              </div>
              {isHost ? (
                <button
                  type="button"
                  id="start-online-game"
                  onClick={online.onStart}
                  className="btn-gold w-full rounded-xl px-5 py-3 text-sm font-semibold sm:w-auto"
                >
                  Iniciar Crônica ({state.players.length}/{online.maxPlayers})
                </button>
              ) : (
                <p className="text-sm text-[#d6a354]">
                  Aguardando o anfitrião iniciar a partida…
                </p>
              )}
            </section>
          ) : (
            <section className="surface-panel space-y-4 rounded-2xl p-5">
              {state.pendingChallenge && (
                <div className="rounded-xl border border-[rgba(214,163,84,0.28)] bg-[#d6a354]/8 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-code text-[11px] uppercase tracking-wider text-[#d6a354]">
                      Desafio da cena · {attrLabel(state.pendingChallenge.attribute)} (Dif.{' '}
                      {state.pendingChallenge.difficulty})
                    </span>
                    <button
                      type="button"
                      onClick={() => setAttrChoice('auto')}
                      className="text-[11px] font-medium text-[#e9cb90] underline underline-offset-2"
                    >
                      Usar julgamento automático
                    </button>
                  </div>
                  <p className="mt-1 font-serif-editorial text-base leading-snug text-[#f3efe6]">
                    {state.pendingChallenge.reason}
                  </p>
                </div>
              )}

              {state.activeIndex === -1 && onMasterTurn && !online ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-serif-editorial text-xl font-semibold text-[#f3efe6]">
                      Turno do Mestre
                    </h3>
                    <p className="text-sm text-[#a8abb6]">
                      Todos os jogadores agiram nesta rodada. Avance a cena para iniciar a próxima.
                    </p>
                  </div>
                  <button
                    type="button"
                    id="master-turn-btn"
                    onClick={onMasterTurn}
                    className="btn-gold rounded-xl px-5 py-2.5 text-sm font-semibold"
                  >
                    Avançar rodada →
                  </button>
                </div>
              ) : isMyTurn && activePlayer && evalPreview ? (
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-serif-editorial text-xl font-semibold text-[#f3efe6]">
                      Vez de <span className="text-[#e6c382]">{activePlayer.name}</span>
                    </h3>
                    <span className="text-xs text-[#767a88]">{activePlayer.archetype}</span>
                  </div>

                  {suggestedChoices.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#d6a354]">
                        Escolhas sugeridas do turno
                      </div>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {suggestedChoices.map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => {
                              setAction(ch.action);
                              setAttrChoice(ch.attribute);
                            }}
                            className="flex items-start justify-between gap-2 rounded-xl border border-[rgba(236,224,200,0.12)] bg-[#13151a] px-3 py-2 text-left text-xs transition-colors hover:border-[#d6a354] hover:bg-[#d6a354]/10"
                          >
                            <span className="min-w-0">
                              <span className="block font-semibold text-[#f3efe6]">{ch.label}</span>
                              <span className="mt-0.5 block line-clamp-1 text-[11px] text-[#a8abb6]">
                                {ch.action}
                              </span>
                            </span>
                            <span className="font-mono-code shrink-0 rounded bg-[#1a1d24] px-1.5 py-0.5 text-[10px] uppercase text-[#e6c382]">
                              {ch.tag}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {state.turn === 1 && state.lore && state.lore.hooks.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
                        Ganchos iniciais da história
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {state.lore.hooks.map((hook) => (
                          <button
                            key={hook}
                            type="button"
                            onClick={() => setAction(hook)}
                            className="btn-ghost rounded-lg px-2.5 py-1.5 text-left text-xs leading-snug text-[#d9d5cc]"
                          >
                            {hook}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <textarea
                    id="action-input"
                    rows={2}
                    className="field-input w-full rounded-xl px-3.5 py-2.5 text-sm leading-relaxed"
                    placeholder="Descreva apenas sua intenção — o Mestre estima o atributo e a dificuldade…"
                    value={action}
                    onChange={(e) => setAction(e.target.value)}
                  />

                  {/* Usar item da mochila */}
                  {usableItems.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
                        Usar item da mochila (opcional)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {usableItems.map((it) => {
                          const selected = selectedItem === it.name;
                          const heal = isHealingItem(it.name);
                          const bonus = heal ? 0 : getItemRollBonus(it.name, evalPreview.effectiveAttr, previewText);
                          return (
                            <button
                              key={it.id}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setSelectedItem(selected ? undefined : it.name)}
                              className={`rounded-lg border px-2.5 py-1 text-xs transition-all ${
                                selected
                                  ? heal
                                    ? 'border-[#4c9f75] bg-[#4c9f75]/18 text-[#96e0bc]'
                                    : 'border-[#d6a354] bg-[#d6a354]/18 text-[#f5e3be]'
                                  : 'border-[rgba(236,224,200,0.12)] bg-[#121419] text-[#b9bcc7] hover:border-[rgba(236,224,200,0.28)]'
                              }`}
                            >
                              {it.name}
                              {it.qty > 1 ? ` ×${it.qty}` : ''}{' '}
                              <span className="font-mono-code text-[10px] opacity-80">
                                {heal ? '(+4 HP / cura)' : `(+${bonus})`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Atributo: Auto ou override manual */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
                        Atributo do teste
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttrChoice('auto')}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                          attrChoice === 'auto'
                            ? 'border-[#d6a354] bg-[#d6a354]/18 text-[#f2cf8c]'
                            : 'border-[rgba(236,224,200,0.14)] text-[#a8abb6]'
                        }`}
                      >
                        Automático ({attrLabel(evalPreview.suggestedAttr)})
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {ATTR_META.map((a) => {
                        const mod = activePlayer.attributes[a.key];
                        const selected =
                          attrChoice === a.key ||
                          (attrChoice === 'auto' && evalPreview.effectiveAttr === a.key);
                        return (
                          <button
                            key={a.key}
                            type="button"
                            onClick={() => setAttrChoice(a.key)}
                            aria-pressed={selected}
                            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs transition-all ${
                              selected
                                ? 'border-[#d6a354] bg-[#d6a354]/16 text-[#f5e3be]'
                                : 'border-[rgba(236,224,200,0.12)] bg-[#121419] text-[#a8abb6] hover:border-[rgba(236,224,200,0.28)]'
                            }`}
                          >
                            <span className="font-medium">{a.label}</span>
                            <span className="font-mono-code font-semibold text-[#d6a354]">
                              {mod >= 0 ? `+${mod}` : mod}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Prévia viva do julgamento do Mestre */}
                  <div className="rounded-xl border border-[rgba(236,224,200,0.1)] bg-[#121419] px-3.5 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-code text-[#d9d5cc]">
                        Teste: <strong>{attrLabel(evalPreview.effectiveAttr)}</strong> · Dif.{' '}
                        <strong>{evalPreview.difficulty}</strong>{' '}
                        <span className={RISK_STYLE[evalPreview.riskLabel] ?? 'text-[#e5cfa0]'}>
                          ({evalPreview.riskLabel})
                        </span>
                      </span>
                      <span className="font-mono-code text-[#a8abb6]">
                        Mod total:{' '}
                        <strong className="text-[#f3efe6]">
                          {evalPreview.totalModifier >= 0 ? `+${evalPreview.totalModifier}` : evalPreview.totalModifier}
                        </strong>{' '}
                        ({evalPreview.attrMod >= 0 ? `+${evalPreview.attrMod}` : evalPreview.attrMod} atr
                        {evalPreview.itemBonus > 0 ? ` +${evalPreview.itemBonus} item` : ''}
                        {evalPreview.conditionMod < 0 ? ` ${evalPreview.conditionMod} cond` : ''})
                      </span>
                    </div>
                    {evalPreview.coherenceWarning && (
                      <p className="mt-1.5 text-[11px] text-[#f0be82]">
                        {evalPreview.coherenceWarning}
                      </p>
                    )}
                    {evalPreview.isConsumableHeal && selectedItem && (
                      <p className="mt-1.5 text-[11px] text-[#8bd6b1]">
                        {selectedItem} será consumido ao agir: recupera até +4 HP e remove "ferido".
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    id="roll-action-btn"
                    disabled={busy}
                    onClick={handleSubmit}
                    className="btn-gold w-full rounded-xl px-5 py-3 text-sm font-semibold sm:w-auto"
                  >
                    {busy ? 'Consultando Mestre e rolando…' : `Rolar ${state.rules.dice.count}d${state.rules.dice.sides} e narrar`}
                  </button>
                </div>
              ) : (
                <div className="py-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
                    Aguardando turno
                  </div>
                  <p className="mt-1 font-serif-editorial text-xl text-[#f3efe6]">
                    É a vez de <span className="text-[#e6c382]">{activePlayer?.name ?? 'Mestre'}</span> agir.
                  </p>
                  <p className="mt-1 text-xs text-[#a8abb6]">
                    A narração e as rolagens aparecerão aqui em tempo real para todos.
                  </p>
                </div>
              )}
            </section>
          )}

          {/* Crônica da Mesa */}
          <section className="surface-panel space-y-4 rounded-2xl p-5">
            <div className="flex items-baseline justify-between border-b border-[rgba(236,224,200,0.09)] pb-2.5">
              <h3 className="font-serif-editorial text-xl font-semibold text-[#f3efe6]">
                Crônica da Mesa
              </h3>
              <span className="font-mono-code text-[11px] text-[#767a88]">
                {state.log.length} registro(s)
              </span>
            </div>

            <div className="chronicle-scroll max-h-[520px] space-y-3.5 overflow-y-auto pr-1">
              {[...state.log].reverse().map((entry, idx) => {
                const isPrologue = entry.kind === 'prologue';
                const isPlot = entry.kind === 'plot';
                const isMaster = entry.kind === 'master' || entry.actor === 'Mestre';
                const outcomeMeta = entry.roll ? OUTCOME_STYLE[entry.roll.outcome] : null;
                return (
                  <article
                    key={`${entry.turn}-${idx}-${entry.actor}`}
                    className={`rounded-xl border p-4 ${
                      isPrologue
                        ? 'border-[rgba(214,163,84,0.3)] bg-[#d6a354]/7'
                        : isPlot
                          ? 'border-[rgba(76,159,117,0.32)] bg-[#4c9f75]/8'
                          : isMaster
                            ? 'border-[rgba(236,224,200,0.1)] bg-[#14161b]'
                            : 'border-[rgba(236,224,200,0.12)] bg-[#1a1d24]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-code text-[10px] uppercase tracking-wider text-[#767a88]">
                          {isPrologue ? 'Prólogo' : isPlot ? 'Trama' : `T${entry.turn}`}
                        </span>
                        <strong className="font-semibold text-[#f3efe6]">{entry.actor}</strong>
                        {entry.attribute && (
                          <span className="rounded bg-[#121419] px-1.5 py-0.5 font-mono-code text-[10px] uppercase text-[#a8abb6]">
                            {entry.attribute}
                          </span>
                        )}
                        {entry.itemUsed && (
                          <span className="rounded bg-[#d6a354]/14 px-1.5 py-0.5 text-[10px] text-[#f0d095]">
                            Item: {entry.itemUsed}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {ttsAvailable && (
                          <button
                            type="button"
                            onClick={() => {
                              if (speakingIdx === idx) {
                                stopTts();
                                setSpeakingIdx(null);
                              } else if (
                                speakStory(entry.text, {
                                  preferredLang: state.lore?.language,
                                  onEnd: () => setSpeakingIdx(null),
                                })
                              ) {
                                setSpeakingIdx(idx);
                              }
                            }}
                            className="rounded border border-[rgba(236,224,200,0.14)] bg-[#121419] px-2 py-0.5 text-[10px] text-[#a8abb6] hover:text-[#f3efe6]"
                          >
                            {speakingIdx === idx ? '■ Parar' : '▶ Ouvir'}
                          </button>
                        )}
                        {outcomeMeta && entry.roll && (
                          <span
                            className={`font-mono-code rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${outcomeMeta.cls}`}
                          >
                            {outcomeMeta.label}
                          </span>
                        )}
                      </div>
                    </div>

                    {entry.action && (
                      <p className="mt-2 text-xs font-medium text-[#d6a354]">
                        Ação: “{entry.action}”
                      </p>
                    )}

                    <p
                      className={`mt-1.5 font-serif-editorial text-[1.03rem] leading-relaxed ${
                        isPrologue
                          ? 'italic text-[#f5ecd9]'
                          : isPlot
                            ? 'text-[#c9ecd9]'
                            : 'text-[#eae4d7]'
                      }`}
                    >
                      {entry.text}
                    </p>

                    {(entry.roll || (entry.changes && entry.changes.length > 0)) && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[rgba(236,224,200,0.08)] pt-2.5">
                        {entry.roll && (
                          <span className="font-mono-code rounded-md bg-[#111317] px-2 py-1 text-[11px] text-[#c7cad3]">
                            [{entry.roll.dice.join(' + ')}]{' '}
                            {entry.roll.attrMod !== undefined
                              ? `${entry.roll.attrMod >= 0 ? `+${entry.roll.attrMod}` : entry.roll.attrMod}`
                              : entry.roll.modifier >= 0
                                ? `+${entry.roll.modifier}`
                                : entry.roll.modifier}
                            {entry.roll.itemBonus ? ` +${entry.roll.itemBonus} item` : ''}
                            {entry.roll.conditionMod ? ` ${entry.roll.conditionMod} cond` : ''}{' '}
                            = <strong className="text-[#f3efe6]">{entry.roll.total}</strong> vs Dif.{' '}
                            {entry.roll.difficulty}
                            {entry.roll.riskLabel ? ` · ${entry.roll.riskLabel}` : ''}
                          </span>
                        )}
                        {entry.changes?.map((c, ci) => (
                          <span
                            key={ci}
                            className={`font-mono-code rounded-md px-2 py-1 text-[11px] ${
                              (c.type === 'hp' && c.delta < 0) || c.type === 'item_remove'
                                ? 'bg-[#cf5454]/15 text-[#f0a8a8]'
                                : c.type === 'item_add' || (c.type === 'hp' && c.delta > 0) || c.type === 'condition_remove'
                                  ? 'bg-[#4c9f75]/15 text-[#8bd6b1]'
                                  : 'bg-[#d98a3c]/15 text-[#f0be82]'
                            }`}
                          >
                            {formatChange(c)}
                          </span>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        </div>

        {/* Coluna Lateral: Grupo, Fatos e Caderno da História */}
        <aside className="space-y-5">
          <section className="surface-panel space-y-3.5 rounded-2xl p-5">
            <div className="flex items-baseline justify-between border-b border-[rgba(236,224,200,0.09)] pb-2.5">
              <h3 className="font-serif-editorial text-xl font-semibold text-[#f3efe6]">
                Grupo ({state.players.length})
              </h3>
              {online && (
                <span className="font-mono-code text-[11px] text-[#a8abb6]">
                  {online.connectedIds.length} online
                </span>
              )}
            </div>

            <div className="space-y-3">
              {state.players.map((p, i) => {
                const hpPct = Math.max(0, Math.min(100, Math.round((p.hp / Math.max(1, p.maxHp)) * 100)));
                const active = !isLobby && i === state.activeIndex;
                const isConnected = online ? online.connectedIds.includes(p.id) : true;
                const hpColor =
                  hpPct > 55 ? 'bg-[#4c9f75]' : hpPct > 25 ? 'bg-[#d98a3c]' : 'bg-[#cf5454]';

                return (
                  <div
                    key={p.id}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      active
                        ? 'border-[#d6a354] bg-[#d6a354]/9'
                        : 'border-[rgba(236,224,200,0.1)] bg-[#13151a]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-semibold text-sm text-[#f3efe6]">
                            {p.name}
                          </span>
                          {online && p.id === online.you && (
                            <span className="rounded bg-[#d6a354]/20 px-1.5 py-0.5 text-[10px] font-medium text-[#f2cf8c]">
                              você
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#a8abb6]">{p.archetype}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono-code text-xs font-semibold text-[#f3efe6]">
                          {p.hp}/{p.maxHp} HP
                        </div>
                        {online && (
                          <div
                            className={`text-[10px] ${
                              isConnected ? 'text-[#80cfab]' : 'text-[#767a88]'
                            }`}
                          >
                            {isConnected ? '● online' : '○ offline'}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#242731]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${hpColor}`}
                        style={{ width: `${hpPct}%` }}
                      />
                    </div>

                    <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
                      {ATTR_META.map((a) => (
                        <div
                          key={a.key}
                          className="rounded-lg border border-[rgba(236,224,200,0.06)] bg-[#1a1d24] px-1.5 py-1"
                        >
                          <div className="text-[9px] font-semibold tracking-wider text-[#767a88]">
                            {a.short}
                          </div>
                          <div className="font-mono-code text-xs font-semibold text-[#f3efe6]">
                            {p.attributes[a.key] >= 0 ? `+${p.attributes[a.key]}` : p.attributes[a.key]}
                          </div>
                        </div>
                      ))}
                    </div>

                    {p.conditions.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {p.conditions.map((c) => (
                          <span
                            key={c}
                            className="rounded border border-[rgba(207,84,84,0.4)] bg-[#cf5454]/15 px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#f2b3b3]"
                          >
                            {c} (-1)
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {p.inventory.map((it) => (
                        <span
                          key={it.id}
                          className="rounded bg-[#1b1e25] px-2 py-0.5 text-[11px] text-[#b9bcc7]"
                        >
                          {it.name}
                          {it.qty > 1 ? ` ×${it.qty}` : ''}
                        </span>
                      ))}
                    </div>

                    {(() => {
                      const hook = state.plot?.hooks.find((h) => h.playerId === p.id);
                      if (!hook) return null;
                      const canSeeSecret = !online || online.you === p.id || isHost;
                      const secretOpen = Boolean(revealedHookIds[p.id]);
                      return (
                        <div className="mt-2.5 rounded-lg border border-[rgba(214,163,84,0.2)] bg-[#191b22] p-2 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-code text-[9px] uppercase tracking-wider text-[#d6a354]">
                              Gancho pessoal {hook.done ? '· ✓ Concluído' : ''}
                            </span>
                            {canSeeSecret && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedHookIds((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                                }
                                className="text-[10px] text-[#a8abb6] underline underline-offset-2 hover:text-[#f2cf8c]"
                              >
                                {secretOpen ? 'Ocultar segredo' : 'Segredo'}
                              </button>
                            )}
                          </div>
                          <p className={`mt-1 leading-snug ${hook.done ? 'text-[#8bd6b1]' : 'text-[#c9c5bb]'}`}>
                            {hook.goal}
                          </p>
                          {canSeeSecret && secretOpen && (
                            <p className="mt-1 border-t border-[rgba(214,163,84,0.18)] pt-1 italic text-[#e7cf9e]">
                              {hook.secret}
                            </p>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          </section>

          <JournalAndNpcsPanel state={state} isHost={isHost} onEditPlot={onEditPlot} />
        </aside>
      </div>
    </div>
  );
}
