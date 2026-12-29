import type {
  Attribute,
  LogEntry,
  LorePack,
  NarratorRequest,
  NarratorResponse,
  PendingChallenge,
  RuleProfile,
  StateChange,
} from '../../types';
import { PROFILES } from '../rules/profiles';
import { retrieveRelevantChunks } from '../lore/storyRag';
import type { NarratorAdapter } from './NarratorAdapter';

const CHALLENGE_ATTRS: Attribute[] = ['mente', 'agilidade', 'presenca', 'forca'];

function pickIndex(seedText: string, length: number): number {
  if (length <= 0) return 0;
  let hash = 0;
  for (let i = 0; i < seedText.length; i++) {
    hash = (hash * 31 + seedText.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % length;
}

export function createInitialLog(
  lore: LorePack | null,
  rules: RuleProfile,
): { log: LogEntry[]; pendingChallenge: PendingChallenge | null } {
  if (lore) {
    const firstNpc = lore.npcs[0]?.name;
    const reason =
      lore.hooks[0] ??
      (firstNpc
        ? `Descubra o que ${firstNpc} está escondendo neste momento.`
        : 'Investigue os primeiros sinais da cena.');
    return {
      log: [
        {
          turn: 0,
          actor: 'Mestre',
          kind: 'prologue',
          text: lore.openingScene,
        },
      ],
      pendingChallenge: {
        attribute: rules.id === 'd20_light' ? 'forca' : 'mente',
        difficulty: rules.defaultDifficulty,
        reason,
      },
    };
  }

  return {
    log: [
      {
        turn: 0,
        actor: 'Mestre',
        kind: 'prologue',
        text: 'As velas iluminam o mapa sobre a mesa. Diante do grupo, uma porta antiga range sob o vento frio e sinais recentes indicam que vocês não estão sozinhos.',
      },
    ],
    pendingChallenge: {
      attribute: 'mente',
      difficulty: rules.defaultDifficulty,
      reason: 'Algo se move atrás da porta trancada à frente.',
    },
  };
}

function buildNextChallenge(
  lore: LorePack | null,
  turn: number,
  actorId: string,
  rulesId: NarratorRequest['scene']['rules'],
): PendingChallenge {
  const attr = CHALLENGE_ATTRS[pickIndex(`${turn}-${actorId}-attr`, CHALLENGE_ATTRS.length)];
  const difficulty = PROFILES[rulesId].defaultDifficulty;

  if (!lore) {
    const reasons: Record<Attribute, string> = {
      forca: 'Uma trava pesada bloqueia a passagem principal.',
      agilidade: 'Um ruído rápido ecoa pelas sombras ao lado do grupo.',
      mente: 'Marcas estranhas parecem indicar um mecanismo oculto.',
      presenca: 'Uma figura observa o grupo e exige uma resposta firme.',
    };
    return { attribute: attr, difficulty, reason: reasons[attr] };
  }

  const npc = lore.npcs[pickIndex(`${turn}-${actorId}-npc`, lore.npcs.length)];
  const place = lore.locations[pickIndex(`${turn}-${actorId}-loc`, lore.locations.length)] ?? 'o local';
  const item = lore.items[pickIndex(`${turn}-${actorId}-item`, lore.items.length)] ?? 'uma pista';

  const byAttr: Record<Attribute, string> = {
    mente: `Decifrar o detalhe escondido sobre ${item.toLowerCase()} em ${place}.`,
    agilidade: `Reagir rápido antes que alguém note o grupo em ${place}.`,
    presenca: npc ? `Convencer ${npc.name} a revelar o que sabe.` : `Conquistar confiança em ${place}.`,
    forca: `Forçar caminho ou proteger o grupo diante do obstáculo em ${place}.`,
  };
  return { attribute: attr, difficulty, reason: byAttr[attr] };
}

/** Narrador offline determinístico com Mini-RAG BM25, uso de itens, recuperação e memória de fatos. */
export class MockNarrator implements NarratorAdapter {
  async narrate({
    scene,
    actor,
    action,
    itemUsed,
    retrievedPassages,
    coherenceNote,
    roll,
  }: NarratorRequest): Promise<NarratorResponse> {
    const changes: StateChange[] = [];
    const lore = scene.lore;
    const requestedTest = buildNextChallenge(lore, scene.turn, actor.id, scene.rules);
    const itemClause = itemUsed ? ` usando ${itemUsed}` : '';
    const coherencePrefix = coherenceNote ? `Forçando os limites deste universo: ` : '';

    // Recuperação de postura se estava atordoado e tirou sucesso/crítico
    if (actor.conditions.includes('atordoado') && (roll?.outcome === 'sucesso' || roll?.outcome === 'critico')) {
      changes.push({ type: 'condition_remove', playerId: actor.id, condition: 'atordoado' });
    }

    if (!lore) {
      let text: string;
      let newFact: string | null = null;
      switch (roll?.outcome) {
        case 'critico':
          text = `${coherencePrefix}${actor.name} executa "${action}"${itemClause} com perfeição absoluta! Algo valioso é encontrado.`;
          changes.push({ type: 'item_add', playerId: actor.id, name: 'Relíquia misteriosa', qty: 1 });
          newFact = `${actor.name} encontrou uma Relíquia misteriosa ao realizar "${action.slice(0, 60)}".`;
          break;
        case 'sucesso':
          text = `${coherencePrefix}${actor.name} consegue: "${action}"${itemClause} funciona como planejado.`;
          newFact = `${actor.name} avançou na cena ao realizar "${action.slice(0, 60)}".`;
          break;
        case 'sucesso_parcial':
          text = `${coherencePrefix}${actor.name} realiza "${action}"${itemClause}, mas há um custo: um arranhão no caminho.`;
          changes.push({ type: 'hp', playerId: actor.id, delta: -1 });
          break;
        case 'falha':
          text = `${coherencePrefix}${actor.name} tenta "${action}"${itemClause} e falha. O perigo se aproxima.`;
          changes.push({ type: 'hp', playerId: actor.id, delta: -2 });
          break;
        case 'falha_critica':
          text = `Desastre! "${action}"${itemClause} dá terrivelmente errado para ${actor.name}.`;
          changes.push(
            { type: 'hp', playerId: actor.id, delta: -4 },
            { type: 'condition_add', playerId: actor.id, condition: 'atordoado' },
          );
          break;
        default:
          text = `${actor.name} observa: "${action}"${itemClause}. O Mestre aguarda.`;
      }
      return { narration: text, requestedTest, stateChanges: changes, newFact };
    }

    const ragPassages =
      retrievedPassages && retrievedPassages.length > 0
        ? retrievedPassages
        : retrieveRelevantChunks(
            lore,
            `${action} ${itemUsed ?? ''}`,
            2,
            lore.blindMode ? 1 : undefined,
          ).map((c) => c.text);

    const key = `${scene.turn}-${actor.id}-${action.length}`;
    const npc = lore.npcs[pickIndex(`${key}-npc`, lore.npcs.length)];
    const place =
      scene.location ||
      lore.locations[pickIndex(`${key}-loc`, lore.locations.length)] ||
      'o cenário';
    const item = lore.items[pickIndex(`${key}-item`, lore.items.length)] ?? 'Relíquia da história';
    const passage = ragPassages[0] ?? lore.passages[pickIndex(`${key}-pas`, lore.passages.length)];
    const echoLabel = lore.blindMode ? 'Cena inspirada na obra:' : 'Referência da história:';
    const echo = passage ? ` ${echoLabel} “${passage}”` : '';
    const hasPlot = Boolean(scene.plotSummary);
    const hasThreat = Boolean(scene.plotSummary && scene.plotSummary.includes('Ameaça ativa:'));

    let narration: string;
    let newFact: string | null = null;

    switch (roll?.outcome) {
      case 'critico':
        narration =
          `${coherencePrefix}Acerto crítico! ${actor.name} conduz "${action}"${itemClause} em ${place} com maestria. ` +
          `O grupo obtém ${item}` +
          (npc
            ? hasPlot
              ? ` e abre uma brecha clara envolvendo ${npc.name}.`
              : ` e descobre um indício sobre ${npc.name}: ${npc.secret}`
            : '.') +
          echo;
        changes.push({ type: 'item_add', playerId: actor.id, name: item, qty: 1 });
        newFact = npc
          ? `${actor.name} obteve ${item} e ganhou vantagem decisiva envolvendo ${npc.name} em ${place}.`
          : `${actor.name} obteve ${item} em ${place}.`;
        break;
      case 'sucesso':
        narration =
          `${coherencePrefix}${actor.name} tem sucesso ao tentar "${action}"${itemClause} em ${place}. ` +
          (hasThreat
            ? 'O golpe ou manobra abala a ameaça e abre espaço para o grupo.'
            : npc
              ? `A postura de ${npc.name} deixa claro que a iniciativa surtiu efeito.`
              : 'O caminho avança com segurança.') +
          echo;
        newFact = npc
          ? `${actor.name} ganhou vantagem sobre a situação envolvendo ${npc.name} em ${place}.`
          : `${actor.name} superou o obstáculo em ${place}.`;
        break;
      case 'sucesso_parcial':
        narration =
          `${coherencePrefix}${actor.name} conclui "${action}"${itemClause} em ${place}, mas paga um preço. ` +
          (npc ? `${npc.name} percebe parte da manobra, e a tensão cobra seu custo.` : 'O esforço deixa um ferimento leve.') +
          echo;
        changes.push({ type: 'hp', playerId: actor.id, delta: -1 });
        break;
      case 'falha':
        narration =
          `${coherencePrefix}${actor.name} tenta "${action}"${itemClause} em ${place}, mas a situação escapa do controle. ` +
          (hasThreat
            ? 'A ameaça aproveita a abertura e pressiona o grupo.'
            : npc
              ? `${npc.name} reage de forma inesperada e o perigo se intensifica.`
              : 'Algo na cena responde com força.') +
          echo;
        changes.push({ type: 'hp', playerId: actor.id, delta: -2 });
        break;
      case 'falha_critica':
        narration =
          `Falha crítica! "${action}"${itemClause} provoca um revés grave em ${place}. ` +
          (npc ? `A tensão envolvendo ${npc.name} vira contra ${actor.name}, deixando-o abalado.` : `${actor.name} sofre o impacto direto da armadilha.`) +
          echo;
        changes.push(
          { type: 'hp', playerId: actor.id, delta: -4 },
          { type: 'condition_add', playerId: actor.id, condition: 'atordoado' },
        );
        break;
      default:
        narration = `${actor.name} observa os detalhes de "${action}"${itemClause} em ${place}.${echo}`;
    }

    return { narration, requestedTest, stateChanges: changes, newFact };
  }
}
