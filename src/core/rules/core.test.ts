import { describe, expect, it } from 'vitest';
import { advanceTurn, rollDice } from './RuleEngine';
import { detectProfile, PROFILES } from './profiles';
import { DEFAULT_DRAFTS, makePlayersFromDrafts } from './characters';
import { cleanText, splitChapters, limitToChapter } from '../parser/cleanText';
import { extractLore } from '../lore/extractLore';
import { SAMPLE_STORIES } from '../lore/sampleStories';
import { createInitialLog, MockNarrator } from '../narrator/MockNarrator';
import {
  clearLocalCampaign,
  deleteHostedRoom,
  listHostedRooms,
  loadLocalCampaign,
  replaceHostedRoomCode,
  saveHostedRoom,
  saveLocalCampaign,
} from '../storage/campaignCache';
import { act, createRoom, joinRoom, restoreRoom, startGame, toSavedRoom } from '../multiplayer/room';
import type { GameState } from '../../types';

const mk = (n: number, activeIndex: number): GameState => ({
  rules: PROFILES.d20_light,
  lore: null,
  activeIndex,
  turn: 1,
  seed: 1,
  log: [],
  players: Array.from({ length: n }, (_, i) => ({
    id: `p${i}`,
    name: '',
    archetype: '',
    attributes: { forca: 0, agilidade: 0, mente: 0, presenca: 0 },
    hp: 5,
    maxHp: 5,
    conditions: [],
    inventory: [],
  })),
});

describe('core rules & characters', () => {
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

  it('cria de 1 a 4 jogadores respeitando nomes, arquétipos e limites da regra', () => {
    const customDrafts = [
      { name: 'Ana', archetype: 'Detetive' },
      { name: 'Beto', archetype: 'Diplomata' },
      { name: 'Caio', archetype: 'Ladino' },
      { name: 'Dora', archetype: 'Guerreiro' },
    ];
    for (const count of [1, 2, 3, 4]) {
      const party = makePlayersFromDrafts(customDrafts, count, PROFILES.investigation);
      expect(party).toHaveLength(count);
      expect(party[0].name).toBe('Ana');
      expect(party[0].archetype).toBe('Detetive');
      expect(party[0].maxHp).toBe(PROFILES.investigation.startingHp);
      expect(party[0].attributes.mente).toBeLessThanOrEqual(PROFILES.investigation.attributeRange[1]);
    }
    expect(makePlayersFromDrafts(DEFAULT_DRAFTS, 99, PROFILES.d20_light)).toHaveLength(4);
    expect(makePlayersFromDrafts(DEFAULT_DRAFTS, 0, PROFILES.d20_light)).toHaveLength(1);
  });
});

