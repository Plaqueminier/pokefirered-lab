// From the same origin, the buttons alone replay a Run: the game reads no input while it is frozen (ADR 0002).
import { mkdir, open, readdir, rename } from "node:fs/promises";
import type { CoachAdvice } from "../protocol";
import { join } from "node:path";
import { type Game, LAST_MILESTONE, MILESTONES, type Milestone } from "../game";
import { DEFAULT_PROVIDER, DEFAULT_STARTER, END_REASONS, type ModelFacts, type ModelProvider, parseRunId, type PlanProvider, type ReasoningLevel, type RecordFacts, runIdText, type Spend, type StarterSpecies, type STARTERS, type StateEntry, type Track, TRACK_FIELD, TRACK_POINT } from "../protocol";
import { Run, type RunOrigin } from "../run";
import type { Fitness } from "../genetic/fitness";
import type { TrainerNames } from "../save-file";
import { isStateEvent, type StateEvent, type StateTrackSnapshot, StateTrackWatch, StateWatch, type StateWatchSnapshot } from "./game-events";
import type { ActionEntry, Bot, KnowledgeLevel, ParentRecord, RunResult } from "./harness";

/** Format 1: the Game events of the state. Format 2: the `track`. Format 3: the State track. */
export const RECORD_FORMAT = 3;

const STATE_EVENTS_FORMAT = 1;

export const RUNS_DIR = join(import.meta.dir, "..", "..", "runs");

export type ButtonHold = [keys: number, frames: number];

/** `trainer`: the battle is against a trainer. A record without the format 1 does not tell it. `foe`: the name of the trainer, or the species of a wild Pokémon. A record from before bot version 48 does not tell it. */
export type GameEvent = { frame: number } & (
  | { type: "map"; map: string }
  | { type: "battle"; state: "start"; trainer?: boolean; foe?: string }
  | { type: "battle"; state: "end" }
  | { type: "milestone"; milestone: Milestone }
  | StateEvent
);

export function isGameEvent(event: RunEvent): event is GameEvent {
  return event.type === "map" || event.type === "battle" || event.type === "milestone" || isStateEvent(event);
}

export function hasStateEvents(record: Pick<RunRecord, "format">): boolean {
  return (record.format ?? 0) >= STATE_EVENTS_FORMAT;
}

type Starter = (typeof STARTERS)[number];

// The reasoning "off" sends the effort "none", which a model that always reasons does not have: give it another level.
/** Always on the provider of the player, so that one limit unit counts both models. */
export type Coach = { id: string };

export type ModelSettings = { id: string; reasoning: ReasoningLevel; thinking: ReasoningLevel; temperature: number | null; starter: Starter; whiteoutLimit: number | null; timeLimit: number | null; coach?: Coach } & ModelLimit;

// Run records from before the Whiteout limit hold `stopAtWhiteout`: true was a limit of 1. A record from before bot version 9 has neither, and continued after a whiteout.
type StoredModelSettings = ModelSettings & { stopAtWhiteout?: boolean };

// Run records from before the Model providers have no provider: they played on OpenRouter.
type ModelLimit = { provider?: "openrouter"; costLimit: number; tokenLimit?: undefined } | { provider: PlanProvider; tokenLimit: number; costLimit?: undefined };

export function providerOf({ provider }: { provider?: ModelProvider }): ModelProvider {
  return provider ?? DEFAULT_PROVIDER;
}

export function limitOf(settings: ModelLimit): Spend {
  return settings.tokenLimit === undefined ? { unit: "dollars", amount: settings.costLimit } : { unit: "tokens", amount: settings.tokenLimit };
}

/** The options of a model bot as a person gives them (the command line, the Viewer): a missing option takes its default. */
export type ModelOptions = { id?: string; provider?: string; costLimit?: number; tokenLimit?: number; reasoning?: string; thinking?: string; temperature?: number | null; starter?: string; whiteoutLimit?: number | null; timeLimit?: number | null; coach?: { id?: string } };

export type SpendLimit = Pick<ModelOptions, "costLimit" | "tokenLimit">;

export type Prompt = { system: string; user: string; turns?: Turn[] };

export type Turn = { assistant: string; user: string };

