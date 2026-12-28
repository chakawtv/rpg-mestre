import { describe, expect, it } from 'vitest';
import { advanceTurn, rollDice } from './RuleEngine';
import { detectProfile, PROFILES } from './profiles';
import { cleanText, splitChapters, limitToChapter } from '../parser/cleanText';
import type { GameState } from '../../types';

const mk = (n: number, activeIndex: number): GameState => ({
  rules: PROFILES.d20_light, lore: null, activeIndex, turn: 1, seed: 1, log: [],
  players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: '', archetype: '', attributes: { forca: 0, agilidade: 0, mente: 0, presenca: 0 }, hp: 5, maxHp: 5, conditions: [], inventory: [] })),
});

describe('core', () => {
  it('dados são determinísticos', () => {
    expect(rollDice(3, 6, 7)).toEqual(rollDice(3, 6, 7));
  });
  it('fila de turnos passa pelo Mestre', () => {
    expect(advanceTurn(mk(2, 0))).toEqual({ activeIndex: 1, turn: 1 });
    expect(advanceTurn(mk(2, 1))).toEqual({ activeIndex: -1, turn: 1 });
    expect(advanceTurn(mk(2, -1))).toEqual({ activeIndex: 0, turn: 2 });
  });
  it('detecta perfil', () => {
    expect(detectProfile('o detetive achou uma pista do crime')).toBe('investigation');
  });
  it('parser limpa e divide', () => {
    const t = cleanText('Capítulo 1\nOlá\n\n\n\n12\nCapítulo 2\nFim');
    const ch = splitChapters(t);
    expect(ch).toHaveLength(2);
    expect(limitToChapter(ch, 1)).toHaveLength(1);
  });
});
