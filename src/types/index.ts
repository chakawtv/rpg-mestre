export type RuleProfileId = 'd20_light' | 'narrative_2d6' | 'investigation';
export type Attribute = 'forca' | 'agilidade' | 'mente' | 'presenca';

export interface DiceSpec {
  count: number;
  sides: number;
}

export interface RuleProfile {
  id: RuleProfileId;
  name: string;
  description: string;
  dice: DiceSpec;
  /** Fórmula de resolução: sucesso quando total >= dificuldade (d20) ou faixas (2d6). */
  resolution: 'target' | 'bands';
  defaultDifficulty: number;
  startingHp: number;
  attributeRange: [number, number];
  /** Palavras-chave usadas na auto-detecção a partir de texto/LorePack. */
  keywords: string[];
}

export type Condition = 'ferido' | 'atordoado' | 'assustado' | 'envenenado';

export interface InventoryItem {
  id: string;
  name: string;
  qty: number;
}

export interface PlayerCharacter {
  id: string;
  name: string;
  archetype: string;
  attributes: Record<Attribute, number>;
  hp: number;
  maxHp: number;
  conditions: Condition[];
  inventory: InventoryItem[];
}

export interface NPC {
  id: string;
  name: string;
  goal: string;
  secret: string;
}

export interface StoryChunk {
  id: string;
  chapterIndex: number;
  chapterTitle: string;
  text: string;
}

export interface CanonicalChapterSummary {
  index: number;
  title: string;
  summary: string;
}

export interface CanonicalStoryArc {
  overview: string;
  chapters: CanonicalChapterSummary[];
  realEnding: string;
}

export interface LorePack {
  title: string;
  sourceName?: string;
  chapterLimit: number;
  totalChapters: number;
  setting: string;
  tone: string;
  openingScene: string;
  npcs: NPC[];
  hooks: string[];
  locations: string[];
  items: string[];
  passages: string[];
  chunks?: StoryChunk[];
  suggestedRules: RuleProfileId;
  blindMode?: boolean;
  language?: 'pt-BR' | 'en-US';
  canonicalStory?: CanonicalStoryArc;
}

export interface RollResult {
  dice: number[];
  modifier: number;
  attrMod?: number;
  itemBonus?: number;
  conditionMod?: number;
  riskLabel?: string;
  total: number;
  difficulty: number;
  outcome: 'critico' | 'sucesso' | 'sucesso_parcial' | 'falha' | 'falha_critica';
}

export interface LogEntry {
  turn: number;
  actor: string;
  action?: string;
  attribute?: Attribute;
  itemUsed?: string;
  coherenceNote?: string;
  text: string;
  roll?: RollResult;
  changes?: StateChange[];
  kind?: 'prologue' | 'action' | 'master' | 'system' | 'plot';
}

export interface PendingChallenge {
  attribute: Attribute;
  difficulty: number;
  reason: string;
}

export interface GameState {
  rules: RuleProfile;
  players: PlayerCharacter[];
  lore: LorePack | null;
  /** Índice do jogador ativo; -1 = turno do Mestre. */
  activeIndex: number;
  turn: number;
  seed: number;
  log: LogEntry[];
  pendingChallenge?: PendingChallenge | null;
  worldFacts?: string[];
  plot?: PlotState;
}

/** Alterações de estado que o narrador (LLM ou mock) pode pedir. Estritamente JSON. */
export type StateChange =
  | { type: 'hp'; playerId: string; delta: number }
  | { type: 'condition_add'; playerId: string; condition: Condition }
  | { type: 'condition_remove'; playerId: string; condition: Condition }
  | { type: 'item_add'; playerId: string; name: string; qty: number }
  | { type: 'item_remove'; playerId: string; name: string; qty: number };

export interface NarratorRequest {
  scene: {
    lore: LorePack | null;
    players: PlayerCharacter[];
    turn: number;
    rules: RuleProfileId;
    worldFacts?: string[];
    plotSummary?: string;
    location?: string;
  };
  actor: PlayerCharacter;
  action: string;
  itemUsed?: string;
  retrievedPassages?: string[];
  coherenceNote?: string;
  roll?: RollResult;
}

export interface NarratorResponse {
  narration: string;
  requestedTest: PendingChallenge | null;
  stateChanges: StateChange[];
  newFact?: string | null;
}

/* ---------- Motor de trama (offline) ---------- */
export interface PlotAct {
  id: string;
  title: string;
  goal: string;
  need: number;
  progress: number;
}

export interface Clock {
  id: string;
  label: string;
  segments: number;
  filled: number;
  kind: 'danger' | 'progress';
}

export interface ClueChain {
  id: string;
  npcId: string;
  subject: string;
  /** Camadas do vago ao claro; só `revealed` delas são mostradas. */
  layers: string[];
  revealed: number;
}

export interface Relation {
  a: string;
  b: string;
  type: 'aliado' | 'rival' | 'deve favor' | 'esconde algo de';
}

export interface Threat {
  name: string;
  hp: number;
  maxHp: number;
}

export interface PersonalHook {
  playerId: string;
  goal: string;
  secret: string;
  npcId?: string;
  done: boolean;
}

export interface StoryCard {
  id: string;
  actIndex: number;
  kind: 'investigacao' | 'encontro' | 'perigo' | 'descoberta' | 'reviravolta';
  title: string;
  prompt: string;
  location: string;
  npcName?: string;
}

export interface SuggestedChoice {
  id: string;
  label: string;
  action: string;
  attribute: Attribute;
  tag: string;
}

export interface PlotState {
  acts: PlotAct[];
  actIndex: number;
  clocks: Clock[];
  clues: ClueChain[];
  relations: Relation[];
  reputation: Record<string, number>;
  location: string;
  links: Record<string, string[]>;
  threat: Threat | null;
  hooks: PersonalHook[];
  journal: string[];
  currentCard?: StoryCard | null;
  drawnCardIds?: string[];
  rumor?: string;
  realStoryRevealed?: boolean;
  ended?: 'vitoria' | 'derrota';
}

export type PlotEdit =
  | { t: 'clock'; id: string; delta: number }
  | { t: 'clock_add'; label: string; segments: number; kind: 'danger' | 'progress' }
  | { t: 'clue'; id: string }
  | { t: 'fact'; text: string }
  | { t: 'narrate'; text: string }
  | { t: 'threat'; name: string; hp: number }
  | { t: 'threat_hp'; delta: number }
  | { t: 'threat_clear' }
  | { t: 'location'; name: string }
  | { t: 'reputation'; npcId: string; delta: number }
  | { t: 'hook_toggle'; playerId: string }
  | { t: 'draw_card' }
  | { t: 'reveal_book' }
  | { t: 'act_next' };
