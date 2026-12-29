import { describe, expect, it } from 'vitest';
import {
  advanceTurn,
  appendWorldFact,
  applyChange,
  attributeTest,
  conditionPenalty,
  rollDice,
} from './RuleEngine';
import { detectProfile, PROFILES } from './profiles';
import {
  DEFAULT_DRAFTS,
  getArchetypesForTone,
  getItemRollBonus,
  makePlayersFromDrafts,
  protagonistDraftsFromLore,
} from './characters';
import { evaluateAction, inferAttribute } from './actionJudge';
import { cleanText, splitChapters, limitToChapter } from '../parser/cleanText';
import { extractLore } from '../lore/extractLore';
import { retrieveRelevantChunks } from '../lore/storyRag';
import { SAMPLE_STORIES } from '../lore/sampleStories';
import { createInitialLog, MockNarrator } from '../narrator/MockNarrator';
import { parseNarratorJson } from '../narrator/NarratorAdapter';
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

  it('adapta arquétipos ao tom e gera protagonistas da história', () => {
    const mysteryArchs = getArchetypesForTone('Mistério & Suspense');
    expect(mysteryArchs.some((a) => a.name === 'Detetive')).toBe(true);
    expect(mysteryArchs.some((a) => a.name === 'Jornalista')).toBe(true);

    const sample = SAMPLE_STORIES[0];
    const lore = extractLore({
      title: sample.title,
      chapters: splitChapters(cleanText(sample.rawText)),
      chapterLimit: 2,
    });
    const drafts = protagonistDraftsFromLore(lore, 4);
    expect(drafts).toHaveLength(4);
    expect(drafts[0].name).toBe(lore.npcs[0].name);
    expect(mysteryArchs.some((a) => a.name === drafts[0].archetype)).toBe(true);
  });
});

describe('parser, Mini-RAG BM25 & lore anti-spoiler', () => {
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
    const blocks = splitChapters([para, para, para, para].join('\n\n'));
    expect(blocks.length).toBeGreaterThanOrEqual(2);
    expect(blocks[0].title).toBe('Parte 1');
  });

  it('indexa chunks BM25 e respeita estritamente o limite anti-spoiler', () => {
    const sample = SAMPLE_STORIES[0]; // O Farol de Cinzas (cap 3 tem "Esperança" e "inspeção federal")
    const lore = extractLore({
      title: sample.title,
      chapters: splitChapters(cleanText(sample.rawText)),
      chapterLimit: 2,
    });

    expect((lore.chunks ?? []).length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(lore)).not.toContain('Esperança');
    expect(JSON.stringify(lore)).not.toContain('inspeção federal');

    const hits = retrieveRelevantChunks(lore, 'examinar o medalhão partido perto dos degraus', 2);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0].text.toLowerCase()).toContain('medalhão');
  });

  it('integra LorePack no prólogo e no MockNarrator com newFact', async () => {
    const sample = SAMPLE_STORIES[0];
    const lore = extractLore({
      title: sample.title,
      chapters: splitChapters(cleanText(sample.rawText)),
      chapterLimit: 2,
    });
    expect(lore.suggestedRules).toBe('investigation');

    const init = createInitialLog(lore, PROFILES.investigation);
    expect(init.log[0].kind).toBe('prologue');
    expect(init.pendingChallenge).toBeTruthy();

    const narrator = new MockNarrator();
    const res = await narrator.narrate({
      scene: { lore, players: [], turn: 1, rules: 'investigation' },
      actor: makePlayersFromDrafts(DEFAULT_DRAFTS, 1, PROFILES.investigation)[0],
      action: lore.hooks[0],
      itemUsed: 'Lupa',
      roll: { dice: [6, 6], modifier: 4, total: 16, difficulty: 8, outcome: 'critico' },
    });
    expect(res.narration).toContain('Acerto crítico');
    expect(res.narration).toContain('Lupa');
    expect(res.newFact).toBeTruthy();
    expect(res.stateChanges.some((c) => c.type === 'item_add')).toBe(true);
  });

  it('evita falsos personagens em diálogos e locais medievais em histórias cotidianas (O Teste da Bancada)', () => {
    const raw = `Parte 1
— Boa noite, Mateus. Você conseguiu trazer a foto e o caderno?
— Vocês chegaram cedo demais — disse Clara, apoiando a bolsa.
— Depende do que estiver escrito ali.
— Preciso revisar tudo na bancada antes de sair. O que é preciso agora é calma.`;
    const lore = extractLore({
      title: 'O Teste da Bancada',
      chapters: splitChapters(cleanText(raw)),
      chapterLimit: 1,
    });
    const names = lore.npcs.map((n) => n.name);
    expect(names).toContain('Mateus');
    expect(names).toContain('Clara');
    expect(names).not.toContain('Boa');
    expect(names).not.toContain('Vocês');
    expect(names).not.toContain('Depende');
    expect(names).not.toContain('Preciso');
    expect(lore.locations).toContain('Bancada');
    expect(lore.locations).not.toContain('Pátio da Cidadela');
  });
});

