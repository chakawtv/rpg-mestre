import type {
  Attribute,
  Condition,
  NarratorRequest,
  NarratorResponse,
  PendingChallenge,
  StateChange,
} from '../../types';

export interface NarratorAdapter {
  narrate(req: NarratorRequest): Promise<NarratorResponse>;
}

const VALID_ATTRS = new Set<Attribute>(['forca', 'agilidade', 'mente', 'presenca']);
const VALID_CONDITIONS = new Set<Condition>(['ferido', 'atordoado', 'assustado', 'envenenado']);

function sanitizeRequestedTest(raw: unknown): PendingChallenge | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const attr = VALID_ATTRS.has(r.attribute as Attribute) ? (r.attribute as Attribute) : 'mente';
  const diff = typeof r.difficulty === 'number' && Number.isFinite(r.difficulty) ? Math.round(r.difficulty) : 10;
  const reason = typeof r.reason === 'string' && r.reason.trim() ? r.reason.trim().slice(0, 200) : '';
  if (!reason) return null;
  return { attribute: attr, difficulty: Math.max(5, Math.min(22, diff)), reason };
}

function sanitizeStateChanges(raw: unknown): StateChange[] {
  if (!Array.isArray(raw)) return [];
  const out: StateChange[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    if (typeof c.playerId !== 'string' || !c.playerId) continue;
    if (c.type === 'hp' && typeof c.delta === 'number' && Number.isFinite(c.delta)) {
      out.push({ type: 'hp', playerId: c.playerId, delta: Math.max(-10, Math.min(10, Math.round(c.delta))) });
    } else if (c.type === 'condition_add' && VALID_CONDITIONS.has(c.condition as Condition)) {
      out.push({ type: 'condition_add', playerId: c.playerId, condition: c.condition as Condition });
    } else if (c.type === 'condition_remove' && VALID_CONDITIONS.has(c.condition as Condition)) {
      out.push({ type: 'condition_remove', playerId: c.playerId, condition: c.condition as Condition });
    } else if (c.type === 'item_add' && typeof c.name === 'string' && c.name.trim()) {
      out.push({
        type: 'item_add',
        playerId: c.playerId,
        name: c.name.trim().slice(0, 48),
        qty: typeof c.qty === 'number' && c.qty > 0 ? Math.min(9, Math.round(c.qty)) : 1,
      });
    } else if (c.type === 'item_remove' && typeof c.name === 'string' && c.name.trim()) {
      out.push({
        type: 'item_remove',
        playerId: c.playerId,
        name: c.name.trim().slice(0, 48),
        qty: typeof c.qty === 'number' && c.qty > 0 ? Math.min(9, Math.round(c.qty)) : 1,
      });
    }
  }
  return out;
}

/** Valida e sanitiza JSON estrito vindo de um LLM. Lança erro se o núcleo do contrato faltar. */
export function parseNarratorJson(raw: string): NarratorResponse {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Resposta da IA não contém JSON válido.');
  }
  const obj = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  if (typeof obj.narration !== 'string' || !obj.narration.trim()) {
    throw new Error('narration ausente');
  }
  if (!Array.isArray(obj.stateChanges)) {
    throw new Error('stateChanges ausente');
  }
  return {
    narration: obj.narration.trim(),
    requestedTest: sanitizeRequestedTest(obj.requestedTest),
    stateChanges: sanitizeStateChanges(obj.stateChanges),
    newFact: typeof obj.newFact === 'string' && obj.newFact.trim() ? obj.newFact.trim().slice(0, 140) : null,
  };
}

export const NARRATOR_JSON_INSTRUCTIONS = `Responda APENAS com JSON válido neste formato:
{"narration": string,
 "requestedTest": {"attribute":"forca|agilidade|mente|presenca","difficulty":number,"reason":string}|null,
 "newFact": string|null,
 "stateChanges": [{"type":"hp","playerId":string,"delta":number} | {"type":"condition_add"|"condition_remove","playerId":string,"condition":"ferido|atordoado|assustado|envenenado"} | {"type":"item_add"|"item_remove","playerId":string,"name":string,"qty":number}]}`;

/** Esqueleto para LLM real: injete a função de chamada (Gemini/OpenAI/local). */
export class LlmNarrator implements NarratorAdapter {
  private complete: (system: string, user: string) => Promise<string>;
  constructor(complete: (system: string, user: string) => Promise<string>) {
    this.complete = complete;
  }
  async narrate(req: NarratorRequest): Promise<NarratorResponse> {
    const system = `Você é o Mestre de RPG. Use somente o JSON de cena e os trechos canônicos fornecidos (nunca dê spoiler). ${NARRATOR_JSON_INSTRUCTIONS}`;
    return parseNarratorJson(await this.complete(system, JSON.stringify(req)));
  }
}
