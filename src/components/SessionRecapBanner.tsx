import { useState } from 'react';
import { buildSessionRecap } from '../core/plot/plotEngine';
import { isTtsSupported, speakPtBr, stopTts } from '../core/audio/tts';
import type { GameState } from '../types';

interface SessionRecapBannerProps {
  state: GameState;
  onExport?: () => void;
}

export default function SessionRecapBanner({ state, onExport }: SessionRecapBannerProps) {
  const [speaking, setSpeaking] = useState(false);
  const recap = buildSessionRecap(state);
  const ended = state.plot?.ended;

  const toggleSpeak = (text: string) => {
    if (speaking) {
      stopTts();
      setSpeaking(false);
      return;
    }
    const ok = speakPtBr(text, () => setSpeaking(false));
    if (ok) setSpeaking(true);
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
                onClick={() => toggleSpeak(recap)}
                className="btn-ghost shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-medium"
              >
                {speaking ? '■ Parar voz' : '▶ Ouvir'}
              </button>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