export type Usage = { promptTokens: number; cachedTokens?: number; completionTokens: number; reasoningTokens: number; cost: number };

/** `say`: since bot version 43, and only when the model wrote one. `voice`: only at the Character turn, since bot version 43. */
export type Decision = { reason: string; action: string; mission: string; objective: string; note: string; say?: string; advice?: string | CoachAdvice; character?: string; voice?: string; starter?: StarterSpecies; names?: TrainerNames };

export type NodeRange = { from: number; to: number };

export type NodeSentence = NodeRange & { sentence: string };

export type ModelAnswer = { model: string; situation: string; prompt: Prompt; answer: string | null; usage: Usage; reasoning?: string; stuck?: number; character?: boolean; reflection?: boolean; review?: boolean; removed?: NodeSentence[] } & (
  | { decision: Decision; error: null }
  | { decision: null; error: string }
);

export type ModelEvent = { type: "model"; frame: number; latencyMs: number } & ModelAnswer;

export type SummaryAnswer = { model: string; prompt: Prompt; answer: string | null; usage: Usage; reasoning?: string } & NodeRange & ({ summary: string; error: null } | { summary: null; error: string });

export type SummaryEvent = { type: "summary"; frame: number; latencyMs: number } & SummaryAnswer;

export type ActionEvent = { type: "action"; frame: number } & ActionEntry;

export type RunEvent = GameEvent | ActionEvent | ModelEvent | SummaryEvent;

/** A Run event with no prompt: the Viewer gets the events in this form, and asks for a prompt only when it shows it. */
export type LightEvent = WithoutPrompt<RunEvent>;

type WithoutPrompt<E> = E extends unknown ? Omit<E, "prompt"> : never;

export type LightModelEvent = WithoutPrompt<ModelEvent>;

export type LightSummaryEvent = WithoutPrompt<SummaryEvent>;

export type BattleStart = Extract<GameEvent, { type: "battle"; state: "start" }>;

export function isBattleStart(event: RunEvent): event is BattleStart {
  return event.type === "battle" && event.state === "start";
}

function withStartFacts(event: RunEvent, starts: ReadonlyMap<number, BattleStart>): RunEvent {
  if (event.type !== "battle" || event.state !== "start") return event;
  const { trainer, foe } = starts.get(event.frame) ?? {};
  return { ...event, ...(trainer === undefined ? {} : { trainer }), ...(foe === undefined ? {} : { foe }) };
}

// Puts the state events of a replay into events with none: for a record from before format 1 (the migration), and for a Continued Run, which reads them again.
export function withStateEvents(events: readonly RunEvent[], replayed: readonly RunEvent[]): RunEvent[] {
  const added = replayed.filter(isStateEvent);
  const starts = new Map(replayed.flatMap((event) => (event.type === "battle" && event.state === "start" ? [[event.frame, event]] : [])));
  const merged: RunEvent[] = [];
  let next = 0;
  for (const event of events) {
    while (next < added.length && (added[next].frame < event.frame || (added[next].frame === event.frame && !isGameEvent(event)))) merged.push(added[next++]);
    merged.push(withStartFacts(event, starts));
  }
  return [...merged, ...added.slice(next)];
}

export type ModelTotals = { calls: number } & Usage;

export type CallTurn = { call: ModelEvent | null; events: Exclude<RunEvent, ModelEvent>[] };

/** The events after each Model call, up to the next one. The first turn has no call when the events do not start with one. */
export function callTurns(events: readonly RunEvent[]): CallTurn[] {
  const turns: CallTurn[] = [];
  for (const event of events) {
    if (event.type === "model") turns.push({ call: event, events: [] });
    else if (turns.length === 0) turns.push({ call: null, events: [event] });
    else turns[turns.length - 1].events.push(event);
  }
  return turns;
}

/** The map of the last `map` event: the map that the player is on now. */
export function currentMap(events: readonly RunEvent[]): string | null {
  return events.findLast((e) => e.type === "map")?.map ?? null;
}

export function sinceLastCall(events: readonly RunEvent[]): readonly RunEvent[] {
  return events.slice(events.findLastIndex((e) => e.type === "model") + 1);
}

