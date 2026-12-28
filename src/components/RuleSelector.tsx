import { PROFILE_LIST, PROFILES } from '../core/rules/profiles';
import type { RuleProfileId } from '../types';

interface RuleSelectorProps {
  value: RuleProfileId | 'auto';
  onChange: (value: RuleProfileId | 'auto') => void;
  detectedRule?: RuleProfileId;
  idPrefix?: string;
}

export default function RuleSelector({
  value,
  onChange,
  detectedRule,
  idPrefix = 'rule',
}: RuleSelectorProps) {
  const detectedName = detectedRule ? PROFILES[detectedRule].name : 'D20 Aventura';

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-serif-editorial text-xl font-semibold text-[#f3efe6]">
          Base de Regras
        </h2>
        <p className="text-sm text-[#a8abb6]">
          Escolha como os dados decidem as ações ou deixe o sistema sugerir a partir do livro.
        </p>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          id={`${idPrefix}-auto`}
          onClick={() => onChange('auto')}
          aria-pressed={value === 'auto'}
          className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-all ${
            value === 'auto'
              ? 'border-[#d6a354] bg-[#d6a354]/12 shadow-[inset_0_1px_0_rgba(255,240,210,0.18)]'
              : 'border-[rgba(236,224,200,0.12)] bg-[#13151a] hover:border-[rgba(236,224,200,0.28)]'
          }`}
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="font-semibold text-sm text-[#f3efe6]">Automático</span>
            <span className="font-mono-code rounded bg-[#232630] px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#d6a354]">
              {detectedRule ? `Detectado` : 'Inteligente'}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#a8abb6]">
            {detectedRule
              ? `Usa ${detectedName} com base no texto carregado.`
              : 'Detecta o estilo ideal ao carregar ou colar uma história.'}
          </p>
        </button>

        {PROFILE_LIST.map((profile) => {
          const active = value === profile.id;
          return (
            <button
              key={profile.id}
              type="button"
              id={`${idPrefix}-${profile.id}`}
              onClick={() => onChange(profile.id)}
              aria-pressed={active}
              className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-all ${
                active
                  ? 'border-[#d6a354] bg-[#d6a354]/12 shadow-[inset_0_1px_0_rgba(255,240,210,0.18)]'
                  : 'border-[rgba(236,224,200,0.12)] bg-[#13151a] hover:border-[rgba(236,224,200,0.28)]'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="font-semibold text-sm text-[#f3efe6]">{profile.name}</span>
                <span className="font-mono-code text-[11px] text-[#d6a354]">
                  {profile.dice.count}d{profile.dice.sides} · {profile.startingHp} HP
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#a8abb6]">{profile.description}</p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