describe('action judge, items, conditions & world facts', () => {
  it('infere atributo corretamente e aplica coerência de universo e penalidades', () => {
    expect(inferAttribute('arrombar a porta com força')).toBe('forca');
    expect(inferAttribute('esconder em silêncio e usar gazua')).toBe('agilidade');
    expect(inferAttribute('examinar o diário e decifrar a pista')).toBe('mente');
    expect(inferAttribute('convencer o guarda a abrir')).toBe('presenca');

    const sample = SAMPLE_STORIES[0];
    const lore = extractLore({
      title: sample.title,
      chapters: splitChapters(cleanText(sample.rawText)),
      chapterLimit: 2,
    });
    const player = {
      ...makePlayersFromDrafts([{ name: 'Clara', archetype: 'Detetive' }], 1, PROFILES.investigation)[0],
      conditions: ['ferido' as const, 'atordoado' as const],
    };
    const state: GameState = {
      rules: PROFILES.investigation,
      players: [player],
      lore,
      activeIndex: 0,
      turn: 1,
      seed: 10,
      log: [],
    };

    expect(conditionPenalty(player, 'forca')).toBe(-2);
    expect(getItemRollBonus('Lupa', 'mente', 'examinar a mesa')).toBe(2);

    const evalNormal = evaluateAction({
      action: 'examinar o medalhão com calma',
      state,
      actor: player,
      chosenAttr: 'auto',
      itemName: 'Lupa',
    });
    expect(evalNormal.effectiveAttr).toBe('mente');
    expect(evalNormal.itemBonus).toBe(2);
    expect(evalNormal.conditionMod).toBe(-1);
    expect(evalNormal.coherenceWarning).toBeNull();

    const evalMagic = evaluateAction({
      action: 'lançar bola de fogo com magia',
      state,
      actor: player,
      chosenAttr: 'auto',
    });
    expect(evalMagic.coherenceWarning).toBeTruthy();
    expect(evalMagic.difficulty).toBeGreaterThan(PROFILES.investigation.defaultDifficulty);

    const { roll } = attributeTest(state, player, 'mente', {
      difficulty: evalNormal.difficulty,
      itemBonus: evalNormal.itemBonus,
      conditionMod: evalNormal.conditionMod,
      riskLabel: evalNormal.riskLabel,
    });
    expect(roll.itemBonus).toBe(2);
    expect(roll.conditionMod).toBe(-1);
    expect(roll.modifier).toBe(roll.attrMod! + 2 - 1);
  });

  it('consome item de cura, aplica item_remove e registra worldFacts deduplicados', async () => {
    const narrator = new MockNarrator();
    const room = createRoom('HEAL1', 'Ana', 'd20_light', { archetype: 'Clérigo', maxPlayers: 2 });
    room.state.players[0].hp = 10;
    room.state.players[0].conditions = ['ferido'];
    startGame(room, room.hostId);

    const res = await act(room, room.hostId, 'cuidar do ferimento', 'mente', narrator, {
      itemName: 'Bandagens',
      autoAttr: true,
    });
    expect(res).toBeNull();
    const ana = room.state.players[0];
    expect(ana.inventory.some((i) => i.name === 'Bandagens')).toBe(false);
    expect(ana.conditions).not.toContain('ferido');

    const removed = applyChange([ana], { type: 'item_remove', playerId: ana.id, name: 'Mochila', qty: 1 });
    expect(removed[0].inventory.some((i) => i.name === 'Mochila')).toBe(false);

    const facts = appendWorldFact(['Porta aberta'], 'porta aberta');
    expect(facts).toHaveLength(1);
    expect(appendWorldFact(facts, 'Chave encontrada')).toHaveLength(2);
  });

  it('sanitiza JSON vindo de LLM', () => {
    const parsed = parseNarratorJson(
      'Resposta: {"narration":"A porta range.","requestedTest":{"attribute":"agilidade","difficulty":12,"reason":"Desviar"},"newFact":"A porta foi aberta.","stateChanges":[{"type":"item_remove","playerId":"p1","name":"Chave","qty":1},{"type":"hp","playerId":"p1","delta":-99}]}',
    );
    expect(parsed.newFact).toBe('A porta foi aberta.');
    expect(parsed.stateChanges[0]).toEqual({ type: 'item_remove', playerId: 'p1', name: 'Chave', qty: 1 });
    expect(parsed.stateChanges[1]).toEqual({ type: 'hp', playerId: 'p1', delta: -10 });
  });
});

