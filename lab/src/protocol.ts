// Messages between the harness (server.ts) and the Viewer (viewer/viewer.ts).
import type { Areas, Camera, GameState, MapActors, MapGrid, Milestone } from "./game";
import type { EvolutionRun } from "./genetic/evolve-process";
import type { Sight } from "./harness/atlas";
import type { InventoryAt } from "./inventory";
import type { Status } from "./party";
import type { MacroAction, RawInput } from "./harness/harness";
import type { RunCall } from "./harness/pool";
import type { Coach, Continuation, GameEvent, LightEvent, LightModelEvent, ModelEvent, ModelOptions, ModelSettings, SpendLimit } from "./harness/record";
import type { TrainerNames } from "./save-file";

/** GBA key bits, as setKeys expects them. */
export const Keys = {
  A: 1 << 0,
  B: 1 << 1,
  Select: 1 << 2,
  Start: 1 << 3,
  Right: 1 << 4,
  Left: 1 << 5,
  Up: 1 << 6,
  Down: 1 << 7,
  R: 1 << 8,
  L: 1 << 9,
} as const;

/** An action as one line, for example `goTo(6, 1)`. */
export function actionText({ name, ...args }: MacroAction | RawInput): string {
  return `${name}(${Object.values(args).join(", ")})`;
}

/** What a Field move opens, for the model, the reasons of the Harness and the Viewer. */
export function fieldMoveRemedy(move: string): string {
  if (move === "SURF") return "Only a Pokémon that knows SURF can cross water";
  return `Only a Pokémon that knows ${move} can ${move === "STRENGTH" ? "push" : "remove"} it`;
}

export type FieldMoveUse = { usable: boolean; missingBadge: number | null };

export function moveRemedy(move: string, missingBadge: number | null): string {
  return missingBadge === null ? fieldMoveRemedy(move) : badgeNeeded(move, missingBadge);
}

export function obstacleRemedy({ move, x, y }: { move: string; x: number; y: number }, { usable, missingBadge }: FieldMoveUse): string {
  return move === "STRENGTH" && usable ? `push(${x}, ${y}, direction) moves it` : moveRemedy(move, missingBadge);
}

export function badgeNeeded(move: string, badge: number): string {
  return `A Pokémon of your party knows ${move}, but its use on the map needs badge ${badge}`;
}

export const MODEL_PROVIDERS = ["openrouter", "claude-code", "codex", "grok"] as const;

export type ModelProvider = (typeof MODEL_PROVIDERS)[number];

export type PlanProvider = Exclude<ModelProvider, "openrouter">;

export const DEFAULT_PROVIDER: ModelProvider = "openrouter";

export function isPlanProvider(provider: ModelProvider): provider is PlanProvider {
  return provider !== "openrouter";
}

/** The tool of this provider has no reasoning level `off`, so `off` plays as `low`. */
export function hasNoReasoningOff(provider: ModelProvider): boolean {
  return provider === "claude-code" || provider === "grok";
}

/** The model of a model bot when the Run gives none. */
export const DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash";

// The claude command changes the model of an alias at a new release, so a Run keeps a full id. Run records of before this change hold an alias: these ids are what the alias gave at their date, so an Extended Run stays on the same model and a Race shows the full id.
export const CLAUDE_MODELS: Record<string, string> = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-5", opus: "claude-opus-5-5", fable: "claude-fable-5-1" };

export const DEFAULT_MODELS: Record<ModelProvider, string> = { openrouter: DEFAULT_MODEL, "claude-code": "claude-haiku-5-5", codex: "gpt-5.6-luna", grok: "grok-4.7" };

export const MILLION = 1_000_000;

export const DEFAULT_TOKEN_LIMIT = tokensFromMillions(1);

export const END_REASONS = ["goal", "bot stopped", "user stop", "cost limit", "token limit", "plan limit", "frame budget", "time limit", "no progress", "whiteout", "unknown screen"] as const;

export type EndReason = (typeof END_REASONS)[number];

export const DEFAULT_WHITEOUT_LIMIT = 3;

export function whiteoutLimitProblem(limit: number | null): string | null {
  return limit === null || (Number.isInteger(limit) && limit >= 1) ? null : "The whiteout limit is a whole number above 0.";
}

export function timeLimitProblem(hours: number | null): string | null {
  return hours === null || (hours > 0 && Number.isInteger(hours * 2)) ? null : "The time limit is a number of hours above 0, a multiple of 0.5.";
}

