import type { LorePack, NarratorRequest, NarratorResponse } from '../../types';
import { retrieveRelevantChunks } from '../lore/storyRag';
import { NARRATOR_JSON_INSTRUCTIONS, parseNarratorJson, type NarratorAdapter } from './NarratorAdapter';
import { MockNarrator } from './MockNarrator';

export interface AiNarratorConfig {
  enabled: boolean;
  apiKey: string;
  model: string;
}

const AI_CONFIG_KEY = 'rpgmestre:ai_config:v1';
const DEFAULT_MODEL = 'gemini-2.5-flash';

export function loadAiConfig(): AiNarratorConfig {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      const raw = globalThis.localStorage.getItem(AI_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AiNarratorConfig>;
        return {
          enabled: Boolean(parsed.enabled),
          apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
          model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : DEFAULT_MODEL,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { enabled: false, apiKey: '', model: DEFAULT_MODEL };
}

export function saveAiConfig(cfg: AiNarratorConfig): void {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(
        AI_CONFIG_KEY,
        JSON.stringify({
          enabled: Boolean(cfg.enabled),
          apiKey: cfg.apiKey.trim(),
          model: cfg.model.trim() || DEFAULT_MODEL,
        }),
      );
    }
  } catch {
    // ignore quota errors
  }
}

export function clearAiConfig(): void {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.removeItem(AI_CONFIG_KEY);
    }
  } catch {
    // ignore
  }
}

export function isAiActive(): boolean {
  const cfg = loadAiConfig();
  return cfg.enabled && cfg.apiKey.trim().length >= 10;
}

export async function callGeminiJson(
  prompt: { system: string; user: string },
  cfg: AiNarratorConfig,
): Promise<string> {
  const model = cfg.model.trim() || DEFAULT_MODEL;
  const key = cfg.apiKey.trim();
  if (!key) throw new Error('Informe uma chave de API do Gemini.');

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: prompt.system }] },
        contents: [{ role: 'user', parts: [{ text: prompt.user }] }],
        generationConfig: {
          temperature: 0.7,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!resp.ok) {
      let detail = `HTTP ${resp.status}`;
      try {
        const errJson = (await resp.json()) as { error?: { message?: string } };
        if (errJson.error?.message) detail = errJson.error.message;
      } catch {
        // ignore body parse failure
      }
      throw new Error(`Gemini falhou (${detail}).`);
    }

    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini retornou resposta vazia.');
    return text;
  } finally {
    clearTimeout(timeout);
  }
}

export async function testGeminiConnection(cfg: AiNarratorConfig): Promise<string> {
  const raw = await callGeminiJson(
    {
      system: 'Responda apenas com {"ok": true, "msg": "Conexão validada"}.',
      user: 'Teste rápido.',
    },
    cfg,
  );
  const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) as { msg?: string };
  return parsed.msg || 'Conexão validada com sucesso!';
}

/**
 * Narrador inteligente: sempre roda Mini-RAG local (BM25) nos capítulos permitidos.
 * Se o usuário ativar o Gemini com sua própria chave, usa a IA real com fallback seguro ao MockNarrator.
 */
export class SmartNarrator implements NarratorAdapter {
  private fallback = new MockNarrator();
  private onWarning?: (msg: string) => void;

  constructor(onWarning?: (msg: string) => void) {
    this.onWarning = onWarning;
  }