describe('room cache & token-protected reconnection', () => {
  it('salva, lista, restaura, substitui código, protege ficha por token e exclui sala', async () => {
    const sample = SAMPLE_STORIES[1];
    const lore = extractLore({
      title: sample.title,
      chapters: splitChapters(cleanText(sample.rawText)),
      chapterLimit: 1,
    });

    const room = createRoom('ABC23', 'Ana', 'auto', {
      archetype: 'Mago',
      maxPlayers: 2,
      lore,
      hostToken: 'tok-host',
    });
    expect(room.state.rules.id).toBe('d20_light');
    expect(room.maxPlayers).toBe(2);

    const joined = joinRoom(room, 'Beto', 'Ladino', 'tok-beto');
    expect('playerId' in joined).toBe(true);
    const hijack = joinRoom(room, 'Beto', 'Guerreiro', 'tok-invasor', ['p1', 'p2']);
    expect('error' in hijack).toBe(true);

    const full = joinRoom(room, 'Caio', 'Guerreiro', 'tok-caio');
    expect('error' in full).toBe(true);

    expect(startGame(room, room.hostId)).toBeNull();
    const narrator = new MockNarrator();
    expect(await act(room, room.hostId, 'Abrir o portão', 'forca', narrator)).toBeNull();

    saveHostedRoom(toSavedRoom(room));
    const listed = listHostedRooms();
    expect(listed[0].code).toBe('ABC23');
    expect(listed[0].playerTokens?.p2).toBe('tok-beto');

    const restored = restoreRoom(listed[0]);
    expect(restored.phase).toBe('playing');
    expect(restored.state.activeIndex).toBe(1);

    const reconnectByToken = joinRoom(restored, 'Qualquer', 'Guerreiro', 'tok-beto');
    expect(reconnectByToken).toEqual({ playerId: 'p2', reconnected: true });

    replaceHostedRoomCode('ABC23', { ...toSavedRoom(restored), code: 'XYZ89' });
    expect(listHostedRooms().some((r) => r.code === 'ABC23')).toBe(false);
    expect(listHostedRooms().some((r) => r.code === 'XYZ89')).toBe(true);
    deleteHostedRoom('XYZ89');

    saveLocalCampaign(restored.state);
    expect(loadLocalCampaign()?.players[0].name).toBe('Ana');
    clearLocalCampaign();
    expect(loadLocalCampaign()).toBeNull();
  });
});