/** The three forms of a Whiteout limit: no limit, the first whiteout ends the Run, or a count of whiteouts. */
export type WhiteoutKind = { kind: "none" } | { kind: "first" } | { kind: "counted"; limit: number };

export function whiteoutKind(limit: number | null): WhiteoutKind {
  return limit === null ? { kind: "none" } : limit === 1 ? { kind: "first" } : { kind: "counted", limit };
}

export function timeLimitHours(hours: number): string {
  return hoursText(timeLimitFrame(hours));
}

export function whiteoutLimitValue(limit: number | null): string {
  return limit === null ? "no limit" : String(limit);
}

export function timeLimitValue(hours: number | null): string {
  return hours === null ? "no limit" : timeLimitHours(hours);
}

export function whiteoutLimitText(limit: number | null): string {
  return `whiteout limit: ${whiteoutLimitValue(limit)}`;
}

export function timeLimitText(hours: number | null): string {
  return `time limit: ${timeLimitValue(hours)}`;
}

/** A person gives a Token limit in millions of tokens; the Harness and the Run record keep tokens. */
export function tokensFromMillions(millions: number): number {
  return Math.round(millions * MILLION);
}

export type SpendUnit = "dollars" | "tokens";

export type Spend = { unit: SpendUnit; amount: number };

export const SPEND_WORDS: Record<SpendUnit, { name: string; limit: string }> = { dollars: { name: "Cost", limit: "Cost limit" }, tokens: { name: "Tokens", limit: "Token limit" } };

function dollars(cost: number): string {
  return `${cost.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })} $`;
}

export function tokens(count: number): string {
  return count.toLocaleString("en-US");
}

export function spendText({ unit, amount }: Spend): string {
  return unit === "tokens" ? `${tokens(Math.round(amount))} tokens` : dollars(amount);
}

export function spentIn(unit: SpendUnit, { promptTokens, completionTokens, cost }: { promptTokens: number; completionTokens: number; cost: number }): number {
  return unit === "tokens" ? promptTokens + completionTokens : cost;
}

export type ProviderStatus = { provider: ModelProvider; problem: string | null };

export const REASONING = ["off", "low", "medium", "high"] as const;

export type ReasoningLevel = (typeof REASONING)[number];

export const DEFAULT_REASONING: ReasoningLevel = "off";

export const DEFAULT_THINKING: ReasoningLevel = "medium";

export const STARTER_SPECIES = ["BULBASAUR", "CHARMANDER", "SQUIRTLE"] as const;

export type StarterSpecies = (typeof STARTER_SPECIES)[number];

const STARTER_LINES: Record<StarterSpecies, readonly string[]> = {
  BULBASAUR: ["BULBASAUR", "IVYSAUR", "VENUSAUR"],
  SQUIRTLE: ["SQUIRTLE", "WARTORTLE", "BLASTOISE"],
  CHARMANDER: ["CHARMANDER", "CHARMELEON", "CHARIZARD"],
};

export function lineOf(species: string): StarterSpecies | null {
  return STARTER_SPECIES.find((starter) => STARTER_LINES[starter].includes(species)) ?? null;
}

/** The first Pokémon that the model bot must choose, or "free": its character chooses. */
export const STARTERS = ["free", ...STARTER_SPECIES] as const;

export const DEFAULT_STARTER: (typeof STARTERS)[number] = "free";

export const GBA_FPS = 16777216 / 280896; // 59.7275

export function timeLimitFrame(hours: number): number {
  return Math.round(hours * 3600 * GBA_FPS);
}

export function hoursText(frames: number): string {
  const minutes = Math.floor(Math.round(frames / GBA_FPS) / 60);
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return [...(hours > 0 ? [`${hours} h`] : []), ...(rest > 0 || hours === 0 ? [`${rest} min`] : [])].join(" ");
}

/** The Viewer shows the screen and the state of a Run at most at these rates. */
export const SCREEN_INTERVAL_MS = 1000 / 60;
export const STATE_INTERVAL_MS = 100;

/** A Grid cell needs fewer screens than the Lab tab, and a small cell of a Grid of 9 fewer again (#72). */
export const GRID_SCREEN_INTERVAL_MS: Record<GridSize, number> = { 2: 1000 / 20, 4: 1000 / 20, 9: 1000 / 10 };

/** First byte of a binary message. */
export const BinaryKind = { Screen: 1, Audio: 2 } as const;

export const SCREEN_HEADER = 5;

export const VIEWER_RUN_ID = 0;

export const GRID_SIZES = [2, 4, 9] as const;

export type GridSize = (typeof GRID_SIZES)[number];

export const GRID_SPEEDS = [1, 4, 20] as const;

