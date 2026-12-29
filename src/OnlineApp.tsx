import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_ARCHETYPE_PRESETS,
  getArchetypesForTone,
} from './core/rules/characters';
import {
  deleteHostedRoom,
  downloadJsonFile,
  formatRelativeTime,
  listHostedRooms,
  loadGuestSession,
  parseCampaignBundle,
  saveHostedRoom,
  serializeCampaignBundle,
  type SavedRoom,
} from './core/storage/campaignCache';
import { ensurePlotState } from './core/plot/plotEngine';
import { genCode } from './core/multiplayer/room';
import {
  hostSession,
  joinSession,
  resumeHostedSession,
  type Session,
  type Snapshot,
} from './core/multiplayer/p2p';
import StoryStudio from './components/StoryStudio';
import RuleSelector from './components/RuleSelector';
import GameTable from './components/GameTable';
import type { Attribute, LorePack, PlotEdit, RuleProfileId } from './types';

export default function OnlineApp({
  onBack,
  aiEnabled = false,
}: {
  onBack: () => void;
  aiEnabled?: boolean;
}) {
  const session = useRef<Session | null>(null);
  const urlCode = new URLSearchParams(location.search).get('sala') ?? '';
  const lastGuest = loadGuestSession();

  const [savedRooms, setSavedRooms] = useState<SavedRoom[]>(() => listHostedRooms());
  const [hostName, setHostName] = useState('');
  const [hostArchetype, setHostArchetype] = useState('Guerreiro');
  const [maxPlayers, setMaxPlayers] = useState(4);
  const [rules, setRules] = useState<RuleProfileId | 'auto'>('auto');
  const [lore, setLore] = useState<LorePack | null>(null);

  const [guestName, setGuestName] = useState(() => lastGuest?.name ?? '');
  const [guestArchetype, setGuestArchetype] = useState(() => lastGuest?.archetype ?? 'Ladino');
  const [codeInput, setCodeInput] = useState(() => urlCode || lastGuest?.code || '');

  const [code, setCode] = useState('');
  const [you, setYou] = useState('');
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const hostArchetypes = useMemo(() => getArchetypesForTone(lore?.tone), [lore?.tone]);

  useEffect(() => {
    if (!hostArchetypes.some((a) => a.name === hostArchetype)) {
      setHostArchetype(hostArchetypes[0].name);
    }
  }, [hostArchetypes, hostArchetype]);

  useEffect(() => () => session.current?.close(), []);

  const refreshSaved = () => setSavedRooms(listHostedRooms());

  const makeHandlers = () => ({
    onState: (s: Snapshot) => {
      setSnap(s);
      setConnecting(false);
    },
    onError: (m: string) => {
      setError(m);
      setConnecting(false);
    },
    onInfo: (m: string) => setInfo(m),
    onCodeChange: (newCode: string) => setCode(newCode),
  });

  const attach = (s: Session) => {
    session.current = s;
    setCode(s.code);
    setYou(s.you);
    setConnecting(false);
    refreshSaved();
  };

  const handleCreateRoom = () => {
    setError('');
    setInfo('');
    if (!hostName.trim()) {
      setError('Informe o nome do anfitrião para criar a sala.');
      return;
    }
    setConnecting(true);
    hostSession(
      {
        name: hostName.trim(),
        archetype: hostArchetype,
        maxPlayers,
        rules,
        lore,
      },
      makeHandlers(),
    )
      .then(attach)
      .catch(() => setConnecting(false));
  };

  const handleReopenRoom = (saved: SavedRoom) => {
    setError('');
    setInfo(`Reabrindo sala ${saved.code} com os últimos dados salvos…`);
    setConnecting(true);
    resumeHostedSession(saved, makeHandlers())
      .then(attach)
      .catch(() => setConnecting(false));
  };

  const handleDeleteRoom = (roomCode: string) => {
    deleteHostedRoom(roomCode);
    refreshSaved();
  };

  const handleJoinRoom = () => {
    setError('');
    setInfo('');
    if (!guestName.trim()) {
      setError('Informe seu nome para entrar ou reconectar à sala.');
      return;
    }
    if (codeInput.trim().length < 4) {
      setError('Digite o código da sala compartilhado pelo anfitrião.');
      return;
    }
    setConnecting(true);
    joinSession(codeInput.trim(), guestName.trim(), makeHandlers(), guestArchetype)
      .then(attach)
      .catch(() => setConnecting(false));
  };

  const handleLeave = () => {
    session.current?.close();
    session.current = null;
    setSnap(null);
    setCode('');
    setYou('');
    setInfo('');
    setError('');
    refreshSaved();
  };

  const handleExportOnline = () => {
    if (!snap) return;
    const host = snap.state.players.find((p) => p.id === snap.hostId) ?? snap.state.players[0];
    const saved: SavedRoom = {
      code,
      phase: snap.phase,
      hostId: snap.hostId,
      hostName: host?.name ?? 'Anfitrião',
      maxPlayers: snap.maxPlayers,
      updatedAt: Date.now(),
      state: snap.state,
    };
    const content = serializeCampaignBundle({
      version: 1,
      kind: 'room',
      exportedAt: Date.now(),
      room: saved,
    });
    downloadJsonFile(`sala-${code.toLowerCase()}-t${snap.state.turn}.json`, content);
    setInfo(`Backup da sala ${code} exportado em JSON.`);
  };

  const handleImportOnline = async (file: File) => {
    setError('');
    setInfo('');
    try {
      const raw = await file.text();
      const bundle = parseCampaignBundle(raw);
      let room: SavedRoom;
      if (bundle.kind === 'room') {
        room = { ...bundle.room, updatedAt: Date.now(), state: ensurePlotState(bundle.room.state) };
      } else {
        const normalized = ensurePlotState(bundle.state);
        const host = normalized.players[0];
        room = {
          code: genCode((c) => savedRooms.some((r) => r.code === c)),
          phase: 'playing',
          hostId: host?.id ?? 'p0',
          hostName: host?.name ?? 'Anfitrião',
          maxPlayers: Math.max(normalized.players.length, 4),
          updatedAt: Date.now(),
          state: normalized,
        };
      }
      saveHostedRoom(room);
      refreshSaved();
      setInfo(`Sala ${room.code} importada! Clique em "Reabrir sala ${room.code}" para hospedar.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao importar backup JSON.');
    }
  };

  if (snap) {
    return (
      <GameTable
        state={snap.state}
        error={error}
        info={info}
        onAct={(action: string, attr: Attribute, itemName?: string, autoAttr?: boolean) =>
          session.current?.act(action, attr, itemName, autoAttr)
        }
        onEditPlot={(edit: PlotEdit) => session.current?.editPlot(edit)}
        onExport={handleExportOnline}
        onExit={handleLeave}
        online={{
          code,
          phase: snap.phase,
          you,
          hostId: snap.hostId,
          maxPlayers: snap.maxPlayers,
          connectedIds: snap.connectedIds,
          onStart: () => session.current?.start(),
          onLeave: handleLeave,
        }}
      />
    );
  }

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[rgba(236,224,200,0.09)] bg-[#13151a] px-4 py-2.5">
        <span className="text-xs text-[#a8abb6]">
          Importe um backup `.json` para reabrir a sala ou campanha neste aparelho.
        </span>
        <label className="btn-ghost cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium">
          Importar sala/campanha (.json)
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportOnline(f);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {/* Salas salvas em cache do anfitrião */}
      {savedRooms.length > 0 && (
        <section className="surface-panel space-y-4 rounded-2xl border-[rgba(214,163,84,0.36)] p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div className="font-mono-code text-[10px] uppercase tracking-[0.16em] text-[#d6a354]">
                Cache do navegador · Retome de onde parou
              </div>
              <h2 className="mt-0.5 font-serif-editorial text-2xl font-semibold text-[#f3efe6]">
                Salas salvas neste aparelho
              </h2>
              <p className="text-xs text-[#a8abb6]">
                Se você fechou a aba ou recarregou a página, reabra a sala com todas as fichas, tokens, história, fatos e turno preservados.
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {savedRooms.map((r) => (
              <div
                key={r.code}
                className="surface-subtle flex flex-col justify-between gap-3 rounded-xl p-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-code rounded border border-[rgba(214,163,84,0.4)] bg-[#d6a354]/14 px-2 py-0.5 text-sm font-semibold tracking-[0.14em] text-[#f2cf8c]">
                        {r.code}
                      </span>
                      <span className="rounded bg-[#121419] px-2 py-0.5 text-[10px] uppercase tracking-wider text-[#a8abb6]">
                        {r.phase === 'playing' ? `Turno ${r.state.turn}` : 'Lobby'}
                      </span>
                    </div>
                    <span className="font-mono-code text-[11px] text-[#767a88]">
                      {formatRelativeTime(r.updatedAt)}
                    </span>
                  </div>
                  <div className="font-serif-editorial text-lg font-semibold text-[#f3efe6]">
                    {r.state.lore ? r.state.lore.title : 'Campanha Livre'}
                  </div>
                  <p className="text-xs text-[#a8abb6]">
                    {r.state.rules.name} · Jogadores ({r.state.players.length}/{r.maxPlayers}):{' '}
                    <span className="text-[#ded8cb]">
                      {r.state.players.map((p) => p.name).join(', ')}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    id={`reopen-room-${r.code}`}
                    disabled={connecting}
                    onClick={() => handleReopenRoom(r)}
                    className="btn-gold rounded-lg px-3.5 py-2 text-xs font-semibold"
                  >
                    Reabrir sala {r.code}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteRoom(r.code)}
                    className="btn-ghost rounded-lg px-3 py-2 text-xs text-[#a8abb6] hover:text-[#f0a8a8]"
                  >
                    Excluir
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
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

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(290px,0.9fr)]">
        {/* Criar nova sala */}
        <section
          className={`surface-panel space-y-6 rounded-2xl p-5 sm:p-6 ${
            urlCode ? 'order-2 lg:order-1' : 'order-1'
          }`}
        >
          <div>
            <div className="font-mono-code text-[10px] uppercase tracking-[0.14em] text-[#d6a354]">
              Anfitrião · Dados, Mini-RAG e IA
            </div>
            <h2 className="mt-0.5 font-serif-editorial text-2xl font-semibold text-[#f3efe6]">
              Criar nova sala P2P
            </h2>
            <p className="mt-1 text-sm text-[#a8abb6]">
              Gera um código de 5 letras, protege as fichas por token e mantém reconexão automática.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs text-[#a8abb6]">Seu nome</span>
              <input
                id="host-name-input"
                type="text"
                className="field-input w-full rounded-xl px-3 py-2.5 text-sm"
                placeholder="Ex.: Ana"
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#a8abb6]">Seu arquétipo</span>
              <select
                id="host-archetype-select"
                className="field-input w-full rounded-xl px-3 py-2.5 text-sm"
                value={hostArchetype}
                onChange={(e) => setHostArchetype(e.target.value)}
              >
                {hostArchetypes.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <span className="text-xs text-[#a8abb6]">Limite de jogadores na sala</span>
            <div className="grid grid-cols-3 gap-2" role="group" aria-label="Limite de jogadores na sala">
              {[2, 3, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  id={`online-max-${n}`}
                  aria-pressed={maxPlayers === n}
                  onClick={() => setMaxPlayers(n)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                    maxPlayers === n
                      ? 'border-[#d6a354] bg-[#d6a354]/16 text-[#f5e3be]'
                      : 'border-[rgba(236,224,200,0.12)] bg-[#13151a] text-[#a8abb6] hover:border-[rgba(236,224,200,0.28)]'
                  }`}
                >
                  Até {n} jogadores
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-[rgba(236,224,200,0.1)]" />

          <StoryStudio
            lore={lore}
            onLoreChange={setLore}
            idPrefix="online"
            aiEnabled={aiEnabled}
          />

          <div className="border-t border-[rgba(236,224,200,0.1)]" />

          <RuleSelector
            value={rules}
            onChange={setRules}
            detectedRule={lore?.suggestedRules}
            idPrefix="online-rule"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={onBack}
              className="text-xs text-[#a8abb6] underline underline-offset-2 hover:text-[#f3efe6]"
            >
              ← Voltar ao modo local
            </button>
            <button
              type="button"
              id="create-room-btn"
              disabled={connecting}
              onClick={handleCreateRoom}
              className="btn-gold w-full rounded-xl px-6 py-3 text-sm font-semibold sm:w-auto"
            >
              {connecting ? 'Abrindo sala P2P…' : 'Criar sala e gerar código'}
            </button>
          </div>
        </section>

        {/* Entrar com código */}
        <section
          className={`surface-panel h-fit space-y-4 rounded-2xl p-5 sm:p-6 ${
            urlCode ? 'order-1 border-[rgba(214,163,84,0.45)] lg:order-2' : 'order-2'
          }`}
        >
          <div>
            <div className="font-mono-code text-[10px] uppercase tracking-[0.14em] text-[#80cfab]">
              Convidado · Entrar ou reconectar
            </div>
            <h2 className="mt-0.5 font-serif-editorial text-2xl font-semibold text-[#f3efe6]">
              Entrar com código
            </h2>
            <p className="mt-1 text-sm text-[#a8abb6]">
              Seu navegador salva um token de sessão e tenta reconectar sozinho se a tela apagar no celular.
            </p>
          </div>

          <label className="block space-y-1">
            <span className="text-xs text-[#a8abb6]">Código da sala</span>
            <input
              id="join-code-input"
              type="text"
              className="field-input font-mono-code w-full rounded-xl px-3.5 py-3 text-center text-lg font-semibold uppercase tracking-[0.26em]"
              placeholder="ABCDE"
              maxLength={8}
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-[#a8abb6]">Seu nome</span>
            <input
              id="join-name-input"
              type="text"
              className="field-input w-full rounded-xl px-3 py-2.5 text-sm"
              placeholder="Ex.: Beto"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-[#a8abb6]">Arquétipo (para nova entrada)</span>
            <select
              id="join-archetype-select"
              className="field-input w-full rounded-xl px-3 py-2.5 text-sm"
              value={guestArchetype}
              onChange={(e) => setGuestArchetype(e.target.value)}
            >
              {ALL_ARCHETYPE_PRESETS.map((a) => (
                <option key={a.name} value={a.name}>
                  {a.label} ({a.category})
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            id="join-room-btn"
            disabled={connecting}
            onClick={handleJoinRoom}
            className="btn-gold w-full rounded-xl px-5 py-3 text-sm font-semibold"
          >
            {connecting ? 'Conectando…' : 'Entrar / Reconectar'}
          </button>

          <div className="rounded-xl border border-[rgba(236,224,200,0.08)] bg-[#121419] p-3 text-xs leading-relaxed text-[#767a88]">
            Dica: a conexão usa múltiplos servidores STUN e reconexão em segundo plano. Apenas em redes 4G/corporativas com bloqueio estrito de UDP é necessário servidor TURN.
          </div>
        </section>
      </div>
    </div>
  );
}