export function textsOf(events: readonly RunEvent[]): string[] {
  return events.flatMap((e) => (e.type === "action" && "text" in e.result ? e.result.text : []));
}

export function isSilentRead(event: RunEvent): boolean {
  return event.type === "action" && event.action.name === "readText" && event.result.status === "done" && textsOf([event]).length === 0;
}

/** A decision is a Model call after which the program played an action: a zoom or a viewAtlas is none. */
export function isDecision(turn: CallTurn): turn is CallTurn & { call: ModelEvent } {
  return turn.call !== null && turn.events.some((e) => e.type === "action");
}

export function factsAt(events: readonly RunEvent[], frame: number): { milestone: Milestone | null; battle: boolean; totals: ModelTotals } {
  let milestone: Milestone | null = null;
  let battle = false;
  for (const event of events) {
    if (event.frame > frame) break;
    if (event.type === "milestone") milestone = event.milestone;
    if (event.type === "battle") battle = event.state === "start";
  }
  return { milestone, battle, totals: modelTotals(events.filter((event) => event.frame <= frame)) };
}

export function modelTotals(events: readonly RunEvent[]): ModelTotals {
  const totals: ModelTotals = { calls: 0, promptTokens: 0, completionTokens: 0, reasoningTokens: 0, cost: 0 };
  for (const event of events) {
    if (event.type !== "model" && event.type !== "summary") continue;
    if (event.type === "model") totals.calls++;
    for (const key of ["promptTokens", "completionTokens", "reasoningTokens", "cost"] as const) totals[key] += event.usage[key];
  }
  return totals;
}

type RunBot = Pick<Bot, "name" | "version" | "model" | "genome">;

type RunPart = Continuation & { bot: RunBot; result: RunResult };

/** `parent`: the file in lab/runs/ of the Run record that this Run continues, and `runStart` the first frame of this Run. `genomeId`: the id of the Genome in its Evolution. `fitness`: the Fitness of the Run, at a new best of an Evolution. */
export type RunHeader = Omit<RunOrigin, "names"> & { names?: TrainerNames | null; knowledge: KnowledgeLevel; bot: RunBot; parent?: string; runStart?: number; parts?: RunPart[]; fitness?: Fitness; genomeId?: number };

/** The Run record with the id of its Genome in the header, and the Fitness of the Run when it is given. */
export function withGenome(record: RunRecord, genomeId: number, fitness?: Fitness): RunRecord {
  return { ...record, header: { ...record.header, genomeId, ...(fitness ? { fitness } : {}) } };
}

export type RunRecord = { format?: number; header: RunHeader; buttons: ButtonHold[]; events: RunEvent[]; track?: Track; state?: StateEntry[]; result: RunResult };

export type CurrentRecord = RunRecord & { track: Track; state: StateEntry[] };

export function isCurrentRecord(record: RunRecord): record is CurrentRecord {
  return (record.format ?? 0) >= RECORD_FORMAT && record.track !== undefined && record.state !== undefined;
}

export class ButtonTrack {
  holds: ButtonHold[] = [];

  restore(holds: readonly ButtonHold[]): void {
    this.holds = holds.map(([keys, frames]): ButtonHold => [keys, frames]);
  }

  push(keys: number): void {
    const last = this.holds.at(-1);
    if (last?.[0] === keys) last[1]++;
    else this.holds.push([keys, 1]);
  }
}

export type GameWatchSnapshot = { map: string | null; battle: boolean; milestones: Set<Milestone>; maps: Set<string>; levels: number; flags: number; facing: number; stateEvents: StateWatchSnapshot; stateTrack: StateTrackSnapshot };

export class GameWatch {
  #map: string | null = null;
  #battle = false;
  #milestones = new Set<Milestone>();
  #maps = new Set<string>();
  #levels = 0;
  #flags = 0;
  #facing = 0;
  readonly #stateEvents: StateWatch;
  readonly #stateTrack: StateTrackWatch;
  track: Track = [];

  constructor(private readonly game: Game) {
    this.#stateEvents = new StateWatch(game);
    this.#stateTrack = new StateTrackWatch(game);
  }

  get stateTrack(): readonly StateEntry[] {
    return this.#stateTrack.entries;
  }