export type GridSpeed = (typeof GRID_SPEEDS)[number];

export const SPEEDS = [1, 2, 4, 8, 16, "max"] as const;

export type Speed = (typeof SPEEDS)[number];

type BotKind = "scripted" | "model" | "genetic";

/** `name` is the module in `bots/`. */
export type BotInfo = { name: string } & ({ kind: BotKind; version: string; goal: Milestone | null; costLimit: number | null } | { error: string });

export type ModelFacts = Pick<ModelSettings, "id" | "reasoning" | "thinking" | "starter" | "whiteoutLimit" | "timeLimit"> & { provider: ModelProvider; coach?: Coach; limit: Spend };

export function modelLabel({ id, coach }: { id: string; coach?: Coach }): string {
  return coach ? `${id} + coach ${coach.id}` : id;
}

/** The Run record that a Run starts from. `continued`: a new Run with this parent. `extended`: the same Run, and its end replaces this file. */
export type RunFrom = { record: string; kind: "continued" | "extended" };

export type RecordFacts = { bot: string; version: string; model: ModelFacts | null; continued: boolean; endReason: EndReason | null; atLastMilestone: boolean };

const LIMIT_ENDS: Partial<Record<EndReason, string>> = { whiteout: "The Run ended at its whiteout limit.", "time limit": "The Run ended at its time limit." };

// A Continued Run finds its start from the end of its parent, so a parent must not grow.
export function extendProblem(facts: RecordFacts | undefined, playing: boolean): string | null {
  if (!facts) return "This file has no header of a Run record.";
  if (facts.continued) return "Another Run record continues this one, and it needs this one as it is.";
  if (playing) return "A Run plays from this Run record now.";
  if (facts.endReason === "goal" && facts.atLastMilestone) return "The Run ended at the last Milestone.";
  return (facts.endReason && LIMIT_ENDS[facts.endReason]) ?? null;
}

export type ReplayModel = ModelFacts & { calls: number; spent: Spend; totalCalls: number; totalSpent: Spend };

export type Jump = { from: number; to: number };

export type ReplayStatus = {
  name: string;
  frames: number;
  ended: boolean;
  endReason: EndReason;
  model: ReplayModel | null;
  continued: Continuation | null;
  gameEvents: number | null;
  reached: number;
  seeking: Jump | null;
};

export function replayOf(shown: ShownRun | null): ReplayStatus | null {
  return shown?.kind === "viewer" ? shown.replay : null;
}

export type RunSummary = {
  id: number;
  bot: string;
  names: TrainerNames | null;
  playing: boolean;
  /** A person asked to stop the Run: it stops before its next frame, or at once in a Model call. */
  stopAsked: boolean;
  endReason: EndReason | null;
  error: string | null;
  from: RunFrom | null;
  continued: Continuation | null;
  model: (ModelFacts & { spent: Spend; ownSpent: Spend }) | null;
  frame: number;
  milestone: Milestone | null;
  whiteouts: number;
  battle: boolean;
  /** The call that the game waits for now. */
  calling: RunCall | null;
  record: string | null;
  party: GridMon[] | null;
};

export type GridReplay = {
  id: number;
  cell: number;
  name: string;
  bot: string;
  model: ModelFacts | null;
  frames: number;
  frame: number;
  milestone: Milestone | null;
  whiteouts: number;
  spent: Spend | null;
  battle: boolean;
  endReason: EndReason;
  error: string | null;
  names: TrainerNames | null;
  party: GridMon[] | null;
};

export type GridCursor = { frame: number; paused: boolean; speed: GridSpeed; end: number };

export type GridCursorControl = { paused?: boolean; speed?: GridSpeed; frame?: number };

/** The Run that the Viewer shows: its own Run (keyboard or replay), or a Run of a Bot. */
export type ShownRun = { kind: "viewer"; replay: ReplayStatus | null } | { kind: "bot"; run: RunSummary };

