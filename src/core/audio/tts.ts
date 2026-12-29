/**
 * Sistema de leitura em voz alta (Web Speech API, gratuito e offline)
 * com curadoria de vozes naturais/neurais em Português (Brasil) e Inglês,
 * detecção automática de idioma e fila por sentenças para evitar cortes no Android/Chrome.
 */

export type VoiceLangPref = 'auto' | 'pt-BR' | 'en-US';

export interface VoiceConfig {
  enabled: boolean;
  lang: VoiceLangPref;
  voiceURIPt: string;
  voiceURIEn: string;
  rate: number;
}

export interface CuratedVoice {
  voice: SpeechSynthesisVoice;
  label: string;
  quality: number;
}

const VOICE_CONFIG_KEY = 'rpgmestre:voice_config:v1';

export const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  enabled: true,
  lang: 'auto',
  voiceURIPt: '',
  voiceURIEn: '',
  rate: 1.0,
};

let activeQueueToken = 0;

export function isTtsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

export function loadVoiceConfig(): VoiceConfig {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      const raw = globalThis.localStorage.getItem(VOICE_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<VoiceConfig>;
        const lang: VoiceLangPref =
          parsed.lang === 'pt-BR' || parsed.lang === 'en-US' || parsed.lang === 'auto'
            ? parsed.lang
            : 'auto';
        const rate =
          typeof parsed.rate === 'number' && Number.isFinite(parsed.rate)
            ? Math.max(0.75, Math.min(1.4, parsed.rate))
            : 1.0;
        return {
          enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
          lang,
          voiceURIPt: typeof parsed.voiceURIPt === 'string' ? parsed.voiceURIPt : '',
          voiceURIEn: typeof parsed.voiceURIEn === 'string' ? parsed.voiceURIEn : '',
          rate,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_VOICE_CONFIG };
}

export function saveVoiceConfig(cfg: VoiceConfig): void {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(VOICE_CONFIG_KEY, JSON.stringify(cfg));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function subscribeVoices(onChange: () => void): () => void {
  if (!isTtsSupported()) return () => {};
  try {
    window.speechSynthesis.getVoices();
  } catch {
    // ignore
  }
  const handler = () => onChange();
  window.speechSynthesis.addEventListener?.('voiceschanged', handler);
  const prev = window.speechSynthesis.onvoiceschanged;
  if (!window.speechSynthesis.addEventListener) {
    window.speechSynthesis.onvoiceschanged = handler;
  }
  return () => {
    window.speechSynthesis.removeEventListener?.('voiceschanged', handler);
    if (!window.speechSynthesis.addEventListener && window.speechSynthesis.onvoiceschanged === handler) {
      window.speechSynthesis.onvoiceschanged = prev ?? null;
    }
  };
}

function scoreVoice(voice: SpeechSynthesisVoice, langGroup: 'pt' | 'en'): number {
  const lang = voice.lang.toLowerCase();
  const name = voice.name.toLowerCase();
  let score = 0;

  if (langGroup === 'pt') {
    if (lang === 'pt-br' || lang.startsWith('pt-br') || lang.includes('pt_br')) score += 50;
    else if (lang.startsWith('pt')) score += 15;
    else return -999;
  } else {
    if (lang === 'en-us' || lang.includes('en_us') || lang === 'en-gb' || lang.includes('en_gb')) score += 50;
    else if (lang.startsWith('en')) score += 25;
    else return -999;
  }

  if (/\b(natural|neural)\b/i.test(name)) score += 45;
  if (/(google|online|enhanced|premium|siri|francisca|antonio|thalita|ava|andrew|ryan|sonia|aria|jenny|luciana|samantha|daniel)/i.test(name)) {
    score += 30;
  }
  if (voice.localService === false) score += 10;
  if (/(espeak|compact|eloquence|festival)/i.test(name)) score -= 15;

  return score;
}

export function listCuratedVoices(langGroup: 'pt' | 'en'): CuratedVoice[] {
  if (!isTtsSupported()) return [];
  let voices: SpeechSynthesisVoice[] = [];
  try {
    voices = window.speechSynthesis.getVoices();
  } catch {
    return [];
  }

  const ranked = voices
    .map((voice) => ({ voice, quality: scoreVoice(voice, langGroup) }))
    .filter((item) => item.quality > -500)
    .sort((a, b) => b.quality - a.quality || a.voice.name.localeCompare(b.voice.name));

  return ranked.map(({ voice, quality }) => {
    const cleanName = voice.name
      .replace(/^Microsoft\s+/i, '')
      .replace(/\s+Online\s+\(Natural\)\s*/i, ' Natural ')
      .replace(/\s*-\s*(Portuguese \(Brazil\)|Português \(Brasil\)|English \(United States\)|English \(United Kingdom\))/i, '')
      .trim();
    const star = quality >= 80 ? '★ ' : '';
    return {
      voice,
      quality,
      label: `${star}${cleanName} (${voice.lang})`,
    };
  });
}

export function detectTextLanguage(
  text: string,
  fallback: 'pt-BR' | 'en-US' = 'pt-BR',
): 'pt-BR' | 'en-US' {
  const tokens = text.toLowerCase().match(/[a-zà-ý]+/g) ?? [];
  if (tokens.length === 0) return fallback;
  const enWords = new Set(['the', 'and', 'that', 'with', 'from', 'have', 'this', 'they', 'were', 'their', 'would', 'into', 'was', 'his', 'her', 'you', 'your', 'not']);
  const ptWords = new Set(['que', 'não', 'nao', 'para', 'uma', 'com', 'por', 'mais', 'como', 'mas', 'dos', 'das', 'está', 'esta', 'foi', 'seu', 'sua', 'você', 'voce']);
  let en = 0;
  let pt = 0;
  for (const t of tokens) {
    if (enWords.has(t)) en++;
    if (ptWords.has(t)) pt++;
  }
  if (en >= 2 && en > pt * 1.25) return 'en-US';
  if (pt >= 2 && pt >= en) return 'pt-BR';
  return fallback;
}

/** Limpa marcações técnicas e divide o texto em trechos <= 185 caracteres para leitura fluida no celular. */
export function prepareSpeechChunks(text: string): string[] {
  const cleaned = text
    .replace(/\[[^\]]{1,48}\]/g, ' ')
    .replace(/[“”"«»]/g, '')
    .replace(/[—–]/g, ', ')
    .replace(/•/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];
  const sentences = cleaned.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const chunks: string[] = [];

  const pushWrapped = (segment: string) => {
    let rest = segment.trim();
    while (rest.length > 185) {
      const slice = rest.slice(0, 185);
      const comma = slice.lastIndexOf(', ');
      const space = slice.lastIndexOf(' ');
      const cut = comma > 80 ? comma + 1 : space > 60 ? space : 185;
      chunks.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    if (rest) chunks.push(rest);
  };

  let buf = '';
  for (const s of sentences) {
    if (s.length > 185) {
      if (buf) {
        chunks.push(buf);
        buf = '';
      }
      pushWrapped(s);
    } else if (!buf) {
      buf = s;
    } else if (buf.length + 1 + s.length <= 185) {
      buf = `${buf} ${s}`;
    } else {
      chunks.push(buf);
      buf = s;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export function stopTts(): void {
  activeQueueToken += 1;
  if (!isTtsSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore speech synthesis cancellation errors
  }
}

export interface SpeakOptions {
  preferredLang?: 'pt-BR' | 'en-US';
  forceLang?: 'pt-BR' | 'en-US';
  onEnd?: () => void;
}

export function speakStory(text: string, opts: SpeakOptions = {}): boolean {
  if (!isTtsSupported()) return false;
  const chunks = prepareSpeechChunks(text);
  if (chunks.length === 0) return false;

  const cfg = loadVoiceConfig();
  const targetLang: 'pt-BR' | 'en-US' =
    opts.forceLang ??
    (cfg.lang !== 'auto' ? cfg.lang : detectTextLanguage(text, opts.preferredLang ?? 'pt-BR'));

  const group: 'pt' | 'en' = targetLang === 'en-US' ? 'en' : 'pt';
  const curated = listCuratedVoices(group);
  const savedURI = group === 'pt' ? cfg.voiceURIPt : cfg.voiceURIEn;
  const chosenVoice =
    (savedURI ? curated.find((c) => c.voice.voiceURI === savedURI)?.voice : undefined) ??
    curated[0]?.voice;

  stopTts();
  const myToken = activeQueueToken;

  let index = 0;
  const speakNext = () => {
    if (myToken !== activeQueueToken) return;
    if (index >= chunks.length) {
      opts.onEnd?.();
      return;
    }
    const piece = chunks[index++];
    try {
      const utterance = new window.SpeechSynthesisUtterance(piece);
      utterance.lang = chosenVoice?.lang || targetLang;
      utterance.rate = cfg.rate;
      utterance.pitch = 1.0;
      if (chosenVoice) utterance.voice = chosenVoice;
      utterance.onend = () => speakNext();
      utterance.onerror = () => speakNext();
      window.speechSynthesis.speak(utterance);
    } catch {
      opts.onEnd?.();
    }
  };

  speakNext();
  return true;
}

export function speakPtBr(text: string, onEnd?: () => void): boolean {
  return speakStory(text, { preferredLang: 'pt-BR', onEnd });
}
