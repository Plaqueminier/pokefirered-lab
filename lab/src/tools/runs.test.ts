import { describe, expect, test } from "bun:test";
import { mkdtemp, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunResult } from "../harness/harness";
import type { ModelAnswer, ModelEvent, RunEvent, RunRecord } from "../harness/record";
import { eventLines, gameClock, grepLines, leanRecord, readLean, recordName, runSummary, showLines, stuckStretches, whiteouts } from "./runs";

const model = { id: "claude-haiku-5-5", reasoning: "low", thinking: "medium", temperature: null, starter: "free", whiteoutLimit: 3, timeLimit: null, provider: "claude-code", tokenLimit: 1000, coach: { id: "claude-opus-5-5" } } as const;
const bot = { name: "model", version: "52", model };

const ANSWER: ModelAnswer = {
  model: "claude-haiku-5-5",
  situation: "a walk on Route3 (6, 1)",
  prompt: { system: "rules", user: "a long prompt" },
  answer: '{"reason":"I go north."}',
  reasoning: "thoughts",
  decision: { reason: "I go north.", action: "goTo 6 0", mission: "Beat Brock.", objective: "Find the gym.", note: "Route 3 has trainers.", say: "Onward!" },
  error: null,
  usage: { promptTokens: 100, completionTokens: 20, reasoningTokens: 0, cost: 0 },
  stuck: 0,
};

const call = (frame: number, stuck: number, situation = ANSWER.situation): ModelEvent => ({ type: "model", frame, latencyMs: 10, ...ANSWER, situation, stuck });

const EVENTS: RunEvent[] = [
  { type: "map", frame: 10, map: "PewterCity" },
  { type: "milestone", frame: 20, milestone: "badge-1" },
  call(30, 0),
  { type: "action", frame: 30, action: { name: "goTo", x: 6, y: 0 }, result: { status: "done", frames: 5 } },
  { type: "map", frame: 40, map: "Route3" },
  { type: "battle", frame: 50, state: "start", trainer: true, foe: "BUG CATCHER" },
  { type: "faint", frame: 55, species: "BULBASAUR", side: "player" },
  { type: "battle", frame: 60, state: "end" },
  { type: "whiteout", frame: 60 },
  { type: "map", frame: 70, map: "PewterCity" },
  call(80, 1),
  { type: "map", frame: 90, map: "Route3" },
  call(100, 2),
  { type: "model", frame: 110, latencyMs: 10, ...ANSWER, answer: "no JSON", decision: null, error: "no action", stuck: 0 },
  call(120, 1),
  { type: "map", frame: 130, map: "PewterCity" },
  call(140, 25, "a walk on PewterCity (3, 4)"),
];

const result: RunResult = { endReason: "token limit", frames: 140, milestones: ["has-pokemon", "badge-1"], rawInputs: 0 };
const first: RunResult = { endReason: "plan limit", frames: 70, milestones: ["has-pokemon", "badge-1"], rawInputs: 0 };
const RECORD: RunRecord = {
  format: 3,
  header: { rom: "rom", seed: 1, startSave: null, names: null, knowledge: "player", bot, parts: [{ frame: 75, events: 10, bot: { ...bot, version: "51" }, result: first }] },
  buttons: [[0, 100], [1, 50]],
  events: EVENTS,
  result,
};

describe("the lean record", () => {
  test("it drops the prompts, the reasoning and the answer of a decision, and keeps the answer of an error", () => {
    const lean = leanRecord(RECORD);
    expect(lean.frames).toBe(150);
    const calls = lean.events.filter((event) => event.type === "model");
    expect(calls.every((event) => !("prompt" in event) && !("reasoning" in event))).toBe(true);
    expect(calls.map((event) => event.answer)).toEqual([undefined, undefined, undefined, "no JSON", undefined, undefined]);
  });

  test("its summary has each part, the Milestones and the whiteouts after the start of the Run", () => {
    const summary = runSummary(leanRecord(RECORD));
    expect(summary.parts).toEqual([
      { version: "51", model: "claude-haiku-5-5", coach: "claude-opus-5-5", endReason: "plan limit", frame: 75 },
      { version: "52", model: "claude-haiku-5-5", coach: "claude-opus-5-5", endReason: "token limit", frame: 150 },
    ]);
    expect(summary.milestones.at(-1)).toBe("badge-1");
    expect(summary.whiteouts).toBe(1);
    expect(runSummary(leanRecord({ ...RECORD, header: { ...RECORD.header, parent: "00001-model-52-a.json", runStart: 65 } })).whiteouts).toBe(0);
  });
});