export type ServerMessage =
  | { type: "status"; rom: string; speed: Speed; paused: boolean; fps: number; frame: number; hasQuickState: boolean; hasStartSave: boolean; audio: boolean; runs: RunSummary[]; shown: ShownRun; places: { free: number; limit: number }; grid: { cursor: GridCursor; replays: GridReplay[] } }
  | { type: "state"; state: GameState }
  | { type: "inventory"; from: number; entries: readonly InventoryAt[] }
  /** Sent when the map grid changes (new map, or a cell changed). */
  | { type: "map"; grid: MapGrid | null }
  | { type: "actors"; actors: MapActors | null }
  | { type: "sight"; maps: Sight }
  /** All map names, by group then number. Sent once. */
  | { type: "maps"; names: string[][] }
  /** Another map, read from ROM, as asked with "view-map". The player does not move. */
  | { type: "preview"; grid: MapGrid | null; actors: MapActors | null }
  | { type: "floors"; grids: MapGrid[] }
  /** With each screen, while the screen overlay is on. */
  | { type: "camera"; camera: Camera | null }
  | { type: "notice"; text: string }
  | { type: "records"; names: string[]; facts: Record<string, RecordFacts> }
  | { type: "bots"; bots: BotInfo[]; providers: ProviderStatus[] }
  | { type: "areas"; areas: Areas }
  | { type: "replay-events"; name: string; events: GameEvent[] }
  | { type: "events"; prompts: PromptSource; events: ShownEvent[]; total: number; quiet?: boolean }
  // With no events, the list of the Viewer ends at `from`: a jump back.
  | { type: "events-added"; from: number; events: ShownEvent[]; total: number; quiet?: boolean }
  | { type: "opening"; opening: Opening | null }
  | { type: "evolution"; run: EvolutionRun | null };

export type ClientMessage =
  | { type: "keys"; keys: number }
  | { type: "speed"; speed: Speed }
  | { type: "pause"; paused: boolean }
  | { type: "overlay"; enabled: boolean }
  | { type: "audio"; enabled: boolean }
  /** Audio queued in the Viewer, in milliseconds. */
  | { type: "audio-level"; ms: number }
  | { type: "view-map"; group: number; num: number }
  | { type: "view-floors"; names: string[] }
  | { type: "quick-save" }
  | { type: "quick-load" }
  | { type: "reset" }
  | { type: "write-start-save" }
  | { type: "replay"; name: string }
  | { type: "end-replay" }
  | { type: "seek"; frame: number }
  /** `parent`: continue this Run record of lab/runs/, not a Run from the Starting save. */
  | { type: "start-bot"; name: string; model: ModelOptions; parent?: string; count: number }
  | { type: "extend-run"; record: string; limit: SpendLimit }
  | { type: "stop-run"; runId: number }
  | { type: "remove-run"; runId: number }
  | { type: "show"; runId: number | null }
  /** `shown`: the page shows the shown Run (its Lab tab), so the server also sends its screens. */
  | { type: "follow"; runIds: number[]; size: GridSize; shown: boolean }
  | { type: "grid-add"; name: string; cell: number }
  | { type: "grid-remove"; cell: number }
  | ({ type: "grid-cursor" } & GridCursorControl)
  /** `from`: the Evolution whose last Generation gives Generation 1 of a new Evolution. None: random weights. */
  | { type: "start-evolution"; name: string; parallel: number; from?: string }
  | { type: "stop-evolution" };

/** The track of a Run record: `TRACK_POINT` numbers at each change of cell, map or facing: the frame, the map group and number, the cell and the facing (0 south, 1 north, 2 west, 3 east). */
export type Track = number[];

export const TRACK_POINT = 6;

export const TRACK_FIELD = { frame: 0, group: 1, num: 2, x: 3, y: 4, facing: 5 } as const;

const RUN_ID_DIGITS = 5;

export function runIdText(number: number): string {
  return String(number).padStart(RUN_ID_DIGITS, "0");
}

export function parseRunId(fileName: string): number | null {
  const id = /^(\d+)-/.exec(fileName)?.[1];
  return id === undefined ? null : Number(id);
}

/** The name of an Evolution or of a Race: letters, digits, "-" and "_". */
export const PLAIN_NAME = /^[\w-]+$/;

export const DEFAULT_PARALLEL = 12;

export const MAX_PARALLEL = 18;

export const BESTS_RACE = "bests";

/** The files of an Evolution are in `runs/evolutions/<name>/`. The server and the Viewer name them `evolutions/<name>/<file>`. */
export function evolutionPath(evolution: string, file: string): string {
  return `evolutions/${evolution}/${file}`;
}

export function parseEvolutionPath(path: string): { evolution: string; file: string } | null {
  const [, evolution, file] = /^evolutions\/([^/]+)\/(.+)$/.exec(path) ?? [];
  return evolution === undefined ? null : { evolution, file };
}

export function generationRace(number: number): string {
  return `generation-${String(number).padStart(4, "0")}`;
}

export function parseGenerationRace(race: string): number | null {
  const number = /^generation-(\d+)$/.exec(race)?.[1];
  return number === undefined ? null : Number(number);
}

