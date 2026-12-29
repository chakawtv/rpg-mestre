import type { RuleProfile, RuleProfileId } from '../../types';

export const PROFILES: Record<RuleProfileId, RuleProfile> = {
  d20_light: {
    id: 'd20_light',
    name: 'D20 Aventura',
    description: '1d20 + atributo contra dificuldade. 20 crítico, 1 falha crítica.',
    dice: { count: 1, sides: 20 },
    resolution: 'target',
    defaultDifficulty: 12,
    startingHp: 20,
    attributeRange: [-1, 4],
    keywords: ['espada', 'dragão', 'dragao', 'magia', 'reino', 'masmorra', 'guerreiro', 'aventura'],
  },
  narrative_2d6: {
    id: 'narrative_2d6',
    name: '2d6 Narrativo',
    description: '2d6 + atributo: 10+ sucesso total, 7–9 sucesso parcial, 6- falha.',
    dice: { count: 2, sides: 6 },
    resolution: 'bands',
    defaultDifficulty: 7,
    startingHp: 12,
    attributeRange: [-1, 3],
    keywords: [
      'amor', 'drama', 'família', 'familia', 'escola', 'romance', 'amizade', 'sentimento',
      'conversa', 'olhar', 'promessa', 'lembrança', 'lembranca', 'casa', 'quarto', 'café',
      'cafe', 'carta', 'foto', 'vida',
    ],
  },
  investigation: {
    id: 'investigation',
    name: 'Investigação/Suspense',
    description: '2d6 + atributo contra dificuldade; HP baixo, foco em pistas e tensão.',
    dice: { count: 2, sides: 6 },
    resolution: 'target',
    defaultDifficulty: 8,
    startingHp: 8,
    attributeRange: [0, 3],
    keywords: [
      'crime', 'detetive', 'assassinato', 'mistério', 'misterio', 'pista', 'suspeito', 'terror',
      'sombra', 'segredo', 'evidência', 'evidencia', 'arquivo', 'relatório', 'relatorio',
      'desaparec', 'investig',
    ],
  },
};

export const PROFILE_LIST = Object.values(PROFILES);

/** Escolhe o perfil cujas palavras-chave mais aparecem no texto. Empate → d20_light. */
export function detectProfile(text: string): RuleProfileId {
  const t = text.toLowerCase();
  let best: RuleProfileId = 'd20_light';
  let bestScore = 0;
  for (const p of PROFILE_LIST) {
    const score = p.keywords.reduce((s, k) => s + (t.split(k).length - 1), 0);
    if (score > bestScore) {
      bestScore = score;
      best = p.id;
    }
  }
  return best;
}
