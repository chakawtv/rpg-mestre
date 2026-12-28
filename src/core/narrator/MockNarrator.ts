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

/** Narrador offline determinístico: reage ao resultado do dado e integra a história carregada. */
export class MockNarrator implements NarratorAdapter {
  async narrate({ scene, actor, action, roll }: NarratorRequest): Promise<NarratorResponse> {
    const changes: StateChange[] = [];
    const lore = scene.lore;
    const requestedTest = buildNextChallenge(lore, scene.turn, actor.id, scene.rules);

    if (!lore) {
      let text: string;
      switch (roll?.outcome) {
        case 'critico':
          text = `${actor.name} executa "${action}" com perfeição absoluta! Algo valioso é encontrado.`;
          changes.push({ type: 'item_add', playerId: actor.id, name: 'Relíquia misteriosa', qty: 1 });
          break;
        case 'sucesso':
          text = `${actor.name} consegue: "${action}" funciona como planejado.`;
          break;
        case 'sucesso_parcial':
          text = `${actor.name} faz "${action}", mas há um custo: um arranhão no caminho.`;
          changes.push({ type: 'hp', playerId: actor.id, delta: -1 });
          break;
        case 'falha':
          text = `${actor.name} tenta "${action}" e falha. O perigo se aproxima.`;
          changes.push({ type: 'hp', playerId: actor.id, delta: -2 });
          break;
        case 'falha_critica':
          text = `Desastre! "${action}" dá terrivelmente errado para ${actor.name}.`;
          changes.push(
            { type: 'hp', playerId: actor.id, delta: -4 },
            { type: 'condition_add', playerId: actor.id, condition: 'atordoado' },
          );
          break;
        default:
          text = `${actor.name} observa: "${action}". O Mestre aguarda.`;
      }
      return { narration: text, requestedTest, stateChanges: changes };
    }

    const key = `${scene.turn}-${actor.id}-${action.length}`;
    const npc = lore.npcs[pickIndex(`${key}-npc`, lore.npcs.length)];
    const place = lore.locations[pickIndex(`${key}-loc`, lore.locations.length)] ?? 'o cenário';
    const item = lore.items[pickIndex(`${key}-item`, lore.items.length)] ?? 'Relíquia da história';
    const passage = lore.passages[pickIndex(`${key}-pas`, lore.passages.length)];
    const echo = passage ? ` Ecoa na memória da cena: “${passage}”` : '';

    let narration: string;
    switch (roll?.outcome) {
      case 'critico':
        narration =
          `Acerto crítico! ${actor.name} conduz "${action}" em ${place} com maestria. ` +
          `O grupo obtém ${item}` +
          (npc ? ` e descobre um indício sobre ${npc.name}: ${npc.secret}` : '.') +
          echo;
        changes.push({ type: 'item_add', playerId: actor.id, name: item, qty: 1 });
        break;
      case 'sucesso':
        narration =
          `${actor.name} tem sucesso ao tentar "${action}" em ${place}. ` +
          (npc ? `A postura de ${npc.name} deixa claro que o plano está surtindo efeito.` : 'O caminho avança com segurança.') +
          echo;
        break;
      case 'sucesso_parcial':
        narration =
          `${actor.name} conclui "${action}" em ${place}, mas paga um preço. ` +
          (npc ? `${npc.name} percebe parte da manobra, e a tensão cobra seu custo.` : 'O esforço deixa um ferimento leve.') +
          echo;
        changes.push({ type: 'hp', playerId: actor.id, delta: -1 });
        break;
      case 'falha':
        narration =
          `${actor.name} tenta "${action}" em ${place}, mas a situação escapa do controle. ` +
          (npc ? `${npc.name} reage de forma inesperada e o perigo se intensifica.` : 'Algo na escuridão responde com força.') +
          echo;
        changes.push({ type: 'hp', playerId: actor.id, delta: -2 });
        break;
      case 'falha_critica':
        narration =
          `Falha crítica! "${action}" provoca um revés grave em ${place}. ` +
          (npc ? `A tensão envolvendo ${npc.name} vira contra ${actor.name}, deixando-o abalado.` : `${actor.name} sofre o impacto direto da armadilha.`) +
          echo;
        changes.push(
          { type: 'hp', playerId: actor.id, delta: -4 },
          { type: 'condition_add', playerId: actor.id, condition: 'atordoado' },
        );
        break;
      default:
        narration = `${actor.name} observa os detalhes de "${action}" em ${place}.${echo}`;
    }

    return { narration, requestedTest, stateChanges: changes };
  }
}
