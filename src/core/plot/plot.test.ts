import { describe, expect, it } from 'vitest';
import {
  advancePlotOnTurn,
  applyPlotEdit,
  buildBookRevealNarration,
  buildSessionRecap,
  buildSuggestedChoices,
  createInitialPlot,
  getBlindMaxChapter,
} from './plotEngine';
import { extractLore } from '../lore/extractLore';
import { retrieveRelevantChunks } from '../lore/storyRag';
import { detectTextLanguage, prepareSpeechChunks } from '../audio/tts';
import { SAMPLE_STORIES } from '../lore/sampleStories';
import { cleanText, splitChapters } from '../parser/cleanText';
import { extractDocxText, extractEpubText } from '../parser/zipReader';
import { makePlayersFromDrafts, DEFAULT_DRAFTS } from '../rules/characters';
import { PROFILES } from '../rules/profiles';
import { createRoom, editRoomPlot, joinRoom, toSavedRoom } from '../multiplayer/room';
import { parseCampaignBundle, serializeCampaignBundle } from '../storage/campaignCache';
import type { GameState, RollResult } from '../../types';

async function deflateRawWeb(raw: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(raw.byteLength);
  copy.set(raw);
  const stream = new Blob([copy.buffer]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function makeZipBuffer(
  files: Array<{ name: string; content: string; deflate?: boolean }>,
): Promise<ArrayBuffer> {
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  const enc = new TextEncoder();
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const raw = enc.encode(f.content);
    const useDeflate = f.deflate !== false;
    const data = useDeflate ? await deflateRawWeb(raw) : raw;
    const method = useDeflate ? 8 : 0;

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);
    localParts.push(lfh, data);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += lfh.length + data.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of [...localParts, ...cdParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out.buffer;
}

const mkRoll = (outcome: RollResult['outcome']): RollResult => ({
  dice: [6, 6],
  modifier: 2,
  total: 14,
  difficulty: 10,
  outcome,
});

describe('motor de trama offline (plotEngine)', () => {
  it('inicializa 4 atos, relógios, pistas ocultas, grafo de locais e ganchos para 1–4 jogadores', () => {
    const sample = SAMPLE_STORIES[0];
    const lore = extractLore({
      title: sample.title,
      chapters: splitChapters(cleanText(sample.rawText)),
      chapterLimit: 2,
    });
    const players = makePlayersFromDrafts(DEFAULT_DRAFTS, 4, PROFILES.investigation);
    const plot = createInitialPlot(lore, players, 'investigation', 42);

    expect(plot.acts).toHaveLength(4);
    expect(plot.clocks.length).toBeGreaterThanOrEqual(2);
    expect(plot.clues.length).toBeGreaterThanOrEqual(2);
    expect(plot.clues.every((c) => c.revealed === 0 && c.layers.length === 3)).toBe(true);
    expect(Object.keys(plot.links).length).toBeGreaterThanOrEqual(3);
    expect(plot.links[plot.location].length).toBeGreaterThanOrEqual(1);
    expect(plot.hooks).toHaveLength(4);
    expect(plot.relations.length).toBeGreaterThanOrEqual(1);
    expect(plot.currentCard).toBeTruthy();

    // Anti-spoiler preservado no PlotState
    expect(JSON.stringify(plot)).not.toContain('Esperança');
    expect(JSON.stringify(plot)).not.toContain('inspeção federal');
  });

  it('revela pistas em camadas, ajusta reputação, avança ato e conduz combate contra ameaça', () => {
    const sample = SAMPLE_STORIES[0];
    const lore = extractLore({
      title: sample.title,
      chapters: splitChapters(cleanText(sample.rawText)),
      chapterLimit: 2,
    });
    const players = makePlayersFromDrafts(DEFAULT_DRAFTS, 2, PROFILES.investigation);
    let plot = createInitialPlot(lore, players, 'investigation', 1);
    const targetNpc = lore.npcs[0];

    // Camada 1 -> 2 -> 3
    let step = advancePlotOnTurn({
      plot,
      lore,
      players,
      actor: players[0],
      action: `conversar com ${targetNpc.name} para investigar pistas`,
      attr: 'presenca',
      roll: mkRoll('sucesso'),
      turn: 1,
      seed: 1,
    });
    plot = step.plot;
    const clue = plot.clues.find((c) => c.npcId === targetNpc.id) ?? plot.clues[0];
    expect(clue.revealed).toBeGreaterThanOrEqual(1);
    expect(plot.reputation[targetNpc.id]).toBe(1);

    // 2º sucesso no Ato I deve avançar para Ato II
    step = advancePlotOnTurn({
      plot,
      lore,
      players,
      actor: players[0],
      action: `examinar o local e ajudar ${targetNpc.name}`,
      attr: 'mente',
      roll: mkRoll('sucesso'),
      turn: 2,
      seed: 2,
    });
    plot = step.plot;
    expect(plot.actIndex).toBe(1);
    expect((plot.clues.find((c) => c.npcId === targetNpc.id) ?? plot.clues[0]).revealed).toBeGreaterThanOrEqual(2);

    // Deslocamento pelo mapa de locais
    const dest = plot.links[plot.location][0];
    step = advancePlotOnTurn({
      plot,
      lore,
      players,
      actor: players[0],
      action: `Ir para ${dest} com cautela`,
      attr: 'agilidade',
      roll: mkRoll('sucesso'),
      turn: 3,
      seed: 3,
    });
    plot = step.plot;
    expect(plot.location).toBe(dest);

    // Encher relógio de perigo cria uma ameaça
    const stateWithThreat: GameState = {
      rules: PROFILES.investigation,
      players,
      lore,
      activeIndex: 0,
      turn: 4,
      seed: 4,
      log: [],
      plot: {
        ...plot,
        clocks: plot.clocks.map((c) => (c.kind === 'danger' ? { ...c, filled: c.segments - 1 } : c)),
      },
    };
    const overflow = advancePlotOnTurn({
      plot: stateWithThreat.plot!,
      lore,
      players,
      actor: players[0],
      action: 'correr no escuro',
      attr: 'agilidade',
      roll: mkRoll('falha'),
      turn: 4,
      seed: 4,
    });
    expect(overflow.plot.threat).toBeTruthy();

    // Combate: crítico derruba HP da ameaça em 4
    const choices = buildSuggestedChoices({ ...stateWithThreat, plot: overflow.plot }, players[0]);
    expect(choices.some((c) => c.tag === 'Combate')).toBe(true);
    const startHp = overflow.plot.threat!.hp;
    const hit = advancePlotOnTurn({
      plot: overflow.plot,
      lore,
      players,
      actor: players[0],
      action: `atacar ${overflow.plot.threat!.name}`,
      attr: 'forca',
      roll: mkRoll('critico'),
      turn: 5,
      seed: 5,
    });
    expect(hit.plot.threat === null || hit.plot.threat.hp === startHp - 4).toBe(true);
  });

  it('permite edição ao vivo apenas ao anfitrião (Modo Mestre) e gera recap', () => {
    const room = createRoom('PLOT1', 'MestreAna', 'investigation', { maxPlayers: 2 });
    const joined = joinRoom(room, 'Beto', 'Detetive', 'tok-beto-123');
    expect('playerId' in joined).toBe(true);
    if (!('playerId' in joined)) return;

    expect(editRoomPlot(room, joined.playerId, { t: 'narrate', text: 'Tentativa indevida' })).toBeTruthy();
    expect(editRoomPlot(room, room.hostId, { t: 'narrate', text: 'As luzes se apagam de repente.' })).toBeNull();
    expect(room.state.log.some((e) => e.text.includes('As luzes se apagam'))).toBe(true);

    const edited = applyPlotEdit(room.state, { t: 'threat', name: 'Sombra Antiga', hp: 5 });
    expect(edited.plot?.threat?.name).toBe('Sombra Antiga');
    const hurt = applyPlotEdit(edited, { t: 'threat_hp', delta: -5 });
    expect(hurt.plot?.threat).toBeNull();

    const recap = buildSessionRecap({ ...hurt, turn: 2 });
    expect(recap).toContain('Anteriormente em');
  });

  it('serializa e valida exportação/importação JSON de campanha local e sala', () => {
    const room = createRoom('BKP99', 'Clara', 'd20_light', { maxPlayers: 3 });
    const saved = toSavedRoom(room);

    const roomJson = serializeCampaignBundle({
      version: 1,
      kind: 'room',
      exportedAt: Date.now(),
      room: saved,
    });
    const parsedRoom = parseCampaignBundle(roomJson);
    expect(parsedRoom.kind).toBe('room');
    if (parsedRoom.kind === 'room') {
      expect(parsedRoom.room.code).toBe('BKP99');
    }

    const localJson = serializeCampaignBundle({
      version: 1,
      kind: 'local',
      exportedAt: Date.now(),
      state: room.state,
    });
    const parsedLocal = parseCampaignBundle(localJson);
    expect(parsedLocal.kind).toBe('local');

    expect(() => parseCampaignBundle('{json quebrado')).toThrow();
  });
});

describe('importador DOCX/EPUB e 4ª história pronta', () => {
  it('extrai texto real de .docx e .epub em memória via DecompressionStream', async () => {
    const docxBuf = await makeZipBuffer([
      {
        name: 'word/document.xml',
        content:
          '<w:document><w:body><w:p><w:r><w:t>Capítulo 1: O Início</w:t></w:r></w:p><w:p><w:r><w:t>Alice encontrou uma chave dourada no corredor antigo.</w:t></w:r></w:p></w:body></w:document>',
      },
    ]);
    const docxText = await extractDocxText(docxBuf);
    expect(docxText).toContain('Capítulo 1: O Início');
    expect(docxText).toContain('Alice encontrou uma chave dourada');

    const epubBuf = await makeZipBuffer([
      {
        name: 'META-INF/container.xml',
        content: '<container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>',
        deflate: false,
      },
      {
        name: 'OEBPS/content.opf',
        content:
          '<package><manifest><item id="c1" href="cap1.xhtml"/></manifest><spine><itemref idref="c1"/></spine></package>',
      },
      {
        name: 'OEBPS/cap1.xhtml',
        content:
          '<html><body><h1>Capítulo 1</h1><p>No porto silencioso, Marcos abriu o caderno úmido e leu o aviso final.</p></body></html>',
      },
    ]);
    const epub = await extractEpubText(epubBuf);
    expect(epub.sectionCount).toBe(1);
    expect(epub.text).toContain('Marcos abriu o caderno úmido');
  });

  it('mantém 4ª história pronta (Protocolo Horizonte Zero) com anti-spoiler', () => {
    expect(SAMPLE_STORIES.length).toBeGreaterThanOrEqual(4);
    const story = SAMPLE_STORIES[3];
    const lore = extractLore({
      title: story.title,
      chapters: splitChapters(cleanText(story.rawText)),
      chapterLimit: 2,
    });
    expect(lore.tone).toBe('Ficção & Sobrevivência');
    expect(JSON.stringify(lore)).not.toContain('drone desregulado');
    expect(JSON.stringify(lore)).not.toContain('protocolo de evacuação');
  });
});

describe('Modo Descoberta (0 capítulos lidos) e sistema de voz PT/EN', () => {
  it('esconde spoilers do Cap. 3 no início, libera RAG por Ato e revela o livro no final', () => {
    const sample = SAMPLE_STORIES[0];
    const lore = extractLore({
      title: sample.title,
      chapters: splitChapters(cleanText(sample.rawText)),
      chapterLimit: 0,
    });

    expect(lore.blindMode).toBe(true);
    expect(lore.chapterLimit).toBe(0);
    expect(lore.language).toBe('pt-BR');

    // Prévia visível inicial NÃO pode revelar elementos do Cap. 3
    const previewBlob = JSON.stringify({
      setting: lore.setting,
      openingScene: lore.openingScene,
      npcs: lore.npcs,
      passages: lore.passages,
    });
    expect(previewBlob).not.toContain('Esperança');
    expect(previewBlob).not.toContain('inspeção federal');

    // No Ato I, RAG progressivo não traz o Cap. 3
    const maxAct1 = getBlindMaxChapter(lore, 0);
    expect(maxAct1).toBe(1);
    const hitsAct1 = retrieveRelevantChunks(lore, 'inspeção federal Esperança', 3, maxAct1);
    expect(hitsAct1.every((h) => h.chapterIndex <= 1)).toBe(true);

    // Arco canônico real fica guardado para o final
    expect(lore.canonicalStory?.chapters).toHaveLength(3);
    expect(lore.canonicalStory?.realEnding).toBeTruthy();
    expect(JSON.stringify(lore.canonicalStory)).toContain('Esperança');

    // Revelação final pelo Mestre
    const room = createRoom('BLIND', 'Clara', 'investigation', { lore, maxPlayers: 2 });
    const revealed = applyPlotEdit(room.state, { t: 'reveal_book' });
    expect(revealed.plot?.realStoryRevealed).toBe(true);
    const narration = buildBookRevealNarration(revealed);
    expect(narration).toBeTruthy();
    expect(narration!.rpgSummary).toContain('Na sua mesa');
    expect(narration!.bookSummary).toContain('Desfecho real do livro');
    expect(narration!.fullSpeech).toContain(sample.title);
  });

  it('detecta idioma PT-BR vs English e divide textos longos em trechos <= 185 chars', () => {
    expect(
      detectTextLanguage('A chuva fina caía sobre o porto e ele não sabia mais o que fazer com a carta.'),
    ).toBe('pt-BR');
    expect(
      detectTextLanguage('The old lantern flickered in the dark hall and they could not find the key with their hands.'),
    ).toBe('en-US');

    const longText =
      '[Capítulo 1] — Era uma vez uma noite muito longa sobre o farol de cinzas, ' +
      'quando o vento soprava com tanta força que até as janelas de ferro tremiam sem parar durante horas, ' +
      'e ninguém conseguia enxergar o outro lado do cais escuro nem ouvir os passos que subiam lentamente pela escada em espiral até o topo.';
    const chunks = prepareSpeechChunks(longText);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks.every((c) => c.length <= 185)).toBe(true);
    expect(chunks.join(' ')).not.toContain('[Capítulo 1]');
  });
});
