import { useEffect, useRef, useState } from 'react';
import { PROFILE_LIST } from './core/rules/profiles';
import type { Attribute, RuleProfileId } from './types';
import { hostSession, joinSession, type Session, type Snapshot } from './core/multiplayer/p2p';

const ATTRS: Attribute[] = ['forca', 'agilidade', 'mente', 'presenca'];
const box = 'rounded-lg border border-slate-700 bg-slate-800 p-4';

export default function OnlineApp({ onBack }: { onBack: () => void }) {
  const session = useRef<Session | null>(null);
  const [name, setName] = useState('');
  const [codeInput, setCodeInput] = useState(new URLSearchParams(location.search).get('sala') ?? '');
  const [rules, setRules] = useState<RuleProfileId | 'auto'>('d20_light');
  const [code, setCode] = useState('');
  const [you, setYou] = useState('');
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState('');
  const [attr, setAttr] = useState<Attribute>('forca');
  const [action, setAction] = useState('Abrir a porta trancada');

  useEffect(() => () => session.current?.close(), []);

  const handlers = { onState: (s: Snapshot) => setSnap(s), onError: (m: string) => setError(m) };
  const attach = (s: Session) => { session.current = s; setCode(s.code); setYou(s.you); };
  const create = () => {
    setError('');
    if (!name.trim()) return setError('Informe seu nome.');
    hostSession(name.trim(), rules, handlers).then(attach).catch(() => {});
  };
  const join = () => {
    setError('');
    if (!name.trim()) return setError('Informe seu nome.');
    joinSession(codeInput, name.trim(), handlers).then(attach).catch(() => {});
  };
  const send = (m: { t: 'start' } | { t: 'act'; action: string; attr: Attribute }) =>
    m.t === 'start' ? session.current?.start() : session.current?.act(m.action, m.attr);

  if (!snap) {
    return (
      <div className={`${box} max-w-xl space-y-3`}>
        <input className="w-full rounded bg-slate-700 p-2" placeholder="Seu nome" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="space-y-2 border-t border-slate-700 pt-3">
          <div className="font-semibold">Criar sala</div>
          <select className="w-full rounded bg-slate-700 p-2" value={rules} onChange={(e) => setRules(e.target.value as RuleProfileId | 'auto')}>
            {PROFILE_LIST.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <button onClick={create} className="rounded bg-indigo-600 px-4 py-2 font-semibold">Criar e gerar código</button>
        </div>
        <div className="space-y-2 border-t border-slate-700 pt-3">
          <div className="font-semibold">Entrar com código</div>
          <input className="w-full rounded bg-slate-700 p-2 uppercase tracking-widest" placeholder="ABCDE" value={codeInput} onChange={(e) => setCodeInput(e.target.value)} />
          <button onClick={join} className="rounded bg-emerald-600 px-4 py-2 font-semibold">Entrar</button>
        </div>
        {error && <div className="text-red-400">{error}</div>}
        <button onClick={onBack} className="text-sm text-slate-400 underline">← Modo local</button>
      </div>
    );
  }

  const { state, phase, hostId } = snap;
  const myTurn = state.players[state.activeIndex]?.id === you;
  const link = `${location.origin}${location.pathname}?sala=${code}`;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-3">
        <div className={box}>
          Sala <b className="text-2xl tracking-widest">{code}</b>
          <div className="break-all text-xs text-slate-400">{link}</div>
          <button className="mt-1 text-sm underline" onClick={() => navigator.clipboard?.writeText(link)}>Copiar link</button>
        </div>
        <div className="text-sm text-slate-400">{state.rules.name} · Turno {state.turn}</div>
        {state.players.map((p, i) => (
          <div key={p.id} className={`${box} ${phase === 'playing' && i === state.activeIndex ? 'ring-2 ring-indigo-400' : ''}`}>
            <div className="font-semibold">{p.name}{p.id === you && ' (você)'} <span className="text-slate-400">({p.archetype})</span></div>
            <div>HP {p.hp}/{p.maxHp} {p.conditions.map((c) => <span key={c} className="ml-1 rounded bg-red-900 px-1 text-xs">{c}</span>)}</div>
            <div className="text-sm text-slate-300">{ATTRS.map((a) => `${a} ${p.attributes[a]}`).join(' · ')}</div>
            <div className="text-sm text-slate-400">🎒 {p.inventory.map((it) => `${it.name}×${it.qty}`).join(', ')}</div>
          </div>
        ))}
      </div>
      <div className="space-y-3">
        <div className={`${box} space-y-2`}>
          {phase === 'lobby' ? (
            you === hostId
              ? <button onClick={() => send({ t: 'start' })} className="rounded bg-indigo-600 px-4 py-2 font-semibold">Iniciar partida ({state.players.length} jogador(es))</button>
              : <div>Aguardando o anfitrião iniciar…</div>
          ) : myTurn ? (
            <>
              <div>Sua vez!</div>
              <input className="w-full rounded bg-slate-700 p-2" value={action} onChange={(e) => setAction(e.target.value)} />
              <select className="w-full rounded bg-slate-700 p-2" value={attr} onChange={(e) => setAttr(e.target.value as Attribute)}>
                {ATTRS.map((a) => <option key={a}>{a}</option>)}
              </select>
              <button onClick={() => send({ t: 'act', action, attr })} className="rounded bg-indigo-600 px-4 py-2 font-semibold">Rolar e narrar</button>
            </>
          ) : (
            <div>Vez de <b>{state.players[state.activeIndex]?.name}</b>…</div>
          )}
          {error && <div className="text-red-400">{error}</div>}
        </div>
        <div className={`${box} max-h-96 space-y-2 overflow-auto`}>
          {[...state.log].reverse().map((l, i) => (
            <div key={i} className="text-sm">
              <b>T{l.turn} {l.actor}:</b> {l.text}
              {l.roll && <div className="text-xs text-slate-400">🎲 [{l.roll.dice.join(',')}] {l.roll.modifier >= 0 ? '+' : ''}{l.roll.modifier} = {l.roll.total} vs {l.roll.difficulty} · {l.roll.outcome}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