describe('parser & lore anti-spoiler', () => {
  it('limpa ruído e divide capítulos explícitos', () => {
    const t = cleanText('Capítulo 1\nOlá\n\n\n\n12\n- 13 -\nPágina 14\nCapítulo 2\nFim');
    const ch = splitChapters(t);
    expect(ch).toHaveLength(2);
    expect(limitToChapter(ch, 1)).toHaveLength(1);
    expect(t).not.toContain('Página 14');
    expect(t).not.toContain('- 13 -');
  });

  it('divide texto longo sem cabeçalhos em blocos para anti-spoiler', () => {
    const para = 'Um vento frio atravessou o corredor antigo enquanto passos ecoavam lá fora. '.repeat(8);
    const longText = [para, para, para, para].join('\n\n');
    const blocks = splitChapters(longText);
    expect(blocks.length).toBeGreaterThanOrEqual(2);
    expect(blocks[0].title).toBe('Parte 1');
  });

  it('extrai LorePack respeitando estritamente o limite anti-spoiler', () => {
    const raw = `Capítulo 1: A Chegada
Helena entrou no porto sob neblina densa procurando uma chave de latão junto a Caio.
Helena conversou com Caio perto do farol enquanto observavam as barcas paradas.

Capítulo 2: A Torre
Na torre do farol, Helena encontrou uma carta rasgada e um bilhete para Caio.

Capítulo 3: Revelação Secreta
O traidor absoluto era Zorgath Malvado, escondendo o Diadema Quântico na cripta secreta.`;

    const chapters = splitChapters(cleanText(raw));
    const lore = extractLore({
      title: 'Teste Anti-Spoiler',
      chapters,
      chapterLimit: 2,
    });

    expect(lore.chapterLimit).toBe(2);
    expect(lore.totalChapters).toBe(3);
    expect(lore.npcs.length).toBeGreaterThanOrEqual(3);
    expect(lore.hooks).toHaveLength(3);
    const serialized = JSON.stringify(lore);
    expect(serialized).not.toContain('Zorgath');
    expect(serialized).not.toContain('Diadema Quântico');
  });

  it('integra LorePack no prólogo e no MockNarrator', async () => {
    const sample = SAMPLE_STORIES[0];
    const chapters = splitChapters(cleanText(sample.rawText));
    const lore = extractLore({ title: sample.title, chapters, chapterLimit: 2 });
    expect(lore.suggestedRules).toBe('investigation');

    const init = createInitialLog(lore, PROFILES.investigation);
    expect(init.log[0].kind).toBe('prologue');
    expect(init.pendingChallenge).toBeTruthy();

    const narrator = new MockNarrator();
    const res = await narrator.narrate({
      scene: { lore, players: [], turn: 1, rules: 'investigation' },
      actor: makePlayersFromDrafts(DEFAULT_DRAFTS, 1, PROFILES.investigation)[0],
      action: lore.hooks[0],
      roll: { dice: [6, 6], modifier: 2, total: 14, difficulty: 8, outcome: 'critico' },
    });
    expect(res.narration).toContain('Acerto crítico');
    expect(res.stateChanges.some((c) => c.type === 'item_add')).toBe(true);
  });
});

describe('room cache & reconnection', () => {
  it('salva, lista, restaura, substitui código e exclui sala hospedada', async () => {
    const sample = SAMPLE_STORIES[1];
    const chapters = splitChapters(cleanText(sample.rawText));
    const lore = extractLore({ title: sample.title, chapters, chapterLimit: 1 });

    const room = createRoom('ABC23', 'Ana', 'auto', {
      archetype: 'Mago',
      maxPlayers: 2,
      lore,
    });
    expect(room.state.rules.id).toBe('d20_light');
    expect(room.maxPlayers).toBe(2);

    const joined = joinRoom(room, 'Beto', 'Ladino');
    expect('playerId' in joined).toBe(true);
    const full = joinRoom(room, 'Caio', 'Guerreiro');
    expect('error' in full).toBe(true);

    expect(startGame(room, room.hostId)).toBeNull();
    const narrator = new MockNarrator();
    expect(await act(room, room.hostId, 'Abrir o portão', 'forca', narrator)).toBeNull();

    // Persistência e restauração
    saveHostedRoom(toSavedRoom(room));
    const listed = listHostedRooms();
    expect(listed[0].code).toBe('ABC23');
    expect(listed[0].state.lore?.title).toBe(sample.title);

    const restored = restoreRoom(listed[0]);
    expect(restored.phase).toBe('playing');
    expect(restored.state.players).toHaveLength(2);
    expect(restored.state.activeIndex).toBe(1);

    // Reconexão do convidado pelo mesmo nome durante a partida
    const reconnect = joinRoom(restored, 'beto', 'Guerreiro');
    expect(reconnect).toEqual({ playerId: 'p2', reconnected: true });

    // Rotação de código preservando cache
    replaceHostedRoomCode('ABC23', { ...toSavedRoom(restored), code: 'XYZ89' });
    expect(listHostedRooms().some((r) => r.code === 'ABC23')).toBe(false);
    expect(listHostedRooms().some((r) => r.code === 'XYZ89')).toBe(true);

    deleteHostedRoom('XYZ89');
    expect(listHostedRooms().some((r) => r.code === 'XYZ89')).toBe(false);

    // Cache de campanha local
    saveLocalCampaign(restored.state);
    expect(loadLocalCampaign()?.players[0].name).toBe('Ana');
    clearLocalCampaign();
    expect(loadLocalCampaign()).toBeNull();
  });
});
