import { useState } from 'react';
import { buildBookRevealNarration, buildSessionRecap } from '../core/plot/plotEngine';
import { isTtsSupported, speakStory, stopTts } from '../core/audio/tts';
import type { GameState } from '../types';

interface SessionRecapBannerProps {
  state: GameState;
  onExport?: () => void;
}

export default function SessionRecapBanner({ state, onExport }: SessionRecapBannerProps) {
  const [speakingMode, setSpeakingMode] = useState<'recap' | 'reveal' | null>(null);
  const recap = buildSessionRecap(state);
  const ended = state.plot?.ended;
  const revealed = Boolean(ended || state.plot?.realStoryRevealed);
  const canon = state.lore?.canonicalStory;
  const reveal = revealed && canon ? buildBookRevealNarration(state) : null;

  const toggleSpeak = (mode: 'recap' | 'reveal', text: string) => {
    if (speakingMode === mode) {
      stopTts();
      setSpeakingMode(null);
      return;
    }
    const ok = speakStory(text, {
      preferredLang: state.lore?.language,
      onEnd: () => setSpeakingMode(null),
    });
    if (ok) setSpeakingMode(mode);
  };

  return (
    <div className="space-y-3">
      {ended && (
        <section
          className={`surface-panel rounded-2xl border p-5 ${
            ended === 'vitoria'
              ? 'border-[rgba(76,159,117,0.5)] bg-[#4c9f75]/10'
              : 'border-[rgba(207,84,84,0.5)] bg-[#cf5454]/10'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div
                className={`font-mono-code text-[11px] uppercase tracking-[0.14em] ${
                  ended === 'vitoria' ? 'text-[#8bd6b1]' : 'text-[#f0a8a8]'
                }`}
              >
                {ended === 'vitoria' ? 'Desfecho Alcançado' : 'Fim de Jornada'}
              </div>
              <h3 className="mt-0.5 font-serif-editorial text-2xl font-semibold text-[#f3efe6]">
                {ended === 'vitoria'
                  ? 'A crônica chegou ao seu desfecho!'
                  : 'O grupo caiu diante do perigo.'}
              </h3>
              <p className="mt-1 text-xs text-[#c9c5bb]">
                Você ainda pode narrar um epílogo livre na mesa ou exportar o registro completo em JSON.
              </p>
            </div>
            {onExport && (
              <button
                type="button"
                onClick={onExport}
                className="btn-gold rounded-lg px-4 py-2 text-xs font-semibold"
              >
                Exportar crônica (.json)
              </button>
            )}
          </div>
        </section>
      )}

      {/* Comparativo final: RPG vs História Real do Livro */}
      {revealed && canon && reveal && (
        <section className="surface-panel space-y-4 rounded-2xl border-[rgba(214,163,84,0.5)] bg-[#d6a354]/8 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[rgba(214,163,84,0.22)] pb-3">
            <div>
              <div className="font-mono-code text-[10px] uppercase tracking-[0.16em] text-[#d6a354]">
                Revelação Final · Mesa vs. Obra Original
              </div>
              <h3 className="mt-0.5 font-serif-editorial text-2xl font-semibold text-[#f3efe6]">
                A História Real de {state.lore?.title ?? 'Obra'}
              </h3>
            </div>
            {isTtsSupported() && (
              <button
                type="button"
                onClick={() => toggleSpeak('reveal', reveal.fullSpeech)}
                className="btn-gold rounded-lg px-3.5 py-2 text-xs font-semibold"
              >
                {speakingMode === 'reveal'
                  ? '■ Parar leitura'
                  : 'Ouvir o Mestre contar a história real'}
              </button>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-[rgba(76,159,117,0.35)] bg-[#13151a] p-3.5 space-y-1.5">
              <div className="font-mono-code text-[10px] uppercase tracking-wider text-[#8bd6b1]">
                Versão do Grupo (RPG)
              </div>
              <p className="text-xs leading-relaxed text-[#eae4d7]">{reveal.rpgSummary}</p>
            </div>

            <div className="rounded-xl border border-[rgba(214,163,84,0.35)] bg-[#13151a] p-3.5 space-y-1.5">
              <div className="font-mono-code text-[10px] uppercase tracking-wider text-[#d6a354]">
                O Desfecho Real do Livro
              </div>
              <p className="text-xs leading-relaxed text-[#f5ecd9]">{canon.realEnding}</p>
            </div>
          </div>

          {canon.chapters.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#a8abb6]">
                Como a história original aconteceu (capítulo a capítulo)
              </div>
              <ol className="space-y-2">
                {canon.chapters.map((ch) => (
                  <li
                    key={`${ch.index}-${ch.title}`}
                    className="rounded-lg border border-[rgba(236,224,200,0.09)] bg-[#13151a] px-3 py-2 text-xs"
                  >
                    <div className="font-semibold text-[#f2cf8c]">
                      {ch.index}. {ch.title}
                    </div>
                    <p className="mt-0.5 leading-relaxed text-[#c9c5bb]">{ch.summary}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </section>
      )}

      {recap && (
        <details open className="surface-panel rounded-2xl p-4 sm:px-5">
          <summary className="flex cursor-pointer items-center justify-between gap-2 list-none">
            <span className="font-serif-editorial text-lg font-semibold text-[#f3efe6]">
              Anteriormente na crônica…
            </span>
            <span className="font-mono-code text-[10px] uppercase tracking-wider text-[#d6a354]">
              Resumo · T{state.turn}
            </span>
          </summary>
          <div className="mt-2.5 flex flex-wrap items-start justify-between gap-3">
            <p className="min-w-0 flex-1 text-xs leading-relaxed text-[#c9c5bb]">{recap}</p>
            {isTtsSupported() && (
              <button
                type="button"
                onClick={() => toggleSpeak('recap', recap)}
                className="btn-ghost shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium"
              >
                {speakingMode === 'recap' ? '■ Parar voz' : '▶ Ouvir'}
              </button>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
