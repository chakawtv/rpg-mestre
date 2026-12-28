import type { Attribute, GameState, PlayerCharacter } from '../../types';
import { getItemRollBonus, isHealingItem } from './characters';
import { conditionPenalty } from './RuleEngine';

export interface ActionEvaluation {
  suggestedAttr: Attribute;
  effectiveAttr: Attribute;
  difficulty: number;
  riskLabel: 'Fácil' | 'Normal' | 'Difícil' | 'Muito Difícil';
  attrMod: number;
  itemBonus: number;
  conditionMod: number;
  totalModifier: number;
  isConsumableHeal: boolean;
  coherenceWarning: string | null;
}

const ATTR_STEMS: Record<Attribute, RegExp[]> = {
  forca: [
    /\batac/, /\bgolpe/, /\bquebr/, /\barromb/, /\bempurr/, /\bergu/, /\blut/,
    /\bbloque/, /\bsegur/, /\bderrub/, /\bforç/, /\bforc/, /\besmag/, /\bcarreg/,
  ],
  agilidade: [
    /\besquiv/, /\bcorr/, /\bsalt/, /\bpul/, /\bescal/, /\bfurtiv/, /\bescond/,
    /\bdestranc/, /\bgazua/, /\bmir/, /\batir/, /\besgueir/, /\bsil[êe]nc/, /\broub/,
    /\bdesarm/, /\bdesvi/,
  ],
  mente: [
    /\binvestig/, /\bexamin/, /\bprocur/, /\blupa/, /\bler\b/, /\bdecifr/, /\blembr/,
    /\banalis/, /\bestud/, /\bpista/, /\bobserv/, /\bmagia/, /\bfeiti[çc]/, /\brastre/,
    /\bhack/, /\bexplic/, /\bdeduz/, /\bpesquis/, /\brel[óo]gio/, /\bdi[áa]rio/,
  ],
  presenca: [
    /\bconvenc/, /\bpersuad/, /\bment/, /\bengan/, /\bintimid/, /\bconvers/, /\bpergunt/,
    /\binterrog/, /\bnegoci/, /\bacalm/, /\blider/, /\bpedir/, /\bseduz/, /\bchantag/,
    /\bfalar/, /\bquestion/, /\bdiscurs/,
  ],
};

function scoreAttributes(action: string): Record<Attribute, number> {
  const lower = action.toLowerCase();
  const scores: Record<Attribute, number> = { forca: 0, agilidade: 0, mente: 0, presenca: 0 };
  (Object.keys(ATTR_STEMS) as Attribute[]).forEach((attr) => {
    for (const re of ATTR_STEMS[attr]) {
      if (re.test(lower)) scores[attr] += 1;
    }
  });
  return scores;
}

export function inferAttribute(action: string, fallback?: Attribute): Attribute {
  const scores = scoreAttributes(action);
  let best: Attribute = fallback ?? 'mente';
  let bestScore = 0;
  for (const attr of ['forca', 'agilidade', 'mente', 'presenca'] as Attribute[]) {
    if (scores[attr] > bestScore) {
      bestScore = scores[attr];
      best = attr;
    }
  }
  return best;
}

function isRealisticLore(state: GameState): boolean {
  const lore = state.lore;
  if (!lore) return false;
  const realisticTone =
    lore.tone.includes('Mistério') ||
    lore.tone.includes('Drama') ||
    lore.tone.includes('Suspense') ||
    lore.tone.includes('Romance');
  if (!realisticTone) return false;

  const corpus = `${lore.setting} ${lore.passages.join(' ')}`.toLowerCase();
  const supernatural = /magia|feiti[çc]|drag[ãa]o|arcano|dem[ôo]nio|fantasma|ritual|vampiro|lobisomem|feiti[çc]aria|laser|nave espacial/;
  return !supernatural.test(corpus);
}

function riskFromDelta(delta: number, isD20: boolean): ActionEvaluation['riskLabel'] {
  if (delta <= -1) return 'Fácil';
  if (delta >= (isD20 ? 5 : 3)) return 'Muito Difícil';
  if (delta >= (isD20 ? 2 : 2)) return 'Difícil';
  return 'Normal';
}

export function evaluateAction(params: {
  action: string;
  state: GameState;
  actor: PlayerCharacter;
  chosenAttr?: Attribute | 'auto';
  itemName?: string;
}): ActionEvaluation {
  const { action, state, actor, chosenAttr = 'auto', itemName } = params;
  const lower = action.toLowerCase();
  const isD20 = state.rules.id === 'd20_light';
  const base = state.rules.defaultDifficulty;

  const scores = scoreAttributes(action);
  const suggestedAttr = inferAttribute(action, state.pendingChallenge?.attribute);
  const effectiveAttr = chosenAttr === 'auto' ? suggestedAttr : chosenAttr;

  let delta = 0;

  // Ajuste dinâmico de dificuldade pelo risco da intenção
  if (/\bsozinho contra\b|\bimposs[íi]vel\b|\bdestruir tudo\b|\bmatar\b|\bexplodir\b/.test(lower)) {
    delta += isD20 ? 5 : 3;
  } else if (
    /\bsil[êe]nc|\bsem ser visto\b|\bdesarm|\bcombate|\bsaltar|\benganar|\bfor[çc]ar|\barrombar|\bembosc|\bescalar/.test(
      lower,
    )
  ) {
    delta += isD20 ? 3 : 2;
  } else if (/\bobserv|\bescut|\bolhar|\bpergunt|\bexamin.*calma|\bcuidadosamente\b/.test(lower)) {
    delta -= 2;
  }

  // Penalidade se o jogador forçar um atributo muito desalinhado com a ação
  if (chosenAttr !== 'auto' && chosenAttr !== suggestedAttr && scores[suggestedAttr] >= 1 && scores[chosenAttr] === 0) {
    delta += 2;
  }

  // Checagem de coerência de universo (ex.: magia em romance/suspense realista)
  let coherenceWarning: string | null = null;
  if (
    isRealisticLore(state) &&
    /\bbola de fogo\b|\bfeiti[çc]o\b|\bteletransport|\bmagia\b|\braio laser\b|\bvoar\b|\blan[çc]ar chama\b/.test(
      lower,
    )
  ) {
    coherenceWarning =
      'Esta história parece realista até o capítulo lido: ações sobrenaturais terão dificuldade muito alta (+4).';
    delta += 4;
  }

  const difficulty = Math.max(5, Math.min(isD20 ? 22 : 14, base + delta));
  const riskLabel = riskFromDelta(difficulty - base, isD20);

  const hasItem = Boolean(
    itemName && actor.inventory.some((i) => i.name === itemName && i.qty > 0),
  );
  const isConsumableHeal = Boolean(hasItem && itemName && isHealingItem(itemName));
  const attrMod = actor.attributes[effectiveAttr];
  const conditionMod = conditionPenalty(actor, effectiveAttr);
  const itemBonus =
    hasItem && !isConsumableHeal ? getItemRollBonus(itemName, effectiveAttr, action) : 0;

  return {
    suggestedAttr,
    effectiveAttr,
    difficulty,
    riskLabel,
    attrMod,
    itemBonus,
    conditionMod,
    totalModifier: attrMod + itemBonus + conditionMod,
    isConsumableHeal,
    coherenceWarning,
  };
}
