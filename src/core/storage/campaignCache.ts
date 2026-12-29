import type { GameState } from '../../types';

export interface SavedRoom {
  code: string;
  phase: 'lobby' | 'playing';
  hostId: string;
  hostName: string;
  maxPlayers: number;
  updatedAt: number;
  playerTokens?: Record<string, string>;
  state: GameState;
}

export interface GuestSessionInfo {
  code: string;
  name: string;
  archetype: string;
  token?: string;
}

const HOSTED_KEY = 'rpgmestre:hosted_rooms:v1';
const GUEST_KEY = 'rpgmestre:last_guest:v1';
const LOCAL_KEY = 'rpgmestre:local_campaign:v1';
const TOKEN_KEY = 'rpgmestre:client_token:v1';
const MAX_SAVED_ROOMS = 8;

const memoryFallback = new Map<string, string>();

function getRawItem(key: string): string | null {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage.getItem(key);
    }
  } catch {
    // fallback below
  }
  return memoryFallback.get(key) ?? null;
}

function setRawItem(key: string, value: string): void {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // quota or privacy mode fallback
  }
  memoryFallback.set(key, value);
}

function removeRawItem(key: string): void {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.removeItem(key);
      return;
    }
  } catch {
    // fallback below
  }
  memoryFallback.delete(key);
}

function generateRandomToken(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `tok-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Token persistente por navegador para reconexão segura sem roubo de ficha por nome. */
export function getOrCreateClientToken(): string {
  const existing = getRawItem(TOKEN_KEY);
  if (existing && existing.length >= 8) return existing;
  const created = generateRandomToken();
  setRawItem(TOKEN_KEY, created);
  return created;
}

function isValidSavedRoom(item: unknown): item is SavedRoom {
  if (!item || typeof item !== 'object') return false;
  const r = item as Partial<SavedRoom>;
  return (
    typeof r.code === 'string' &&
    (r.phase === 'lobby' || r.phase === 'playing') &&
    typeof r.hostId === 'string' &&
    typeof r.hostName === 'string' &&
    typeof r.maxPlayers === 'number' &&
    typeof r.updatedAt === 'number' &&
    !!r.state &&
    Array.isArray(r.state.players)
  );
}

export function listHostedRooms(): SavedRoom[] {
  const raw = getRawItem(HOSTED_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidSavedRoom).sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveHostedRoom(room: SavedRoom): void {
  const code = room.code.trim().toUpperCase();
  const normalized: SavedRoom = { ...room, code, updatedAt: room.updatedAt || Date.now() };
  const others = listHostedRooms().filter((r) => r.code !== code);
  const next = [normalized, ...others].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_SAVED_ROOMS);
  setRawItem(HOSTED_KEY, JSON.stringify(next));
}

export function deleteHostedRoom(code: string): void {
  const target = code.trim().toUpperCase();
  const next = listHostedRooms().filter((r) => r.code !== target);
  setRawItem(HOSTED_KEY, JSON.stringify(next));
}

export function replaceHostedRoomCode(oldCode: string, updated: SavedRoom): void {
  const prev = oldCode.trim().toUpperCase();
  const nextCode = updated.code.trim().toUpperCase();
  const others = listHostedRooms().filter((r) => r.code !== prev && r.code !== nextCode);
  const next = [{ ...updated, code: nextCode }, ...others]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_SAVED_ROOMS);
  setRawItem(HOSTED_KEY, JSON.stringify(next));
}

export function saveGuestSession(info: GuestSessionInfo): void {
  setRawItem(
    GUEST_KEY,
    JSON.stringify({
      code: info.code.trim().toUpperCase(),
      name: info.name.trim(),
      archetype: info.archetype.trim() || 'Guerreiro',
      token: info.token ?? getOrCreateClientToken(),
    }),
  );
}

export function loadGuestSession(): GuestSessionInfo | null {
  const raw = getRawItem(GUEST_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GuestSessionInfo>;
    if (typeof parsed.code === 'string' && typeof parsed.name === 'string') {
      return {
        code: parsed.code,
        name: parsed.name,
        archetype: typeof parsed.archetype === 'string' ? parsed.archetype : 'Guerreiro',
        token: typeof parsed.token === 'string' ? parsed.token : undefined,
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function saveLocalCampaign(state: GameState): void {
  setRawItem(LOCAL_KEY, JSON.stringify(state));
}

export function loadLocalCampaign(): GameState | null {
  const raw = getRawItem(LOCAL_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (parsed && parsed.rules && Array.isArray(parsed.players) && parsed.players.length > 0) {
      return parsed as GameState;
    }
  } catch {
    return null;
  }
  return null;
}

export function clearLocalCampaign(): void {
  removeRawItem(LOCAL_KEY);
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'agora mesmo';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours}h`;
  return new Date(timestamp).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export type CampaignExportBundle =
  | { version: 1; kind: 'local'; exportedAt: number; state: GameState }
  | { version: 1; kind: 'room'; exportedAt: number; room: SavedRoom };

function isValidGameState(item: unknown): item is GameState {
  if (!item || typeof item !== 'object') return false;
  const s = item as Partial<GameState>;
  return (
    !!s.rules &&
    typeof s.rules.id === 'string' &&
    Array.isArray(s.players) &&
    s.players.length > 0 &&
    Array.isArray(s.log)
  );
}

export function serializeCampaignBundle(bundle: CampaignExportBundle): string {
  return JSON.stringify(bundle, null, 2);
}

export function parseCampaignBundle(rawJson: string): CampaignExportBundle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('O arquivo selecionado não é um JSON válido.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Formato de campanha inválido.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.kind === 'room' && isValidSavedRoom(obj.room)) {
    return {
      version: 1,
      kind: 'room',
      exportedAt: typeof obj.exportedAt === 'number' ? obj.exportedAt : Date.now(),
      room: obj.room,
    };
  }
  if (obj.kind === 'local' && isValidGameState(obj.state)) {
    return {
      version: 1,
      kind: 'local',
      exportedAt: typeof obj.exportedAt === 'number' ? obj.exportedAt : Date.now(),
      state: obj.state,
    };
  }
  // Aceita também um GameState ou SavedRoom direto caso tenha sido exportado manualmente
  if (isValidSavedRoom(obj)) {
    return { version: 1, kind: 'room', exportedAt: Date.now(), room: obj };
  }
  if (isValidGameState(obj)) {
    return { version: 1, kind: 'local', exportedAt: Date.now(), state: obj };
  }

  throw new Error('Este arquivo JSON não corresponde a uma campanha ou sala salva do Mestre de RPG.');
}

export function downloadJsonFile(filename: string, content: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const safeName = filename.toLowerCase().endsWith('.json') ? filename : `${filename}.json`;
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