describe("the facts of show", () => {
  const lean = leanRecord(RECORD);

  test("a whiteout gets the foe of the battle that ends at its frame, and its map", () => {
    expect(whiteouts(lean.events)).toEqual([{ frame: 60, map: "Route3", foe: "BUG CATCHER", trainer: true }]);
  });

  test("a stuck stretch starts above 0 and ends at the next call with 0; the last one can stay open", () => {
    expect(stuckStretches(lean.events)).toEqual([
      { from: 80, to: 100, max: 2, open: false },
      { from: 120, to: 140, max: 25, open: true },
    ]);
  });

  test("show tells that the Run is blocked, and where", () => {
    const text = showLines(lean, { decisions: 2 }).join("\n");
    expect(text).toContain("Stuck counter at the last Model call: 25 (BLOCKED, since frame 120");
    expect(text).toContain("Situation of the last Model call: a walk on PewterCity (3, 4)");
    expect(text).toContain("End: token limit at frame 150 (0:00:02), on PewterCity");
    expect(text).toContain("frame 60 (0:00:01) on Route3, trainer BUG CATCHER");
    expect(text).toContain("Maps entered since badge-1 at frame 20 (0:00:00): Route3 ×2, PewterCity ×2");
    expect(text).toContain("The last 2 Model calls (of 6):");
    expect(text).toContain("    note: Route 3 has trainers.");
  });
});

describe("the events and grep", () => {
  const lean = leanRecord(RECORD);

  test("events keeps the types and the frames between a Milestone and a frame", () => {
    expect(eventLines(lean, { types: ["map", "whiteout", "faint"], from: "badge-1", to: "70" })).toEqual([
      `      40   0:00:00  map Route3`,
      `      55   0:00:00  faint player BULBASAUR`,
      `      60   0:00:01  whiteout`,
      `      70   0:00:01  map PewterCity`,
    ]);
    expect(eventLines(lean, { types: ["battle", "action"], last: 2 })).toEqual([`      50   0:00:00  battle start, trainer BUG CATCHER`, `      60   0:00:01  battle end`]);
    expect(eventLines(lean, { types: ["model"], last: 1 })[0]).toContain("model [stuck 25] a walk on PewterCity (3, 4) | reason: I go north. | action: goTo 6 0");
  });

  test("events refuses an unknown type and a Milestone that the Run did not reach", () => {
    expect(() => eventLines(lean, { types: ["walk"] })).toThrow("no event type walk");
    expect(() => eventLines(lean, { from: "badge-2" })).toThrow("the Run has no Milestone badge-2");
    expect(() => eventLines(lean, { from: "brock" })).toThrow('"brock" is not a frame or a Milestone');
  });

  test("grep finds the text in the fields of the decisions", () => {
    expect(grepLines(lean, /onward/i, ["say"])).toHaveLength(5);
    expect(grepLines(lean, /no action/, ["error"])).toEqual(["frame 110 (0:00:01) [stuck 0] a walk on Route3 (6, 1)\n    error: no action (answer: no JSON)"]);
    expect(() => grepLines(lean, /x/, ["prompt"])).toThrow("no field prompt");
  });

  test("the game time counts 59.7275 frames each second", () => {
    expect(gameClock(Math.ceil(3661 * 59.7275))).toBe("1:01:01");
  });
});

describe("the cache", () => {
  test("a Run id finds its file", () => {
    const names = ["00007-model-52-a.json", "00092-model-52-b.json"];
    expect(recordName(names, "92")).toBe("00092-model-52-b.json");
    expect(recordName(names, "00007")).toBe("00007-model-52-a.json");
    expect(() => recordName(names, "8")).toThrow("no Run record 8");
  });

  test("the command reads a record once, then the cache, until the file changes", async () => {
    const dirs = { runsDir: await mkdtemp(join(tmpdir(), "runs-")), cacheDir: await mkdtemp(join(tmpdir(), "runs-cache-")) };
    const name = "00001-model-52-a.json";
    await Bun.write(join(dirs.runsDir, name), JSON.stringify(RECORD));
    let reads = 0;
    const read = () => readLean(dirs, name, () => reads++);
    expect((await read()).summary.whiteouts).toBe(1);
    expect((await read()).record.events).toHaveLength(EVENTS.length);
    expect(reads).toBe(1);
    await Bun.write(join(dirs.runsDir, name), JSON.stringify({ ...RECORD, events: EVENTS.slice(0, 3) }));
    await utimes(join(dirs.runsDir, name), new Date(), new Date(Date.now() + 1000));
    expect((await read()).record.events).toHaveLength(3);
    expect(reads).toBe(2);
  });
});