  snapshot(): GameWatchSnapshot {
    return {
      map: this.#map,
      battle: this.#battle,
      milestones: this.#milestones,
      maps: this.#maps,
      levels: this.#levels,
      flags: this.#flags,
      facing: this.#facing,
      stateEvents: this.#stateEvents.snapshot(),
      stateTrack: this.#stateTrack.snapshot(),
    };
  }

  restore(snapshot: GameWatchSnapshot, { track, state }: CurrentRecord): void {
    this.#map = snapshot.map;
    this.#battle = snapshot.battle;
    this.#milestones = snapshot.milestones;
    this.#maps = snapshot.maps;
    this.#levels = snapshot.levels;
    this.#flags = snapshot.flags;
    this.#facing = snapshot.facing;
    this.#stateEvents.restore(snapshot.stateEvents);
    this.#stateTrack.restore(snapshot.stateTrack, state);
    this.track = Array.from(track);
  }

  /** A whiteout clears the flags of the Elite Four, so the flags alone lose their Milestones. */
  milestones(): Milestone[] {
    const now = this.game.milestoneFlags();
    return MILESTONES.filter((milestone) => this.#milestones.has(milestone) || now.includes(milestone));
  }

  get gameProgress(): number {
    this.#levels = Math.max(this.#levels, this.game.partyLevels().reduce((sum, level) => sum + level, 0));
    this.#flags = Math.max(this.#flags, this.game.flagProgress());
    return this.#maps.size + this.#milestones.size + this.#levels + this.#flags;
  }

  onFrame(frame: number): GameEvent[] {
    const events: GameEvent[] = [];
    const battle = this.game.battleUnderway();
    if (battle !== this.#battle) {
      events.push(battle ? this.#battleStart(frame) : { frame, type: "battle", state: "end" });
      this.#stateTrack.onBattleChange(frame, battle);
    }
    this.#battle = battle;
    const mode = this.game.mode();
    if (mode !== "other") {
      const map = this.game.map().name;
      if (map !== this.#map) events.push({ frame, type: "map", map });
      this.#maps.add(map);
      this.#map = map;
      for (const milestone of this.game.milestoneFlags()) {
        if (this.#milestones.has(milestone)) continue;
        this.#milestones.add(milestone);
        events.push({ frame, type: "milestone", milestone });
      }
    }
    // Before the first map, the game has not loaded the save yet.
    if (this.#map === null) return events;
    events.push(...this.#stateEvents.onFrame(mode).map((event) => ({ frame, ...event })));
    this.#stateTrack.onFrame(frame);
    if (mode === "battle") this.#stateTrack.onBattleFrame(frame);
    // The game moves the save block in memory at each map load: out of the overworld, the place can read as zeros.
    if (mode === "overworld") this.#onPlace(frame);
    return events;
  }

  #battleStart(frame: number): GameEvent {
    const reads = this.game.eventReads();
    const foe = reads.battleFoe();
    return { frame, type: "battle", state: "start", trainer: reads.trainerBattle(), ...(foe === null ? {} : { foe }) };
  }

  #onPlace(frame: number): void {
    const { group, num, x, y, facing } = this.game.place();
    if (facing !== null) this.#facing = facing;
    const point = [group, num, x, y, this.#facing];
    const last = this.track.length - TRACK_POINT + TRACK_FIELD.group;
    if (point.every((value, i) => this.track[last + i] === value)) return;
    this.track.push(frame, ...point);
  }
}

export class RecordPlayer {
  readonly frames: number;
  readonly gameEvents: GameEvent[];
  /** False for a record without the format 1. */
  readonly stateEvents: boolean;
  #frame = 0;
  #hold = 0;
  #inHold = 0;
  #event = 0;
  #played: readonly RunEvent[] = [];
  readonly #record: RunRecord;

  constructor(record: RunRecord) {
    this.#record = record;
    this.frames = record.buttons.reduce((frames, [, count]) => frames + count, 0);
    this.gameEvents = record.events.filter(isGameEvent);
    this.stateEvents = hasStateEvents(record);
  }

  get frame(): number {
    return this.#frame;
  }

  get ended(): boolean {
    return this.#frame >= this.frames;
  }

  next(): number {
    if (this.ended) throw new Error("the Run record has no more frames");
    const [keys, count] = this.#record.buttons[this.#hold];
    if (++this.#inHold === count) {
      this.#hold++;
      this.#inHold = 0;
    }
    this.#frame++;
    return keys;
  }

  seek(frame: number): void {
    let left = Math.max(0, Math.min(frame, this.frames));
    this.#frame = left;
    this.#hold = 0;
    this.#event = 0;
    const { buttons } = this.#record;
    while (this.#hold < buttons.length && left >= buttons[this.#hold][1]) left -= buttons[this.#hold++][1];
    this.#inHold = left;
  }

  get result(): RunResult {
    return this.#record.result;
  }

  get header(): RunHeader {
    return this.#record.header;
  }

  /** `first`: the first event to count, for a Continued Run that counts its own calls. */
  modelTotalsFrom(first: number): ModelTotals {
    return modelTotals(this.#record.events.slice(first));
  }

  get events(): readonly RunEvent[] {
    return this.#record.events;
  }

  played(): readonly RunEvent[] {
    const { events } = this.#record;
    while (this.#event < events.length && events[this.#event].frame <= this.#frame) this.#event++;
    if (this.#played.length !== this.#event) this.#played = events.slice(0, this.#event);
    return this.#played;
  }
}

const KEYFRAME_FRAMES = 3600;
const MAX_KEYFRAMES = 256;

// Above MAX_KEYFRAMES, keep every second one and double the interval: a long Run stays within the limit.
export class Keyframes<K extends { frame: number }> {
  #list: K[] = [];
  #interval = KEYFRAME_FRAMES;
  #reached = -1;

  get reached(): number {
    return Math.max(0, this.#reached);
  }

  onFrame(frame: number, take: () => K): void {
    if (frame <= this.#reached) return;
    this.#reached = frame;
    if (frame % this.#interval !== 0) return;
    this.#list.push(take());
    if (this.#list.length <= MAX_KEYFRAMES) return;
    this.#list = this.#list.filter((_, i) => i % 2 === 0);
    this.#interval *= 2;
  }

  before(frame: number): K | undefined {
    return this.#list.findLast((keyframe) => keyframe.frame <= frame);
  }
}

export type Replay = { events: GameEvent[]; frame: number; screen: string; track: Track; state: StateEntry[] };


export function originDifferences(run: Run, record: RunRecord): (keyof RunOrigin)[] {
  return (Object.keys(run.origin) as (keyof RunOrigin)[]).filter((key) => !Bun.deepEquals(run.origin[key], record.header[key] ?? null));
}

const EVENT_TYPES = new Set<unknown>(["action", "model", "summary", "map", "battle", "milestone"] satisfies RunEvent["type"][]);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isRunEvent(value: unknown): value is RunEvent {
  if (!isObject(value) || !Number.isInteger(value.frame)) return false;
  if (!EVENT_TYPES.has(value.type) && !(typeof value.type === "string" && isStateEvent({ type: value.type }))) return false;
  return value.type !== "action" || (isObject(value.action) && isObject(value.result));
}

export function isRunRecord(value: unknown): value is RunRecord {
  if (!isObject(value) || !isObject(value.header) || !isObject(value.result)) return false;
  const { buttons, events } = value;
  if (!Array.isArray(buttons) || !Array.isArray(events)) return false;
  const holdsOk = buttons.every((hold) => Array.isArray(hold) && Number.isInteger(hold[0]) && Number.isInteger(hold[1]) && hold[1] > 0);
  return holdsOk && events.every((event, i) => isRunEvent(event) && (i === 0 || events[i - 1].frame <= event.frame));
}

/** A Run record from before the Memory tree has `notes` in its decisions, in place of `note`. */
export function readRecord(value: unknown): RunRecord | null {
  return isRunRecord(value) ? { ...value, events: value.events.map(oldNotes) } : null;
}

function oldNotes(event: RunEvent): RunEvent {
  if (event.type !== "model" || event.decision === null) return event;
  const { notes, ...decision } = event.decision as Decision & { notes?: string };
  return notes === undefined ? event : { ...event, decision: { ...decision, note: notes } };
}

export async function replay(record: RunRecord): Promise<Replay> {
  const run = await Run.open({ names: record.header.names, seed: record.header.seed });
  try {
    const differences = originDifferences(run, record);
    if (differences.length > 0) throw new Error(`the Run record does not replay here: different ${differences.join(", ")}`);
    const watch = new GameWatch(run.game);
    const events: GameEvent[] = [];
    const player = new RecordPlayer(record);
    while (!player.ended) {
      run.runFrame(player.next());
      events.push(...watch.onFrame(run.frame));
    }
    return { events, frame: run.frame, screen: run.screenHash(), track: watch.track, state: [...watch.stateTrack] };
  } finally {
    run.core.close();
  }
}

export async function readRunRecord(name: string): Promise<RunRecord | null> {
  return readRecord(await Bun.file(join(RUNS_DIR, name)).json().catch(() => null));
}

export async function parentRecord(name: string): Promise<ParentRecord> {
  const record = await readRunRecord(name);
  if (!record) throw new Error(`${name} is not a Run record`);
  return { name, record };
}

/** The events of a Continued Run start with the `events` events of its parent; `frame` is its first frame. */
export type Continuation = { frame: number; events: number };

export function continuationOf(parent: RunRecord): Continuation {
  return { frame: new RecordPlayer(parent).frames, events: parent.events.length };
}

/** `earlierEvents`: the events of `old` in `played`. The replay of a record from before format 1 adds to them. */
export function extendedRecord(played: RunRecord, old: RunRecord, earlierEvents: number): RunRecord {
  const part: RunPart = { frame: new RecordPlayer(old).frames, events: earlierEvents, bot: old.header.bot, result: old.result };
  return { ...played, header: { ...played.header, parent: old.header.parent, runStart: old.header.runStart, parts: [...(old.header.parts ?? []), part] } };
}

/** The bot that played a frame: each earlier part of a Run has its own bot, and the header keeps the bot of the last part. */
export function botAtFrame({ bot, parts }: RunHeader, frame: number): RunHeader["bot"] {
  return parts?.find((part) => frame < part.frame)?.bot ?? bot;
}

// Before the starter option, the model chose freely; before the thinking option, all the Model calls had one level.
export function currentSettings({ stopAtWhiteout, ...settings }: StoredModelSettings): ModelSettings {
  const whiteoutLimit = "whiteoutLimit" in settings ? settings.whiteoutLimit : stopAtWhiteout ? 1 : null;
  return { ...settings, starter: settings.starter ?? DEFAULT_STARTER, thinking: settings.thinking ?? settings.reasoning, whiteoutLimit, timeLimit: settings.timeLimit ?? null };
}

/** The whiteouts of a Run that starts at the frame `runStart`, up to the frame `last`: a Continued Run does not count the ones of its parent. */
export function runWhiteouts(events: readonly RunEvent[], runStart: number, last = Number.POSITIVE_INFINITY): number {
  return events.filter((event) => event.type === "whiteout" && event.frame >= runStart && event.frame <= last).length;
}

/** The first frame of the Run of a Run record: the end of its parent, also for an Extended Run of a Continued Run. */
export async function runStartFrame(header: RunHeader): Promise<number> {
  return header.runStart ?? (await parentEnd(header))?.frame ?? 0;
}

async function parentEnd(header: RunHeader): Promise<Continuation | null> {
  if (header.parent === undefined) return null;
  const parent = await readRunRecord(header.parent);
  return parent && continuationOf(parent);
}

export function extendedOptions(settings: ModelSettings | undefined, limit: SpendLimit): ModelOptions {
  return settings ? { ...currentSettings(settings), ...limit } : {};
}

export async function replayStart(header: RunHeader, onReadParent?: () => void): Promise<Continuation | null> {
  const last = header.parts?.at(-1);
  if (last) return { frame: last.frame, events: last.events };
  if (header.parent !== undefined) onReadParent?.();
  return parentEnd(header);
}

export function modelFacts(given: ModelSettings): ModelFacts {
  const settings = currentSettings(given);
  const { id, reasoning, thinking, starter, whiteoutLimit, timeLimit, coach } = settings;
  return { id, provider: providerOf(settings), reasoning, thinking, starter, whiteoutLimit, timeLimit, ...(coach ? { coach } : {}), limit: limitOf(settings) };
}

const HEADER_BYTES = 64 * 1024;

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// A Run record has tens of MB, and the form asks for all the headers at once.
export async function readRunHeader(name: string, dir = RUNS_DIR): Promise<RunHeader | null> {
  return (await readRunHead(name, dir))?.header ?? null;
}

async function readRunHead(name: string, dir: string): Promise<{ header: RunHeader; whole: Record<string, unknown> | null } | null> {
  const file = Bun.file(join(dir, name));
  const start = await file.slice(0, HEADER_BYTES).text().catch(() => "");
  const end = start.indexOf(',"buttons":');
  const head = end < 0 ? null : parsedJson(`${start.slice(0, end)}}`);
  if (isObject(head) && isRunHeader(head.header)) return { header: head.header, whole: null };
  const whole: unknown = await file.json().catch(() => null);
  return isObject(whole) && isRunHeader(whole.header) ? { header: whole.header, whole } : null;
}

type RecordEnd = Pick<RecordFacts, "endReason" | "atLastMilestone">;

// The Harness writes the result after the events. A migration of an old record writes the State track after it, so the result is not always near the end: then the end is unknown.
async function readRecordEnd(name: string, dir: string): Promise<RecordEnd> {
  const file = Bun.file(join(dir, name));
  const tail = await file.slice(Math.max(0, file.size - HEADER_BYTES)).text().catch(() => "");
  const at = tail.lastIndexOf(',"result":');
  return resultEnd(at < 0 ? null : parsedJson(tail.slice(at + ',"result":'.length, -1)));
}

export function resultEnd(result: unknown): RecordEnd {
  const { endReason, milestones } = isObject(result) ? result : {};
  return { endReason: END_REASONS.find((known) => known === endReason) ?? null, atLastMilestone: Array.isArray(milestones) && milestones.includes(LAST_MILESTONE) };
}

function isRunHeader(value: unknown): value is RunHeader {
  return isObject(value) && isObject(value.bot) && typeof value.bot.name === "string" && typeof value.bot.version === "string";
}

export async function recordFacts(names: readonly string[], dir = RUNS_DIR): Promise<Record<string, RecordFacts>> {
  const records = (
    await Promise.all(
      names.map(async (name) => {
        const head = await readRunHead(name, dir);
        return head && { name, header: head.header, end: head.whole ? resultEnd(head.whole.result) : await readRecordEnd(name, dir) };
      }),
    )
  ).filter((record) => record !== null);
  const continued = new Set(records.map(({ header }) => header.parent));
  return Object.fromEntries(
    records.map(({ name, header: { bot }, end }): [string, RecordFacts] => [name, { bot: bot.name, version: bot.version, model: bot.model ? modelFacts(bot.model) : null, continued: continued.has(name), ...end }]),
  );
}

async function nextRunId(dir: string): Promise<string> {
  const ids = (await readdir(dir)).map((file) => parseRunId(file) ?? 0);
  return runIdText(Math.max(0, ...ids) + 1);
}

let writing: Promise<string> = Promise.resolve("");

/** The file name starts with the Run id, so that the files sort in the order of the Runs. */
export function writeRecord(record: RunRecord, dir = RUNS_DIR): Promise<string> {
  // Two Runs can end at the same time: one write at a time, so that each one reads the id of the other.
  writing = writing
    .catch(() => "")
    .then(async () => {
      await mkdir(dir, { recursive: true });
      const { name, version } = record.header.bot;
      const path = join(dir, `${await nextRunId(dir)}-${name}-${version}-${new Date().toISOString().replaceAll(":", "-")}.json`);
      await Bun.write(path, JSON.stringify(record));
      return path;
    });
  return writing;
}

// The old file is the only copy of the Run: a crash in the write must leave it whole.
export async function replaceRecord(name: string, record: RunRecord, dir = RUNS_DIR): Promise<string> {
  const path = join(dir, name);
  const file = await open(`${path}.tmp`, "w");
  try {
    await file.writeFile(JSON.stringify(record));
    await file.sync();
  } finally {
    await file.close();
  }
  await rename(`${path}.tmp`, path);
  return path;
}
