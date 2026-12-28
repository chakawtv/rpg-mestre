import type { NarratorRequest, NarratorResponse, StateChange } from '../../types';
import type { NarratorAdapter } from './NarratorAdapter';

/** Narrador offline determinístico: reage ao resultado do dado, sem API. */
export class MockNarrator implements NarratorAdapter {
  async narrate({ actor, action, roll }: NarratorRequest): Promise<NarratorResponse> {
    const changes: StateChange[] = [];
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
        changes.push({ type: 'hp', playerId: actor.id, delta: -4 }, { type: 'condition_add', playerId: actor.id, condition: 'atordoado' });
        break;
      default:
        text = `${actor.name} observa: "${action}". O Mestre aguarda.`;
    }
    return {
      narration: text,
      requestedTest: { attribute: 'mente', difficulty: 10, reason: 'Algo se move nas sombras à frente.' },
      stateChanges: changes,
    };
  }
}
