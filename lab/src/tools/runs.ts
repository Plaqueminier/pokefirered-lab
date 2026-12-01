// Usage: bun run runs <list | show | events | grep> …: see lab/README.md, "Read a Run record".
import { existsSync } from "node:fs";
import { mkdir, readdir, rename, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { MILESTONES, type Milestone } from "../game";
import { errorText, type RunResult } from "../harness/harness";
import { type LightModelEvent, type LightSummaryEvent, readRecord, type RunEvent, type RunHeader, type RunRecord, RUNS_DIR } from "../harness/record";
import { REFLECTION_EVERY } from "../model/decision";
import { GBA_FPS, parseRunId } from "../protocol";

/** Change it when the shape of a cached record or summary changes: the command then reads each record again. */
const CACHE_VERSION = 1;
const CACHE_DIR = join(import.meta.dir, "..", "..", ".cache", "runs");
const DECISIONS = 10;
const STRETCHES = 10;
const TOP_MAPS = 10;

/** A model event with no prompt, no reasoning, and no answer when the Bot read a decision from it: these hold 97 % of a record. */
export type LeanModelEvent = Omit<LightModelEvent, "answer" | "reasoning"> & { answer?: string | null };

type LeanSummaryEvent = Omit<LightSummaryEvent, "answer" | "reasoning">;

export type LeanEvent = Exclude<RunEvent, { type: "model" | "summary" }> | LeanModelEvent | LeanSummaryEvent;

/** `frames`: the frames of the buttons. The frames of the events count from the same frame 0. */
export type LeanRecord = { header: RunHeader; result: RunResult; frames: number; events: LeanEvent[] };

export type PartEnd = { version: string; model: string | null; coach: string | null; endReason: string; frame: number };

/** The facts of one line of `list`. */
export type RunSummary = { bot: string; parent: string | null; parts: PartEnd[]; milestones: Milestone[]; frames: number; whiteouts: number };

type CacheKey = { version: number; size: number; mtimeMs: number };

export function leanRecord(record: RunRecord): LeanRecord {
  const events = record.events.map((event): LeanEvent => {
    if (event.type === "summary") {
      const { prompt: _, answer: __, reasoning: ___, ...lean } = event;
      return lean;
    }
    if (event.type !== "model") return event;
    const { prompt: _, answer, reasoning: __, ...lean } = event;
    return event.decision === null ? { ...lean, answer } : lean;
  });
  return { header: record.header, result: record.result, frames: record.buttons.reduce((sum, [, count]) => sum + count, 0), events };
}

/** The end of each part of the Run record: the earlier parts of an Extended Run, then the last part, which the header and the result tell. */
function partEnds({ header, result, frames }: Pick<LeanRecord, "header" | "result" | "frames">): PartEnd[] {
  const end = (bot: RunHeader["bot"], endReason: string, frame: number): PartEnd => ({ version: bot.version, model: bot.model?.id ?? null, coach: bot.model?.coach?.id ?? null, endReason, frame });
  return [...(header.parts ?? []).map((part) => end(part.bot, part.result.endReason, part.frame)), end(header.bot, result.endReason, frames)];
}

export function runSummary(record: LeanRecord): RunSummary {
  return {
    bot: record.header.bot.name,
    parent: record.header.parent ?? null,
    parts: partEnds(record),
    milestones: record.result.milestones,
    frames: record.frames,
    whiteouts: record.events.filter((event) => event.type === "whiteout" && event.frame >= (record.header.runStart ?? 0)).length,
  };
}

/** The game time of a frame, `h:mm:ss`, at 59.7275 frames each second. */
export function gameClock(frame: number): string {
  const seconds = Math.floor(frame / GBA_FPS);
  return `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

const at = (frame: number) => `frame ${frame} (${gameClock(frame)})`;

/** Equal neighbours in one item: `token limit ×3`. */
function runLengths(items: readonly string[]): string {
  const groups: [string, number][] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last?.[0] === item) last[1]++;
    else groups.push([item, 1]);
  }
  return groups.map(([item, count]) => (count > 1 ? `${item} ×${count}` : item)).join(", ");
}

function playerText(parts: readonly PartEnd[]): string {
  const players = parts.map(({ model, coach }) => (model === null ? "no model" : coach === null ? model : `${model} + coach ${coach}`));
  return [...new Set(players)].join(" then ");
}

function versionText(parts: readonly PartEnd[]): string {
  const versions = [...new Set(parts.map((part) => part.version))];
  return versions.length === 1 ? `v${versions[0]}` : `v${versions[0]}..${versions.at(-1)}`;
}

function sizeText(bytes: number): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${(bytes / 1e6).toFixed(1)} MB`;
}

function dateText(ms: number): string {
  const date = new Date(ms);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

type FileFacts = { name: string; size: number; mtimeMs: number; checkpoint: boolean };

function listColumns(summary: RunSummary, file: FileFacts): string[] {
  const id = String(parseRunId(file.name) ?? "?").padStart(5, "0");
  return [
    id,
    summary.bot === "model" ? playerText(summary.parts) : summary.bot,
    versionText(summary.parts),
    summary.milestones.at(-1) ?? "no Milestone",
    gameClock(summary.frames),
    `${summary.whiteouts} whiteout${summary.whiteouts === 1 ? "" : "s"}`,
    dateText(file.mtimeMs),
    sizeText(file.size),
    file.checkpoint ? "checkpoint" : "-",
    runLengths(summary.parts.map((part) => part.endReason)),
  ];
}

function table(rows: readonly string[][]): string[] {
  const widths = rows[0]?.map((_, i) => Math.max(...rows.map((row) => row[i].length))) ?? [];
  return rows.map((row) => row.map((cell, i) => (i === row.length - 1 ? cell : cell.padEnd(widths[i]))).join("  "));
}

function flat(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function modelOf(events: readonly LeanEvent[]): LeanModelEvent[] {
  return events.filter((event): event is LeanModelEvent => event.type === "model");
}

/** The frame of each Milestone, in the order of the Run. */
function milestoneFrames(events: readonly LeanEvent[]): { milestone: Milestone; frame: number }[] {
  return events.flatMap((event) => (event.type === "milestone" ? [{ milestone: event.milestone, frame: event.frame }] : []));
}

/** The map of the last `map` event at or before the frame. */
function mapAt(events: readonly LeanEvent[], frame: number): string | null {
  return events.findLast((event): event is Extract<LeanEvent, { type: "map" }> => event.type === "map" && event.frame <= frame)?.map ?? null;
}

export type Whiteout = { frame: number; map: string | null; foe: string | null; trainer: boolean };

/** Each whiteout, with the foe of the battle that it ends: the last battle start before it, when its battle ends at or after the whiteout. */
export function whiteouts(events: readonly LeanEvent[]): Whiteout[] {
  const list: Whiteout[] = [];
  let battle: { foe: string | null; trainer: boolean; end: number | null } | null = null;
  for (const event of events) {
    if (event.type === "battle") {
      if (event.state === "start") battle = { foe: event.foe ?? null, trainer: event.trainer ?? false, end: null };
      else if (battle) battle.end = event.frame;
    }
    if (event.type !== "whiteout") continue;
    const inBattle = battle !== null && (battle.end === null || battle.end >= event.frame);
    list.push({ frame: event.frame, map: mapAt(events, event.frame), foe: inBattle ? battle?.foe ?? "unknown" : null, trainer: inBattle && (battle?.trainer ?? false) });
  }
  return list;
}

/** `to`: the frame of the last Model call of the stretch. `open`: the stretch continues at the end of the record. */
export type StuckStretch = { from: number; to: number; max: number; open: boolean };

/** The Model calls in a row with a Stuck counter above 0. A Model call of an old record has no Stuck counter: it does not stop a stretch. */
export function stuckStretches(events: readonly LeanEvent[]): StuckStretch[] {
  const stretches: StuckStretch[] = [];
  for (const { stuck, frame } of modelOf(events)) {
    if (stuck === undefined) continue;
    const last = stretches.at(-1);
    if (stuck === 0) {
      if (last) last.open = false;
    } else if (last?.open) {
      last.to = frame;
      last.max = Math.max(last.max, stuck);
    } else stretches.push({ from: frame, to: frame, max: stuck, open: true });
  }
  return stretches;
}

/** How many times the player entered each map from the frame `from`, the most first. */
function mapEntries(events: readonly LeanEvent[], from: number, to = Number.POSITIVE_INFINITY): [string, number][] {
  const counts = new Map<string, number>();
  for (const event of events) if (event.type === "map" && event.frame >= from && event.frame <= to) counts.set(event.map, (counts.get(event.map) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

function entriesText(entries: readonly [string, number][]): string {
  return entries.length === 0 ? "none" : entries.map(([map, count]) => `${map} ×${count}`).join(", ");
}

const DECISION_FIELDS = ["reason", "action", "mission", "objective", "note", "say", "advice", "character", "voice"] as const;

const GREP_FIELDS = ["situation", ...DECISION_FIELDS, "error", "summary"] as const;

type GrepField = (typeof GREP_FIELDS)[number];

function fieldText(event: LeanEvent, field: GrepField): string | null {
  if (event.type === "summary") return field === "summary" ? event.summary : field === "error" ? event.error : null;
  if (event.type !== "model") return null;
  if (field === "situation") return event.situation;
  if (field === "error") return event.error === null ? null : `${event.error}${event.answer ? ` (answer: ${event.answer})` : ""}`;
  if (field === "summary" || event.decision === null) return null;
  const value = event.decision[field];
  return value === undefined ? null : typeof value === "string" ? value : JSON.stringify(value);
}

function callFlags(call: LeanModelEvent): string {
  const kinds = [call.character && "character", call.reflection && "reflection", call.review && "review"].filter(Boolean);
  return [call.stuck === undefined ? "no Stuck counter" : `stuck ${call.stuck}`, ...kinds].join(", ");
}

function decisionLines(call: LeanModelEvent): string[] {
  const head = `${at(call.frame)} [${callFlags(call)}] ${flat(call.situation)}`;
  const fields = call.decision === null ? ["error" as const] : (["action", "reason", "note", "say"] as const);
  return [head, ...fields.flatMap((field) => {
    const text = fieldText(call, field);
    return text ? [`    ${field}: ${flat(text)}`] : [];
  })];
}

function actionText({ action, result }: Extract<LeanEvent, { type: "action" }>): string {
  const { name, ...args } = action;
  const texts = "text" in result ? ` | text: ${flat(result.text.join(" / "))}` : "";
  return `${name}${Object.keys(args).length > 0 ? ` ${JSON.stringify(args)}` : ""} -> ${result.status}, ${result.frames} frames${texts}`;
}

/** One event as text, with no frame. */
function eventText(event: LeanEvent): string {
  switch (event.type) {
    case "model":
      return event.decision === null
        ? `model [${callFlags(event)}] ${flat(event.situation)} | error: ${flat(event.error ?? "")}`
        : `model [${callFlags(event)}] ${flat(event.situation)} | ${DECISION_FIELDS.flatMap((field) => {
            if (field === "character" || field === "voice") return [];
            const text = fieldText(event, field);
            return text ? [`${field}: ${flat(text)}`] : [];
          }).join(" | ")}`;
    case "summary":
      return `summary of nodes ${event.from}-${event.to}: ${flat(event.summary ?? `error: ${event.error}`)}`;
    case "action":
      return `action ${actionText(event)}`;
    case "map":
      return `map ${event.map}`;
    case "milestone":
      return `milestone ${event.milestone}`;
    case "battle":
      return event.state === "end" ? "battle end" : `battle start${event.trainer === undefined ? "" : event.trainer ? ", trainer" : ", wild"}${event.foe ? ` ${event.foe}` : ""}`;
    case "faint":
      return `faint ${event.side} ${event.species}`;
    case "whiteout":
      return "whiteout";
    default: {
      const { frame: _, type, ...rest } = event;
      return `${type} ${JSON.stringify(rest)}`;
    }
  }
}

const EVENT_TYPES = ["model", "summary", "action", "map", "battle", "milestone", "heal", "purchase", "item", "catch", "faint", "level", "money", "trainer", "obstacle", "flash", "surf", "strength", "fly", "whiteout"] as const;

/** A Milestone of the Run, or a frame. */
function frameOf(events: readonly LeanEvent[], bound: string): number {
  if (/^\d+$/.test(bound)) return Number(bound);
  if (!MILESTONES.includes(bound as Milestone)) throw new Error(`"${bound}" is not a frame or a Milestone. The Milestones: ${MILESTONES.join(", ")}`);
  const frame = milestoneFrames(events).find((m) => m.milestone === bound)?.frame;
  if (frame === undefined) throw new Error(`the Run has no Milestone ${bound}`);
  return frame;
}

export type EventFilter = { types?: readonly string[]; from?: string; to?: string; last?: number };

/** One line for each event of the filter: the frame, the game time and the event. */
export function eventLines(record: LeanRecord, { types, from, to, last }: EventFilter): string[] {
  const unknown = types?.filter((type) => !(EVENT_TYPES as readonly string[]).includes(type)) ?? [];
  if (unknown.length > 0) throw new Error(`no event type ${unknown.join(", ")}. The types: ${EVENT_TYPES.join(", ")}`);
  const first = from === undefined ? 0 : frameOf(record.events, from);
  const end = to === undefined ? Number.POSITIVE_INFINITY : frameOf(record.events, to);
  const lines = record.events
    .filter((event) => event.frame >= first && event.frame <= end && (!types || types.includes(event.type)))
    .map((event) => `${String(event.frame).padStart(8)}  ${gameClock(event.frame).padStart(8)}  ${eventText(event)}`);
  return last === undefined ? lines : lines.slice(-last);
}

/** The Model calls and Summary calls whose field matches, one line each. */
export function grepLines(record: LeanRecord, pattern: RegExp, fields: readonly string[]): string[] {
  const unknown = fields.filter((field) => !(GREP_FIELDS as readonly string[]).includes(field));
  if (unknown.length > 0) throw new Error(`no field ${unknown.join(", ")}. The fields: ${GREP_FIELDS.join(", ")}`);
  return record.events.flatMap((event) =>
    (fields as GrepField[]).flatMap((field) => {
      const text = fieldText(event, field);
      if (text === null || !pattern.test(text)) return [];
      const where = event.type === "model" ? ` [${callFlags(event)}] ${flat(event.situation)}` : "";
      return [`${at(event.frame)}${where}\n    ${field}: ${flat(text)}`];
    }),
  );
}

export type ShowOptions = { decisions?: number; file?: FileFacts };

/** The answer to "is this Run blocked, and where": the parts, the Milestones, the whiteouts, the Stuck counter, the maps and the last decisions. */
export function showLines(record: LeanRecord, { decisions = DECISIONS, file }: ShowOptions = {}): string[] {
  const { header, events } = record;
  const parts = partEnds(record);
  const calls = modelOf(events);
  const withCounter = calls.filter((call) => call.stuck !== undefined);
  const lastCall = withCounter.at(-1);
  const milestones = milestoneFrames(events);
  const lastMilestone = milestones.at(-1);
  const stretches = stuckStretches(events);
  const open = stretches.at(-1)?.open ? stretches.at(-1) : undefined;
  const map = mapAt(events, Number.POSITIVE_INFINITY);
  const limit = header.bot.model?.whiteoutLimit;
  const runStart = header.runStart ?? 0;
  const lines: string[] = [];
  if (file) lines.push(`Run ${String(parseRunId(file.name) ?? "?").padStart(5, "0")}: ${file.name}, ${sizeText(file.size)}, written ${dateText(file.mtimeMs)}, ${file.checkpoint ? "with" : "no"} Checkpoint`);
  lines.push(`Bot ${header.bot.name} ${versionText(parts)}, ${playerText(parts)}${header.parent ? `, continues ${header.parent}${header.runStart === undefined ? "" : ` from ${at(header.runStart)}`}` : ""}`);
  lines.push("The file holds the parts that ended. The part that plays now, if one plays, is only in the Viewer.");
  lines.push("", "Parts:", ...parts.map((part, i) => `  ${i + 1}. v${part.version} ${part.model ?? ""}: ${part.endReason} at ${at(part.frame)}`));
  lines.push("", "Now:");
  lines.push(`  End: ${record.result.endReason} at ${at(record.frames)}, on ${map ?? "no map"}`);
  lines.push(`  Last Milestone: ${lastMilestone ? `${lastMilestone.milestone} at ${at(lastMilestone.frame)}` : "none"}`);
  if (lastCall) {
    const stuck = lastCall.stuck ?? 0;
    const verdict = stuck >= REFLECTION_EVERY ? "BLOCKED" : stuck > 0 ? "no progress for a short time" : "progressing";
    lines.push(`  Stuck counter at the last Model call: ${stuck} (${verdict}${open ? `, since ${at(open.from)}` : ""})`);
    lines.push(`  Situation of the last Model call: ${flat(lastCall.situation)}`);
  }
  lines.push("", "Milestones:", ...(milestones.length === 0 ? ["  none"] : milestones.map((m) => `  ${m.milestone.padEnd(18)} ${at(m.frame)}`)));
  const lost = whiteouts(events);
  const counted = lost.filter((w) => w.frame >= runStart).length;
  lines.push("", `Whiteouts: ${counted}${limit ? ` of the limit ${limit}` : ""}`);
  lines.push(...lost.map((w) => `  ${at(w.frame)} on ${w.map ?? "no map"}, ${w.foe === null ? "out of a battle" : `${w.trainer ? "trainer" : "wild"} ${w.foe}`}${w.frame < runStart ? " (in the parent)" : ""}`));
  const long = stretches.filter((s) => s.max >= REFLECTION_EVERY).slice(-STRETCHES);
  lines.push("", `Stuck stretches with a Stuck counter of ${REFLECTION_EVERY} or more: ${stretches.filter((s) => s.max >= REFLECTION_EVERY).length}, the last ${long.length}:`);
  lines.push(...long.map((s) => `  ${at(s.from)} to ${at(s.to)}, up to ${s.max}${s.open ? ", NOT ENDED" : ""}, on ${mapAt(events, s.from) ?? "no map"}; maps entered: ${entriesText(mapEntries(events, s.from, s.to).slice(0, TOP_MAPS))}`));
  const since = lastMilestone?.frame ?? 0;
  lines.push("", `Maps entered since ${lastMilestone ? `${lastMilestone.milestone} at ${at(since)}` : "frame 0"}: ${entriesText(mapEntries(events, since).slice(0, TOP_MAPS))}`);
  lines.push("", `The last ${Math.min(decisions, calls.length)} Model calls (of ${calls.length}):`);
  lines.push(...calls.slice(-decisions).flatMap((call) => decisionLines(call).map((line) => `  ${line}`)));
  return lines;
}

/** The runs folder of the main checkout, also from a worktree: the tests of a worktree write their own records in its runs folder. */
function defaultRunsDir(): string {
  const common = Bun.spawnSync(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: import.meta.dir }).stdout.toString().trim();
  const main = common ? join(dirname(common), "lab", "runs") : "";
  if (main && existsSync(main)) return main;
  if (existsSync(RUNS_DIR)) return RUNS_DIR;
  throw new Error(`no runs folder at ${RUNS_DIR}: give one with --dir`);
}

async function recordNames(runsDir: string): Promise<string[]> {
  return (await readdir(runsDir)).filter((name) => name.endsWith(".json")).sort();
}

/** The file of a Run id (`92`, `00092`) or a file name. */
export function recordName(names: readonly string[], wanted: string): string {
  if (names.includes(wanted)) return wanted;
  const found = /^\d+$/.test(wanted) ? names.find((name) => parseRunId(name) === Number(wanted)) : undefined;
  if (!found) throw new Error(`no Run record ${wanted}`);
  return found;
}

async function fileFacts(runsDir: string, name: string): Promise<FileFacts> {
  const { size, mtimeMs } = await stat(join(runsDir, name));
  return { name, size, mtimeMs, checkpoint: existsSync(join(runsDir, `${name}.checkpoint`)) };
}

async function readCache<T>(path: string, key: CacheKey): Promise<T | null> {
  const cached: unknown = await Bun.file(path).json().catch(() => null);
  if (typeof cached !== "object" || cached === null || !("key" in cached) || !("value" in cached) || !Bun.deepEquals(cached.key, key)) return null;
  return cached.value as T;
}

async function writeCache(path: string, key: CacheKey, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await Bun.write(`${path}.tmp`, JSON.stringify({ key, value }));
  await rename(`${path}.tmp`, path);
}

export type Dirs = { runsDir: string; cacheDir: string };

/** The record with no prompt, from the cache when the file has the same size and date. Else it reads the record, and writes the cache. */
export async function readLean({ runsDir, cacheDir }: Dirs, name: string, onRead?: () => void): Promise<{ record: LeanRecord; summary: RunSummary }> {
  const { size, mtimeMs } = await stat(join(runsDir, name));
  const key = { version: CACHE_VERSION, size, mtimeMs };
  const path = join(cacheDir, `${name}.events.json`);
  const cached = await readCache<LeanRecord>(path, key);
  if (cached) return { record: cached, summary: runSummary(cached) };
  onRead?.();
  const record = readRecord(await Bun.file(join(runsDir, name)).json());
  if (!record) throw new Error(`${name} is not a Run record`);
  const lean = leanRecord(record);
  const summary = runSummary(lean);
  await writeCache(path, key, lean);
  await writeCache(join(cacheDir, `${name}.summary.json`), key, summary);
  return { record: lean, summary };
}

async function readSummary(dirs: Dirs, name: string, onRead: () => void): Promise<RunSummary> {
  const { size, mtimeMs } = await stat(join(dirs.runsDir, name));
  const cached = await readCache<RunSummary>(join(dirs.cacheDir, `${name}.summary.json`), { version: CACHE_VERSION, size, mtimeMs });
  return cached ?? (await readLean(dirs, name, onRead)).summary;
}

const HELP = `bun run runs list [--dir <runs folder>]
bun run runs show <id> [--decisions <n>]
bun run runs events <id> [--type model,action,milestone,map,battle,faint,whiteout,…] [--from <Milestone | frame>] [--to <Milestone | frame>] [--last <n>]
bun run runs grep <id> <regex> [--field reason,note,say,…]`;

async function main(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { dir: { type: "string" }, decisions: { type: "string" }, type: { type: "string" }, from: { type: "string" }, to: { type: "string" }, last: { type: "string" }, field: { type: "string" } },
  });
  const [command, id, pattern] = positionals;
  const dirs = { runsDir: values.dir ?? defaultRunsDir(), cacheDir: CACHE_DIR };
  const names = await recordNames(dirs.runsDir);
  const reading = (name: string) => () => console.error(`Reading ${name} (once: the next commands read the cache)…`);
  const list = (value: string | undefined) => value?.split(",").map((item) => item.trim()).filter(Boolean);
  if (command === "list") {
    const rows: string[][] = [];
    for (const name of names) {
      const summary = await readSummary(dirs, name, reading(name)).catch((error: unknown) => {
        console.error(`${name}: ${errorText(error)}`);
        return null;
      });
      if (summary) rows.push(listColumns(summary, await fileFacts(dirs.runsDir, name)));
    }
    console.log(`Runs in ${dirs.runsDir}. Game time at 59.7275 frames each second. A Run that plays now shows only its parts that ended.`);
    console.log(table([["id", "player", "bot", "last Milestone", "game time", "whiteouts", "written", "size", "checkpoint", "end of each part"], ...rows]).join("\n"));
    return;
  }
  if (!id || !["show", "events", "grep"].includes(command ?? "")) throw new Error(`usage:\n${HELP}`);
  const name = recordName(names, id);
  const { record } = await readLean(dirs, name, reading(name));
  if (command === "show") console.log(showLines(record, { decisions: values.decisions ? Number(values.decisions) : DECISIONS, file: await fileFacts(dirs.runsDir, name) }).join("\n"));
  else if (command === "events") console.log(eventLines(record, { types: list(values.type), from: values.from, to: values.to, last: values.last ? Number(values.last) : undefined }).join("\n"));
  else {
    if (!pattern) throw new Error(`usage:\n${HELP}`);
    const lines = grepLines(record, new RegExp(pattern, "i"), list(values.field) ?? ["reason", "note", "say"]);
    console.log([...lines, `${lines.length} matches`].join("\n"));
  }
}

if (import.meta.main)
  await main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(errorText(error));
    process.exit(1);
  });
