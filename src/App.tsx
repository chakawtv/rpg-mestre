import { useState } from 'react';
import { PROFILE_LIST, PROFILES, detectProfile } from './core/rules/profiles';
import { advanceTurn, applyChanges, attributeTest } from './core/rules/RuleEngine';
import { makePlayers } from './core/rules/characters';
import OnlineApp from './OnlineApp';
import { MockNarrator } from './core/narrator/MockNarrator';
import type { Attribute, GameState, RuleProfileId } from './types';

const narrator = new MockNarrator();
const ATTRS: Attribute[] = ['forca', 'agilidade', 'mente', 'presenca'];

function LocalApp() {
  const [count, setCount] = useState(2);
  const [choice, setChoice] = useState<RuleProfileId | 'auto'>('auto');
  const [autoText, setAutoText] = useState('');
  const [seed, setSeed] = useState(42);
  const [state, setState] = useState<GameState | null>(null);
  const [attr, setAttr] = useState<Attribute>('forca');
  const [action, setAction] = useState('Abrir a porta trancada');
  const [busy, setBusy] = useState(false);

  const start = () => {
    const id = choice === 'auto' ? detectProfile(autoText) : choice;
    const rules = PROFILES[id];
    setState({ rules, players: makePlayers(count, rules), lore: null, activeIndex: 0, turn: 1, seed, log: [] });
  };

  const runTurn = async () => {
    if (!state || state.activeIndex < 0) return;
    setBusy(true);
    const actor = state.players[state.activeIndex];
    const { roll, seed: ns } = attributeTest(state, actor, attr);
    const res = await narrator.narrate({
      scene: { lore: state.lore, players: state.players, turn: state.turn, rules: state.rules.id },
      actor, action, roll,
    });
    const players = applyChanges(state.players, res.stateChanges);
    const next = { ...state, players, seed: ns };
    setState({
      ...next,
      ...advanceTurn(next),
      log: [...state.log, { turn: state.turn, actor: actor.name, text: `${action} (${attr}) → ${res.narration}`, roll }],
    });
    setBusy(false);
  };

  const masterTurn = () => {
    if (!state || state.activeIndex !== -1) return;
    setState({ ...state, ...advanceTurn(state), log: [...state.log, { turn: state.turn, actor: 'Mestre', text: 'O Mestre avança a cena.' }] });
  };

  const box = 'rounded-lg border border-slate-700 bg-slate-800 p-4';
  return (
    <div>
            {!state ? (
        <div className={`${box} max-w-xl space-y-4`}>
          <label className="block">Jogadores: {count}
            <input type="range" min={1} max={4} value={count} onChange={(e) => setCount(+e.target.value)} className="w-full" />
          </label>
          <label className="block">Base de regras
            <select className="mt-1 w-full rounded bg-slate-700 p-2" value={choice} onChange={(e) => setChoice(e.target.value as RuleProfileId | 'auto')}>
              <option value="auto">Automático (detectar do texto)</option>
              {PROFILE_LIST.map((p) => <option key={p.id} value={p.id}>{p.name} — {p.description}</option>)}
            </select>
          </label>
          {choice === 'auto' && (
            <textarea className="w-full rounded bg-slate-700 p-2" rows={3} placeholder="Cole um trecho da história para detectar o perfil…" value={autoText} onChange={(e) => setAutoText(e.target.value)} />
          )}
          <label className="block">Seed dos dados
            <input type="number" className="ml-2 w-28 rounded bg-slate-700 p-1" value={seed} onChange={(e) => setSeed(+e.target.value)} />
          </label>
          <button onClick={start} className="rounded bg-indigo-600 px-4 py-2 font-semibold hover:bg-indigo-500">Começar</button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <div className="text-sm text-slate-400">Regras: {state.rules.name} · Turno {state.turn}</div>
            {state.players.map((p, i) => (
              <div key={p.id} className={`${box} ${i === state.activeIndex ? 'ring-2 ring-indigo-400' : ''}`}>
                <div className="font-semibold">{p.name} <span className="text-slate-400">({p.archetype})</span></div>
                <div>HP {p.hp}/{p.maxHp} {p.conditions.map((c) => <span key={c} className="ml-1 rounded bg-red-900 px-1 text-xs">{c}</span>)}</div>
                <div className="text-sm text-slate-300">{ATTRS.map((a) => `${a} ${p.attributes[a]}`).join(' · ')}</div>
                <div className="text-sm text-slate-400">🎒 {p.inventory.map((it) => `${it.name}×${it.qty}`).join(', ')}</div>
              </div>
            ))}
            <button onClick={() => setState(null)} className="text-sm text-slate-400 underline">← Reiniciar</button>
          </div>
          <div className="space-y-3">
            <div className={`${box} space-y-2`}>
              {state.activeIndex >= 0 ? (
                <>
                  <div>Vez de <b>{state.players[state.activeIndex].name}</b></div>
                  <input className="w-full rounded bg-slate-700 p-2" value={action} onChange={(e) => setAction(e.target.value)} />
                  <select className="w-full rounded bg-slate-700 p-2" value={attr} onChange={(e) => setAttr(e.target.value as Attribute)}>
                    {ATTRS.map((a) => <option key={a}>{a}</option>)}
                  </select>
                  <button disabled={busy} onClick={runTurn} className="rounded bg-indigo-600 px-4 py-2 font-semibold hover:bg-indigo-500">Rolar e narrar</button>
                </>
              ) : (
                <button onClick={masterTurn} className="rounded bg-amber-600 px-4 py-2 font-semibold">Turno do Mestre → próxima rodada</button>
              )}
            </div>
            <div className={`${box} max-h-96 space-y-2 overflow-auto`}>
              {state.log.length === 0 && <div className="text-slate-500">Nenhuma jogada ainda.</div>}
              {[...state.log].reverse().map((l, i) => (
                <div key={i} className="text-sm">
                  <b>T{l.turn} {l.actor}:</b> {l.text}
                  {l.roll && <div className="text-xs text-slate-400">🎲 [{l.roll.dice.join(',')}] {l.roll.modifier >= 0 ? '+' : ''}{l.roll.modifier} = {l.roll.total} vs {l.roll.difficulty} · {l.roll.outcome}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [online, setOnline] = useState(!!new URLSearchParams(location.search).get('sala'));
  return (
    <div className="min-h-screen bg-slate-900 p-6 text-slate-100">
      <h1 className="mb-2 text-2xl font-bold">🎲 Mestre de RPG — Protótipo</h1>
      <div className="mb-4 flex gap-2 text-sm">
        <button onClick={() => setOnline(false)} className={`rounded px-3 py-1 ${!online ? 'bg-indigo-600' : 'bg-slate-700'}`}>Local</button>
        <button onClick={() => setOnline(true)} className={`rounded px-3 py-1 ${online ? 'bg-indigo-600' : 'bg-slate-700'}`}>Online (código)</button>
      </div>
      {online ? <OnlineApp onBack={() => setOnline(false)} /> : <LocalApp />}
    </div>
  );
}