  async narrate(req: NarratorRequest): Promise<NarratorResponse> {
    const ragChunks = retrieveRelevantChunks(
      req.scene.lore,
      `${req.action} ${req.itemUsed ?? ''}`,
      3,
      req.scene.lore?.blindMode ? 1 : undefined,
    );
    const retrievedPassages =
      req.retrievedPassages && req.retrievedPassages.length > 0
        ? req.retrievedPassages
        : ragChunks.map((c) => `[${c.chapterTitle}] ${c.text}`);

    const enrichedReq: NarratorRequest = {
      ...req,
      retrievedPassages,
    };

    const cfg = loadAiConfig();
    if (!cfg.enabled || cfg.apiKey.trim().length < 10) {
      return this.fallback.narrate(enrichedReq);
    }

    const lore = req.scene.lore;
    const system = [
      'Você é um Mestre de RPG de mesa em português do Brasil, conciso, imersivo e fiel à história carregada.',
      'Regras rígidas:',
      '- NUNCA revele acontecimentos além dos trechos canônicos fornecidos (anti-spoiler absoluto).',
      lore?.blindMode
        ? '- Os jogadores NÃO leram nenhum capítulo do livro. Narre a história como uma campanha de RPG viva, permitindo que as escolhas e dados mudem livremente os rumos (mesmo que divirja do livro) e NUNCA antecipe o final canônico antes do desfecho.'
        : '',
      '- Respeite o resultado dos dados fornecido (crítico, sucesso, sucesso_parcial, falha, falha_critica).',
      '- Escreva de 2 a 4 frases vivas e coerentes com o tom do universo.',
      '- Preencha "newFact" com 1 frase curta apenas quando algo relevante mudar no mundo ou for descoberto.',
      '- Use "stateChanges" apenas para efeitos coerentes (ex.: perda de HP em falha, cura, ganho de item da cena, condição).',
      NARRATOR_JSON_INSTRUCTIONS,
    ]
      .filter(Boolean)
      .join('\n');

    const payload = {
      historia: lore
        ? {
            titulo: lore.title,
            tom: lore.tone,
            cenario: lore.setting,
            capitulosLiberados: lore.blindMode
              ? `Modo Descoberta (0 lidos de ${lore.totalChapters} — progressão livre)`
              : `1-${lore.chapterLimit} de ${lore.totalChapters}`,
            npcs: lore.npcs.slice(0, 6).map((n) => ({ nome: n.name, objetivo: n.goal })),
          }
        : 'Campanha livre de RPG',
      trechosRelevantesDoLivro: retrievedPassages,
      fatosJaOcorridosNaMesa: req.scene.worldFacts ?? [],
      estadoDaTrama: req.scene.plotSummary ?? null,
      localAtual: req.scene.location ?? null,
      turno: req.scene.turn,
      regras: req.scene.rules,
      grupo: req.scene.players.map((p) => ({
        id: p.id,
        nome: p.name,
        arquetipo: p.archetype,
        hp: `${p.hp}/${p.maxHp}`,
        condicoes: p.conditions,
      })),
      acaoAtual: {
        playerId: req.actor.id,
        nome: req.actor.name,
        arquetipo: req.actor.archetype,
        acao: req.action,
        itemUsado: req.itemUsed ?? null,
        avisoCoerencia: req.coherenceNote ?? null,
      },
      resultadoDosDados: req.roll ?? null,
    };

    try {
      const raw = await callGeminiJson({ system, user: JSON.stringify(payload) }, cfg);
      return parseNarratorJson(raw);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'erro desconhecido';
      this.onWarning?.(`IA indisponível (${reason}). Usando Mini-RAG offline neste turno.`);
      return this.fallback.narrate(enrichedReq);
    }
  }
}

/** Refina o Lore Pack extraído localmente usando Gemini, estritamente sobre trechos anti-spoiler. */
export async function refineLoreWithGemini(lore: LorePack): Promise<LorePack> {
  const cfg = loadAiConfig();
  if (!cfg.enabled || cfg.apiKey.trim().length < 10) {
    throw new Error('Ative e configure sua chave Gemini no botão Mestre IA antes de refinar.');
  }

  const excerpts = (lore.chunks && lore.chunks.length > 0
    ? lore.chunks.slice(0, 18).map((c) => `[${c.chapterTitle}] ${c.text}`)
    : lore.passages.slice(0, 10)
  ).join('\n\n');

  const system = `Você analisa trechos de uma história (já filtrados sem spoilers) e devolve um JSON refinado de Lore Pack para RPG de mesa em português do Brasil.
Responda APENAS com JSON:
{"tone": string, "setting": string, "openingScene": string, "npcs": [{"name":string,"goal":string,"secret":string}], "hooks": [string, string, string]}`;

  const user = JSON.stringify({
    titulo: lore.title,
    capitulosLiberados: `1-${lore.chapterLimit} de ${lore.totalChapters}`,
    trechosPermitidos: excerpts,
  });

  const raw = await callGeminiJson({ system, user }, cfg);
  const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) as {
    tone?: string;
    setting?: string;
    openingScene?: string;
    npcs?: Array<{ name?: string; goal?: string; secret?: string }>;
    hooks?: string[];
  };

  const npcs =
    Array.isArray(parsed.npcs) && parsed.npcs.length >= 2
      ? parsed.npcs
          .filter((n) => typeof n.name === 'string' && n.name.trim())
          .slice(0, 6)
          .map((n, i) => ({
            id: `npc-ai-${i + 1}`,
            name: n.name!.trim(),
            goal: typeof n.goal === 'string' && n.goal.trim() ? n.goal.trim() : 'Envolvido nos acontecimentos atuais.',
            secret: typeof n.secret === 'string' && n.secret.trim() ? n.secret.trim() : 'Guarda informações decisivas.',
          }))
      : lore.npcs;

  const hooks =
    Array.isArray(parsed.hooks) && parsed.hooks.length >= 3
      ? parsed.hooks.slice(0, 3).map((h) => String(h).trim()).filter(Boolean)
      : lore.hooks;

  return {
    ...lore,
    tone: typeof parsed.tone === 'string' && parsed.tone.trim() ? parsed.tone.trim() : lore.tone,
    setting: typeof parsed.setting === 'string' && parsed.setting.trim() ? parsed.setting.trim() : lore.setting,
    openingScene:
      typeof parsed.openingScene === 'string' && parsed.openingScene.trim()
        ? parsed.openingScene.trim()
        : lore.openingScene,
    npcs,
    hooks: hooks.length === 3 ? hooks : lore.hooks,
  };
}
