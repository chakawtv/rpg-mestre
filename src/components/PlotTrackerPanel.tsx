import type { PlotState, StoryCard } from '../types';

const CARD_META: Record<StoryCard['kind'], { label: string; cls: string }> = {
  investigacao: { label: 'Investigação', cls: 'border-[#d6a354]/45 bg-[#d6a354]/12 text-[#f2cf8c]' },
  encontro: { label: 'Encontro', cls: 'border-[#4c9f75]/45 bg-[#4c9f75]/12 text-[#8bd6b1]' },
  perigo: { label: 'Perigo', cls: 'border-[#cf5454]/45 bg-[#cf5454]/14 text-[#f0a8a8]' },
  descoberta: { label: 'Descoberta', cls: 'border-[#d6a354]/55 bg-[#d6a354]/18 text-[#f7e2b9]' },
  reviravolta: { label: 'Reviravolta', cls: 'border-[#d98a3c]/55 bg-[#d98a3c]/16 text-[#f0be82]' },
};

interface PlotTrackerPanelProps {
  plot: PlotState;
  canMove: boolean;
  onTravel: (location: string) => void;
}

export default function PlotTrackerPanel({ plot, canMove, onTravel }: PlotTrackerPanelProps) {
  const currentAct = plot.acts[plot.actIndex];
  const neighbors = plot.links[plot.location] ?? [];
  const cardMeta = plot.currentCard ? CARD_META[plot.currentCard.kind] : null;
  const threatPct = plot.threat
    ? Math.max(0, Math.min(100, Math.round((plot.threat.hp / Math.max(1, plot.threat.maxHp)) * 100)))
    : 0;

  return (
    <section className="surface-panel space-y-4 rounded-2xl p-5">
      {/* Linha dos 4 Atos */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif-editorial text-xl font-semibold text-[#f3efe6]">
            Estrutura da Trama
          </h3>
          {currentAct && (
            <span className="font-mono-code rounded border border-[rgba(214,163,84,0.35)] bg-[#d6a354]/12 px-2 py-0.5 text-[11px] text-[#f2cf8c]">
              {currentAct.progress}/{currentAct.need} avanço
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {plot.acts.map((act, idx) => {
            const active = idx === plot.actIndex;
            const done = idx < plot.actIndex || plot.ended === 'vitoria';
            const shortTitle = act.title.replace(/^Ato [IVX]+ · /, '');
            return (
              <div
                key={act.id}
                className={`rounded-xl border px-2.5 py-2 text-center transition-colors ${
                  active
                    ? 'border-[#d6a354] bg-[#d6a354]/14 text-[#f7e2b9]'
                    : done
                      ? 'border-[rgba(76,159,117,0.4)] bg-[#4c9f75]/10 text-[#8bd6b1]'
                      : 'border-[rgba(236,224,200,0.08)] bg-[#13151a] text-[#767a88]'
                }`}
              >
                <div className="font-mono-code text-[10px] uppercase tracking-wider">
                  Ato {['I', 'II', 'III', 'IV'][idx] ?? idx + 1}
                  {done && !active ? ' ✓' : ''}
                </div>
                <div className="truncate text-xs font-medium">{shortTitle}</div>
              </div>
            );
          })}
        </div>

        {currentAct && (
          <p className="text-xs leading-relaxed text-[#c9c5bb]">
            <strong className="text-[#f3efe6]">Objetivo:</strong> {currentAct.goal}
          </p>
        )}
      </div>

      {/* Carta de Cena (Story Deck) & Rumor */}
      {plot.currentCard && cardMeta && (
        <div className="rounded-xl border border-[rgba(236,224,200,0.12)] bg-[#13151a] p-3.5 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`font-mono-code rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider ${cardMeta.cls}`}>
              Carta · {cardMeta.label}
            </span>
            <span className="font-mono-code text-[10px] text-[#767a88]">
              {plot.currentCard.location}
            </span>
          </div>
          <div className="font-serif-editorial text-base font-semibold text-[#f3efe6]">
            {plot.currentCard.title}
          </div>
          <p className="text-xs leading-relaxed text-[#b9bcc7]">{plot.currentCard.prompt}</p>
          {plot.rumor && (
            <p className="border-t border-[rgba(236,224,200,0.08)] pt-1.5 text-[11px] italic text-[#a8abb6]">
              Rumor: “{plot.rumor}”
            </p>
          )}
        </div>
      )}

      {/* Combate / Perigo Ativo */}
      {plot.threat && (
        <div className="rounded-xl border border-[rgba(207,84,84,0.5)] bg-[#cf5454]/10 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-mono-code text-[10px] uppercase tracking-wider text-[#f0a8a8]">
                Perigo / Confronto Ativo
              </div>
              <div className="font-serif-editorial text-lg font-semibold text-[#f3efe6]">
                {plot.threat.name}
              </div>
            </div>
            <div className="font-mono-code text-sm font-semibold text-[#ffd0d0]">
              {plot.threat.hp}/{plot.threat.maxHp} HP
            </div>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#242731]">
            <div
              className="h-full rounded-full bg-[#cf5454] transition-all duration-300"
              style={{ width: `${threatPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Relógios de Tensão e Progresso */}
      <div className="grid gap-3 sm:grid-cols-2">
        {plot.clocks.map((clk) => {
          const isDanger = clk.kind === 'danger';
          return (
            <div
              key={clk.id}
              className="rounded-xl border border-[rgba(236,224,200,0.1)] bg-[#13151a] p-3"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium text-[#eae4d7]">{clk.label}</span>
                <span
                  className={`font-mono-code shrink-0 text-[11px] font-semibold ${
                    isDanger ? 'text-[#f0a8a8]' : 'text-[#8bd6b1]'
                  }`}
                >
                  {clk.filled}/{clk.segments}
                </span>
              </div>
              <div className="mt-2 flex gap-1">
                {Array.from({ length: clk.segments }, (_, i) => {
                  const filled = i < clk.filled;
                  return (
                    <span
                      key={i}
                      className={`h-2.5 flex-1 rounded-sm transition-colors ${
                        filled
                          ? isDanger
                            ? 'bg-[#cf5454]'
                            : 'bg-[#4c9f75]'
                          : 'bg-[#252832]'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Mapa de Locais Conectados */}
      <div className="flex flex-wrap items-center gap-2 border-t border-[rgba(236,224,200,0.09)] pt-3">
        <span className="font-mono-code text-[10px] uppercase tracking-wider text-[#767a88]">
          Local:
        </span>
        <span className="rounded-full border border-[#d6a354] bg-[#d6a354]/14 px-2.5 py-0.5 text-xs font-semibold text-[#f5e3be]">
          {plot.location}
        </span>
        {neighbors.length > 0 && (
          <>
            <span className="text-[11px] text-[#767a88]">→</span>
            {neighbors.map((dest) => (
              <button
                key={dest}
                type="button"
                disabled={!canMove}
                onClick={() => onTravel(dest)}
                className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                  canMove
                    ? 'border-[rgba(236,224,200,0.18)] bg-[#13151a] text-[#c9c5bb] hover:border-[#d6a354] hover:text-[#f5e3be]'
                    : 'cursor-not-allowed border-[rgba(236,224,200,0.08)] bg-[#13151a] text-[#767a88]'
                }`}
              >
                Ir para {dest}
              </button>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
