import { useState } from 'react';
import type { GameState, PlotEdit, Relation } from '../types';

const RELATION_LABEL: Record<Relation['type'], string> = {
  aliado: 'Aliado de',
  rival: 'Rival de',
  'deve favor': 'Deve favor a',
  'esconde algo de': 'Esconde algo de',
};

interface JournalAndNpcsPanelProps {
  state: GameState;
  isHost: boolean;
  onEditPlot?: (edit: PlotEdit) => void;
}

export default function JournalAndNpcsPanel({
  state,
  isHost,
  onEditPlot,
}: JournalAndNpcsPanelProps) {
  const [tab, setTab] = useState<'journal' | 'npcs' | 'master'>('journal');
  const [showSecrets, setShowSecrets] = useState(false);

  // Estados do Modo Mestre de verdade
  const [masterNote, setMasterNote] = useState('');
  const [masterFact, setMasterFact] = useState('');
  const [threatName, setThreatName] = useState('');
  const [threatHp, setThreatHp] = useState(7);
  const [clockLabel, setClockLabel] = useState('');
  const [clockKind, setClockKind] = useState<'danger' | 'progress'>('danger');
  const [confirmReveal, setConfirmReveal] = useState(false);

  const plot = state.plot;
  const lore = state.lore;
  const npcNameById = (id: string) => lore?.npcs.find((n) => n.id === id)?.name ?? id;

  const totalRevealedLayers = plot ? plot.clues.reduce((s, c) => s + c.revealed, 0) : 0;

  return (
    <section className="surface-panel space-y-3.5 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(236,224,200,0.09)] pb-2.5">
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setTab('journal')}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
              tab === 'journal'
                ? 'bg-[#d6a354]/20 text-[#f2cf8c]'
                : 'text-[#a8abb6] hover:bg-[#1b1e25]'
            }`}
          >
            Diário &amp; Pistas{totalRevealedLayers > 0 ? ` (${totalRevealedLayers})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setTab('npcs')}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
              tab === 'npcs'
                ? 'bg-[#d6a354]/20 text-[#f2cf8c]'
                : 'text-[#a8abb6] hover:bg-[#1b1e25]'
            }`}
          >
            NPCs{lore ? ` (${lore.npcs.length})` : ''}
          </button>
          {isHost && onEditPlot && (
            <button
              type="button"
              onClick={() => setTab('master')}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                tab === 'master'
                  ? 'bg-[#d98a3c]/25 text-[#f0be82]'
                  : 'text-[#a8abb6] hover:bg-[#1b1e25]'
              }`}
            >
              Mestre
            </button>
          )}
        </div>
      </div>

      {/* Aba Diário & Pistas em Camadas */}
      {tab === 'journal' && (
        <div className="space-y-3.5">
          {plot && plot.clues.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
                Pistas em camadas (sem spoilers)
              </div>
              {plot.clues.map((clue) => {
                const shown = clue.layers.slice(0, clue.revealed);
                return (
                  <div
                    key={clue.id}
                    className="rounded-xl border border-[rgba(236,224,200,0.09)] bg-[#13151a] p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#f3efe6]">{clue.subject}</span>
                      <span className="font-mono-code text-[11px] tracking-widest text-[#d6a354]">
                        {clue.layers.map((_, i) => (i < clue.revealed ? '●' : '○')).join('')}
                      </span>
                    </div>
                    {shown.length > 0 ? (
                      <ul className="mt-1.5 space-y-1 text-[11px] leading-snug text-[#c9c5bb]">
                        {shown.map((layer, idx) => (
                          <li key={idx}>
                            <span className="font-mono-code text-[#d6a354]">{idx + 1}.</span> {layer}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-[11px] italic text-[#767a88]">
                        Ainda sem indícios confirmados. Investigue ou aborde envolvidos.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {((state.worldFacts && state.worldFacts.length > 0) || (plot && plot.journal.length > 0)) && (
            <div className="space-y-1.5 border-t border-[rgba(236,224,200,0.08)] pt-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
                Fatos &amp; Registro do Diário
              </div>
              <ul className="max-h-52 space-y-1.5 overflow-y-auto pr-1 text-xs leading-relaxed text-[#c9c5bb]">
                {[...(state.worldFacts ?? []), ...(plot?.journal ?? [])]
                  .filter((v, i, arr) => arr.indexOf(v) === i)
                  .reverse()
                  .map((fact, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="text-[#d6a354]">•</span>
                      <span>{fact}</span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Aba NPCs, Reputação e Relações */}
      {tab === 'npcs' && (
        <div className="space-y-2.5">
          {isHost && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#767a88]">
                {lore ? lore.tone : 'Campanha Livre'}
              </span>
              <button
                type="button"
                onClick={() => setShowSecrets((v) => !v)}
                className="text-[11px] font-medium text-[#d6a354] underline underline-offset-2"
              >
                {showSecrets ? 'Ocultar segredos' : 'Ver como Mestre'}
              </button>
            </div>
          )}

          {lore ? (
            <>
              <p className="text-xs leading-relaxed text-[#a8abb6]">{lore.setting}</p>
              {lore.npcs.map((n) => {
                const rep = plot?.reputation[n.id] ?? 0;
                const rels = (plot?.relations ?? []).filter((r) => r.a === n.id || r.b === n.id);
                const repCls =
                  rep > 0
                    ? 'border-[#4c9f75]/45 bg-[#4c9f75]/15 text-[#8bd6b1]'
                    : rep < 0
                      ? 'border-[#cf5454]/45 bg-[#cf5454]/15 text-[#f0a8a8]'
                      : 'border-[rgba(236,224,200,0.14)] bg-[#1a1d24] text-[#a8abb6]';
                return (
                  <div
                    key={n.id}
                    className="space-y-1.5 rounded-xl border border-[rgba(236,224,200,0.09)] bg-[#13151a] p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#f3efe6]">{n.name}</span>
                      <span className={`font-mono-code rounded-full border px-2 py-0.5 text-[10px] ${repCls}`}>
                        Confiança {rep > 0 ? `+${rep}` : rep}
                      </span>
                    </div>
                    <p className="leading-snug text-[#a8abb6]">{n.goal}</p>
                    {rels.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {rels.map((r, ri) => {
                          const otherId = r.a === n.id ? r.b : r.a;
                          return (
                            <span
                              key={ri}
                              className="rounded bg-[#1a1d24] px-1.5 py-0.5 text-[10px] text-[#d9d5cc]"
                            >
                              {RELATION_LABEL[r.type]} {npcNameById(otherId)}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {showSecrets && isHost && (
                      <p className="mt-1 border-t border-[rgba(214,163,84,0.2)] pt-1 text-[11px] text-[#e7cf9e]">
                        Segredo: {n.secret}
                      </p>
                    )}
                  </div>
                );
              })}
            </>
          ) : (
            <p className="text-xs italic text-[#767a88]">
              Sem história importada: use o painel Mestre para registrar NPCs e fatos ao vivo.
            </p>
          )}
        </div>
      )}

      {/* Aba Modo Mestre de verdade (apenas anfitrião) */}
      {tab === 'master' && isHost && onEditPlot && plot && (
        <div className="space-y-3 text-xs">
          <p className="text-[11px] leading-snug text-[#a8abb6]">
            Controle a mesa ao vivo como Mestre humano: narre cenas, ajuste relógios, revele pistas e gerencie ameaças.
          </p>

          {/* Narração livre */}
          <div className="space-y-1.5">
            <textarea
              rows={2}
              className="field-input w-full rounded-lg px-2.5 py-1.5 text-xs"
              placeholder="Escreva uma narração do Mestre…"
              value={masterNote}
              onChange={(e) => setMasterNote(e.target.value)}
            />
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={!masterNote.trim()}
                onClick={() => {
                  onEditPlot({ t: 'narrate', text: masterNote });
                  setMasterNote('');
                }}
                className="btn-gold rounded-lg px-3 py-1 text-[11px] font-semibold"
              >
                Publicar narração
              </button>
              <button
                type="button"
                onClick={() => onEditPlot({ t: 'draw_card' })}
                className="btn-ghost rounded-lg px-2.5 py-1 text-[11px]"
              >
                Sortear carta
              </button>
              <button
                type="button"
                onClick={() => onEditPlot({ t: 'act_next' })}
                className="btn-ghost rounded-lg px-2.5 py-1 text-[11px]"
              >
                Avançar ato →
              </button>
            </div>
            {lore?.canonicalStory && !plot.realStoryRevealed && (
              <button
                type="button"
                onClick={() => {
                  if (!confirmReveal) {
                    setConfirmReveal(true);
                    return;
                  }
                  setConfirmReveal(false);
                  onEditPlot({ t: 'reveal_book' });
                }}
                onBlur={() => setConfirmReveal(false)}
                className={`w-full rounded-lg border px-3 py-1.5 text-[11px] font-medium transition-colors ${
                  confirmReveal
                    ? 'border-[#d6a354] bg-[#d6a354]/25 text-[#f7e2b9]'
                    : 'border-[rgba(214,163,84,0.3)] bg-[#d6a354]/10 text-[#e6c382] hover:border-[#d6a354]'
                }`}
              >
                {confirmReveal
                  ? 'Confirmar: encerrar e revelar livro?'
                  : 'Revelar história real do livro'}
              </button>
            )}
          </div>

          {/* Fato rápido */}
          <div className="flex gap-1.5 border-t border-[rgba(236,224,200,0.08)] pt-2.5">
            <input
              type="text"
              className="field-input min-w-0 flex-1 rounded-lg px-2.5 py-1 text-xs"
              placeholder="Registrar fato no diário…"
              value={masterFact}
              onChange={(e) => setMasterFact(e.target.value)}
            />
            <button
              type="button"
              disabled={!masterFact.trim()}
              onClick={() => {
                onEditPlot({ t: 'fact', text: masterFact });
                setMasterFact('');
              }}
              className="btn-ghost rounded-lg px-2.5 py-1 text-[11px]"
            >
              Salvar
            </button>
          </div>

          {/* Relógios */}
          <div className="space-y-1.5 border-t border-[rgba(236,224,200,0.08)] pt-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#767a88]">
              Relógios
            </div>
            {plot.clocks.map((clk) => (
              <div key={clk.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#13151a] px-2.5 py-1.5">
                <span className="truncate text-[11px] text-[#eae4d7]">
                  {clk.label} ({clk.filled}/{clk.segments})
                </span>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => onEditPlot({ t: 'clock', id: clk.id, delta: -1 })}
                    className="btn-ghost rounded px-2 py-0.5 text-[11px]"
                  >
                    -1
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditPlot({ t: 'clock', id: clk.id, delta: 1 })}
                    className="btn-ghost rounded px-2 py-0.5 text-[11px]"
                  >
                    +1
                  </button>
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-1.5">
              <input
                type="text"
                className="field-input min-w-0 flex-1 rounded-lg px-2 py-1 text-[11px]"
                placeholder="Novo relógio…"
                value={clockLabel}
                onChange={(e) => setClockLabel(e.target.value)}
              />
              <select
                className="field-input rounded-lg px-2 py-1 text-[11px]"
                value={clockKind}
                onChange={(e) => setClockKind(e.target.value as 'danger' | 'progress')}
              >
                <option value="danger">Perigo</option>
                <option value="progress">Progresso</option>
              </select>
              <button
                type="button"
                disabled={!clockLabel.trim()}
                onClick={() => {
                  onEditPlot({ t: 'clock_add', label: clockLabel, segments: 4, kind: clockKind });
                  setClockLabel('');
                }}
                className="btn-ghost rounded-lg px-2 py-1 text-[11px]"
              >
                +
              </button>
            </div>
          </div>

          {/* Ameaça / Combate */}
          <div className="space-y-1.5 border-t border-[rgba(236,224,200,0.08)] pt-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#767a88]">
              Ameaça de combate
            </div>
            {plot.threat ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[rgba(207,84,84,0.35)] bg-[#cf5454]/10 p-2">
                <span className="text-[11px] text-[#ffd0d0]">
                  {plot.threat.name} ({plot.threat.hp}/{plot.threat.maxHp} HP)
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => onEditPlot({ t: 'threat_hp', delta: -2 })}
                    className="btn-ghost rounded px-2 py-0.5 text-[11px]"
                  >
                    -2 HP
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditPlot({ t: 'threat_clear' })}
                    className="btn-ghost rounded px-2 py-0.5 text-[11px]"
                  >
                    Encerrar
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                <input
                  type="text"
                  className="field-input min-w-0 flex-1 rounded-lg px-2 py-1 text-[11px]"
                  placeholder="Nome da ameaça…"
                  value={threatName}
                  onChange={(e) => setThreatName(e.target.value)}
                />
                <input
                  type="number"
                  min={1}
                  max={30}
                  className="field-input w-14 rounded-lg px-2 py-1 text-[11px]"
                  value={threatHp}
                  onChange={(e) => setThreatHp(Number(e.target.value) || 6)}
                />
                <button
                  type="button"
                  disabled={!threatName.trim()}
                  onClick={() => {
                    onEditPlot({ t: 'threat', name: threatName, hp: threatHp });
                    setThreatName('');
                  }}
                  className="btn-ghost rounded-lg px-2.5 py-1 text-[11px]"
                >
                  Criar
                </button>
              </div>
            )}
          </div>

          {/* Revelar pistas e reputação */}
          {plot.clues.some((c) => c.revealed < c.layers.length) && (
            <div className="space-y-1 border-t border-[rgba(236,224,200,0.08)] pt-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#767a88]">
                Revelar próxima pista
              </div>
              <div className="flex flex-wrap gap-1">
                {plot.clues
                  .filter((c) => c.revealed < c.layers.length)
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onEditPlot({ t: 'clue', id: c.id })}
                      className="btn-ghost rounded-lg px-2 py-1 text-[10px]"
                    >
                      + {c.subject} ({c.revealed}/{c.layers.length})
                    </button>
                  ))}
              </div>
            </div>
          )}

          {lore && lore.npcs.length > 0 && (
            <div className="space-y-1 border-t border-[rgba(236,224,200,0.08)] pt-2.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#767a88]">
                Ajustar confiança de NPC
              </div>
              {lore.npcs.slice(0, 4).map((n) => (
                <div key={n.id} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate text-[#c9c5bb]">{n.name}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEditPlot({ t: 'reputation', npcId: n.id, delta: -1 })}
                      className="btn-ghost rounded px-1.5 py-0.5 text-[10px]"
                    >
                      -
                    </button>
                    <span className="font-mono-code w-6 text-center text-[#d6a354]">
                      {plot.reputation[n.id] ?? 0}
                    </span>
                    <button
                      type="button"
                      onClick={() => onEditPlot({ t: 'reputation', npcId: n.id, delta: 1 })}
                      className="btn-ghost rounded px-1.5 py-0.5 text-[10px]"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