export type TeamMon = { species: string; nickname: string; level: number; maxHp: number; moves: string[] };

export type MonHealth = { hp: number; status: Status };

export type BattleSide = Omit<TeamMon, "moves"> & MonHealth;

export type GridMon = Pick<TeamMon, "species" | "nickname" | "level" | "maxHp"> & MonHealth;

export function gridMon({ species, nickname, level, hp, maxHp, status }: GridMon): GridMon {
  return { species, nickname, level, hp, maxHp, status };
}

/** `health` follows the order of the last `team`. `trainer`: null in a wild battle. `player` and `foe`: null until the game has loaded them. */
export type StateEntry = { frame: number } & ({ kind: "team"; team: TeamMon[] } | { kind: "health"; health: MonHealth[] } | { kind: "battle"; trainer: string | null; player: BattleSide | null; foe: BattleSide | null });

export const ADVICE_PARTS = ["team", "shopping", "progress", "battles"] as const;

/** A Pokémon of the party, by nickname, that the Coach wants at this level. */
export type TrainGoal = { pokemon: string; level: number };

/** `catchNew` and `train`: since bot version 42, each turn of the Coach writes them again, in place of the last ones. */
export type CoachAdvice = Partial<Record<(typeof ADVICE_PARTS)[number], string>> & { catchNew?: boolean; train?: TrainGoal[] };

export const ADVICE_LABELS = { team: "Team", shopping: "Shopping", progress: "Progress", battles: "Battles" } as const;

/** The labels in the order that the prompt and the Viewer show them. "Advice" is the one text that the Coach wrote before bot version 34. */
export const ADVICE_ORDER = ["Advice", ...ADVICE_PARTS.map((part) => ADVICE_LABELS[part])];

export function adviceEntries(advice: string | CoachAdvice | undefined): { label: string; text: string }[] {
  if (typeof advice === "string") return advice ? [{ label: "Advice", text: advice }] : [];
  return ADVICE_PARTS.flatMap((part) => (advice?.[part] ? [{ label: ADVICE_LABELS[part], text: advice[part] }] : []));
}

/** `catchNew` and `train` as texts, for the Viewer: none for an advice that does not write them. */
export function wantEntries(advice: string | CoachAdvice | undefined): { label: string; text: string }[] {
  if (typeof advice !== "object" || advice.catchNew === undefined) return [];
  const train = (advice.train ?? []).map(({ pokemon, level }) => `${pokemon} to level ${level}`).join(", ");
  return [
    { label: "Catch", text: advice.catchNew ? "a new species" : "no new species now" },
    { label: "Train", text: train || "no Pokémon" },
  ];
}

/** Adds an advice to the advice in force: each part replaces its last text. The first advice in parts of an Extended Run ends the one advice of its older part. */
export function addAdvice(inForce: Map<string, { text: string; from: number }>, advice: string | CoachAdvice | undefined, from: number): void {
  if (advice !== undefined && typeof advice !== "string") inForce.delete("Advice");
  for (const { label, text } of adviceEntries(advice)) inForce.set(label, { text, from });
}

export function callKind({ character, reflection, review }: Pick<ModelEvent, "character" | "reflection" | "review">): "character" | "reflection" | "review" | undefined {
  return character ? "character" : reflection ? "reflection" : review ? "review" : undefined;
}

export function modelEvents<E extends LightEvent>(events: readonly E[]): Extract<E, { type: "model" }>[] {
  return events.filter((e): e is Extract<E, { type: "model" }> => e.type === "model");
}

export type ShownModelEvent = LightModelEvent & { turnLines: string[]; reviewRequest: string | null };

export type ShownEvent = Exclude<LightEvent, { type: "model" }> | ShownModelEvent;

export const PROMPT_BATCH = 32;

export function promptBatch(event: number): number {
  return Math.floor(event / PROMPT_BATCH);
}

export type PromptSource = { bot: number } | { record: string } | null;

export function samePromptSource(a: PromptSource, b: PromptSource): boolean {
  if (a === null || b === null) return a === b;
  return "bot" in a ? "bot" in b && a.bot === b.bot : "record" in b && a.record === b.record;
}

export function promptsUrl(source: NonNullable<PromptSource>, from: number, to: number): string {
  const run = "bot" in source ? `bot=${source.bot}` : `record=${encodeURIComponent(source.record)}`;
  return `/prompts?${run}&from=${from}&to=${to}`;
}

export const OPENING_STEPS = ["Reading the Run record", "Reading its parent Run record", "Starting the replay"] as const;

export type Opening = { name: string; step: (typeof OPENING_STEPS)[number] };
