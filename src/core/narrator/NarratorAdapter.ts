import type { NarratorRequest, NarratorResponse } from '../../types';

export interface NarratorAdapter {
  narrate(req: NarratorRequest): Promise<NarratorResponse>;
}

/** Valida JSON estrito vindo de um LLM. Lança erro se o contrato não for respeitado. */
export function parseNarratorJson(raw: string): NarratorResponse {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  const obj = JSON.parse(raw.slice(start, end + 1));
  if (typeof obj.narration !== 'string') throw new Error('narration ausente');
  if (!Array.isArray(obj.stateChanges)) throw new Error('stateChanges ausente');
  return {
    narration: obj.narration,
    requestedTest: obj.requestedTest ?? null,
    stateChanges: obj.stateChanges,
  };
}

export const NARRATOR_JSON_INSTRUCTIONS = `Responda APENAS com JSON:
{"narration": string, "requestedTest": {"attribute":"forca|agilidade|mente|presenca","difficulty":number,"reason":string}|null,
 "stateChanges": [{"type":"hp","playerId":string,"delta":number} | {"type":"condition_add"|"condition_remove","playerId":string,"condition":string} | {"type":"item_add","playerId":string,"name":string,"qty":number}]}`;

/** Esqueleto para LLM real: injete a função de chamada (Gemini/OpenAI/local). */
export class LlmNarrator implements NarratorAdapter {
  private complete: (system: string, user: string) => Promise<string>;
  constructor(complete: (system: string, user: string) => Promise<string>) {
    this.complete = complete;
  }
  async narrate(req: NarratorRequest): Promise<NarratorResponse> {
    const system = `Você é o Mestre de RPG. Use somente o JSON de cena fornecido. ${NARRATOR_JSON_INSTRUCTIONS}`;
    return parseNarratorJson(await this.complete(system, JSON.stringify(req)));
  }
}
