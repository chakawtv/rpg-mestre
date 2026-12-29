import { useEffect, useState } from 'react';
import {
  listCuratedVoices,
  speakStory,
  stopTts,
  subscribeVoices,
  type VoiceConfig,
  type VoiceLangPref,
} from '../core/audio/tts';

interface VoiceSettingsPanelProps {
  config: VoiceConfig;
  onChange: (next: VoiceConfig) => void;
  onClose: () => void;
}

export default function VoiceSettingsPanel({
  config,
  onChange,
  onClose,
}: VoiceSettingsPanelProps) {
  const [tick, setTick] = useState(0);
  const [testing, setTesting] = useState<'pt' | 'en' | null>(null);

  useEffect(() => subscribeVoices(() => setTick((t) => t + 1)), []);

  // Re-evaluate voices when browser finishes loading them
  void tick;
  const ptVoices = listCuratedVoices('pt');
  const enVoices = listCuratedVoices('en');

  const testPt = () => {
    if (testing === 'pt') {
      stopTts();
      setTesting(null);
      return;
    }
    setTesting('pt');
    speakStory(
      'As velas tremulam sobre o mapa. Chegou a hora de decidir o destino do grupo.',
      { forceLang: 'pt-BR', onEnd: () => setTesting(null) },
    );
  };

  const testEn = () => {
    if (testing === 'en') {
      stopTts();
      setTesting(null);
      return;
    }
    setTesting('en');
    speakStory(
      'The lantern flickers across the ancient map. Your choices will shape what happens next.',
      { forceLang: 'en-US', onEnd: () => setTesting(null) },
    );
  };

  return (
    <section className="surface-panel animate-fade-in space-y-3.5 rounded-2xl border-[rgba(214,163,84,0.34)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(236,224,200,0.09)] pb-2.5">
        <div>
          <div className="font-mono-code text-[10px] uppercase tracking-[0.14em] text-[#d6a354]">
            Narração em Voz Alta · PT-BR &amp; English
          </div>
          <h3 className="font-serif-editorial text-xl font-semibold text-[#f3efe6]">
            Vozes do Mestre
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="btn-ghost rounded-lg px-2.5 py-1 text-xs"
        >
          Fechar
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {/* Idioma preferido */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
            Idioma de leitura
          </label>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'auto', label: 'Auto (PT/EN)' },
                { id: 'pt-BR', label: 'Português (Brasil)' },
                { id: 'en-US', label: 'English' },
              ] as Array<{ id: VoiceLangPref; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={config.lang === opt.id}
                onClick={() => onChange({ ...config, lang: opt.id })}
                className={`rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                  config.lang === opt.id
                    ? 'border-[#d6a354] bg-[#d6a354]/18 font-semibold text-[#f5e3be]'
                    : 'border-[rgba(236,224,200,0.12)] bg-[#13151a] text-[#a8abb6]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Velocidade */}
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-[#767a88]">
            Ritmo da narração
          </label>
          <div className="flex flex-wrap gap-1.5">
            {[
              { value: 0.92, label: '0.92× Dramática' },
              { value: 1.0, label: '1.0× Natural' },
              { value: 1.1, label: '1.1× Ágil' },
            ].map((spd) => (
              <button
                key={spd.value}
                type="button"
                aria-pressed={Math.abs(config.rate - spd.value) < 0.02}
                onClick={() => onChange({ ...config, rate: spd.value })}
                className={`rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                  Math.abs(config.rate - spd.value) < 0.02
                    ? 'border-[#d6a354] bg-[#d6a354]/18 font-semibold text-[#f5e3be]'
                    : 'border-[rgba(236,224,200,0.12)] bg-[#13151a] text-[#a8abb6]'
                }`}
              >
                {spd.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {/* Voz Português Brasil */}
        <div className="space-y-1.5 rounded-xl border border-[rgba(236,224,200,0.09)] bg-[#13151a] p-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="voice-pt-select"
              className="text-[11px] font-semibold uppercase tracking-wider text-[#d6a354]"
            >
              Voz Português (Brasil)
            </label>
            <button
              type="button"
              onClick={testPt}
              className="text-[11px] font-medium text-[#eae4d7] underline underline-offset-2"
            >
              {testing === 'pt' ? '■ Parar' : '▶ Testar PT-BR'}
            </button>
          </div>
          {ptVoices.length > 0 ? (
            <select
              id="voice-pt-select"
              className="field-input w-full rounded-lg px-2.5 py-1.5 text-xs"
              value={config.voiceURIPt}
              onChange={(e) => onChange({ ...config, voiceURIPt: e.target.value })}
            >
              <option value="">Automática ({ptVoices[0].label})</option>
              {ptVoices.map((v) => (
                <option key={v.voice.voiceURI} value={v.voice.voiceURI}>
                  {v.label}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-[11px] text-[#767a88]">
              O navegador usará a voz padrão do sistema em português. Dica: Chrome ou Edge costumam oferecer vozes neurais (★).
            </p>
          )}
        </div>

        {/* Voz English */}
        <div className="space-y-1.5 rounded-xl border border-[rgba(236,224,200,0.09)] bg-[#13151a] p-3">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="voice-en-select"
              className="text-[11px] font-semibold uppercase tracking-wider text-[#d6a354]"
            >
              Voz Inglês (English)
            </label>
            <button
              type="button"
              onClick={testEn}
              className="text-[11px] font-medium text-[#eae4d7] underline underline-offset-2"
            >
              {testing === 'en' ? '■ Stop' : '▶ Test English'}
            </button>
          </div>
          {enVoices.length > 0 ? (
            <select
              id="voice-en-select"
              className="field-input w-full rounded-lg px-2.5 py-1.5 text-xs"
              value={config.voiceURIEn}
              onChange={(e) => onChange({ ...config, voiceURIEn: e.target.value })}
            >
              <option value="">Automática ({enVoices[0].label})</option>
              {enVoices.map((v) => (
                <option key={v.voice.voiceURI} value={v.voice.voiceURI}>
                  {v.label}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-[11px] text-[#767a88]">
              O navegador usará a voz padrão do sistema em inglês.
            </p>
          )}
        </div>
      </div>

      <p className="text-[11px] text-[#767a88]">
        Vozes marcadas com <strong className="text-[#d6a354]">★</strong> são neurais/naturais de maior qualidade disponíveis neste aparelho. A leitura roda 100% no navegador (sem custo).
      </p>
    </section>
  );
}
