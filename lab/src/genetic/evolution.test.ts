import { expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { RunRecord } from "../harness/record";
import { dotOf } from "../race/file";
import { readRace } from "../race/make";
import { evolve, type Player, readEvolution, type SeedRun, TRAINING_SEEDS } from "./evolution";
import { fitness } from "./fitness";
import type { Genome } from "./genome";

const fakePlayer: Player = async (genome, { seed }) => {
  const record: RunRecord = {
    format: 3,
    header: { rom: "", seed, startSave: null, knowledge: "player", bot: { name: "genetic", version: "1", genome } },
    buttons: [],
    events: [],
    track: [10, 4, 1, 6, 6, 1],
    state: [],
    result: { endReason: "no progress", frames: 1000, milestones: [], rawInputs: 0 },
  };
  return { record, fitness: { ...fitness(record), note: noteOf(genome) } };
};

function noteOf(genome: Genome): number {
  return Object.values(genome).reduce((sum, weights) => sum + Object.values(weights).reduce((a: number, b) => a + (b ?? 0), 0), 0);
}

const evolutionDir = () => mkdtemp(join(tmpdir(), "evolution-"));
const bot = { name: "genetic", version: "1" };

test("the 5 best Genomes pass unchanged to the next Generation with their ids, and the children get new ids and the ids of their parents", async () => {
  const [first, second] = (await evolve(await evolutionDir(), { play: fakePlayer, bot, seed: 7, until: 2 })).generations;
  expect(first.genomes.map((g) => g.id).sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
  const ranked = [...first.genomes].sort((a, b) => b.fitness - a.fitness);
  const byId = (genomes: typeof ranked) => genomes.map(({ id, genome }) => ({ id, genome })).sort((a, b) => a.id - b.id);
  expect(byId(second.genomes.filter((g) => g.id <= 50))).toEqual(byId(ranked.slice(0, 5)));
  const children = second.genomes.filter((g) => g.id > 50);
  expect(second.genomes).toHaveLength(50);
  expect(children.map((g) => g.id).sort((a, b) => a - b)).toEqual(Array.from({ length: 45 }, (_, i) => i + 51));
  const parents = new Set(ranked.slice(0, 25).map((g) => g.id));
  for (const child of children) {
    expect(child.parents).toHaveLength(2);
    expect(child.parents.every((id) => parents.has(id))).toBe(true);
  }
});

test("an Evolution that stops in a Generation and continues from its file gives the same next Generation as an Evolution that did not stop", async () => {
  const whole = await evolve(await evolutionDir(), { play: fakePlayer, bot, seed: 7, until: 3 });
  const dir = await evolutionDir();
  let plays = 0;
  const stops: Player = (genome, run) => (++plays === 2 * 150 + 75 ? Promise.reject(new Error("the Mac sleeps")) : fakePlayer(genome, run));
  await expect(evolve(dir, { play: stops, bot, seed: 7, until: 3 })).rejects.toThrow("the Mac sleeps");
  const continued = await evolve(dir, { play: fakePlayer, bot, until: 3 });
  expect(continued.generations.map((g) => g.genomes)).toEqual(whole.generations.map((g) => g.genomes));
});

test("each Generation writes its Race from the Run records in memory, with the number of each Genome and the dot genetic, and the Race of the bests grows by the best Genome of each Generation", async () => {
  const dir = await evolutionDir();
  const { generations } = await evolve(dir, { play: fakePlayer, bot, seed: 7, until: 2 });
  for (const { number, genomes } of generations) {
    const race = await readRace(`generation-000${number}`, dir);
    expect(race?.runs.map((run) => run.number)).toEqual(genomes.map((g) => g.id).sort((a, b) => a - b));
    expect(new Set(race?.runs.map(dotOf))).toEqual(new Set(["genetic"]));
  }
  const bests = await readRace("bests", dir);
  expect(bests?.runs.map((run) => run.number)).toEqual(generations.map((g) => g.genomes[0].id));
  expect(bests?.runs.map(dotOf)).toEqual(["genetic", "genetic"]);
});

test("an Evolution ends after the Generation that plays when it is asked to stop, and a later Evolution continues from there", async () => {
  const dir = await evolutionDir();
  let stopAsked = false;
  const stopped = await evolve(dir, { play: fakePlayer, bot, seed: 7, stop: () => stopAsked, onGeneration: () => void (stopAsked = true) });
  expect(stopped.generations).toHaveLength(1);
  expect((await evolve(dir, { play: fakePlayer, bot, until: 2 })).generations).toHaveLength(2);
});

test("an Evolution does not continue with another version of the Genetic bot", async () => {
  const dir = await evolutionDir();
  await evolve(dir, { play: fakePlayer, bot, seed: 7, until: 1 });
  await expect(evolve(dir, { play: fakePlayer, bot: { name: "genetic", version: "2" }, until: 2 })).rejects.toThrow("it plays the Genetic bot version 1, and the Genetic bot is now version 2: start a new Evolution");
});

test("an Evolution from another has as Generation 1 the weights of the last Generation of the other, in its order, with new ids and no parents", async () => {
  const other = await evolutionDir();
  const last = (await evolve(other, { play: fakePlayer, bot, seed: 7, until: 2 })).generations[1];
  const started = await evolve(await evolutionDir(), { play: fakePlayer, bot, seed: 8, from: other, until: 1 });
  expect(started.from).toEqual({ evolution: basename(other), generation: 2 });
  const born = started.generations[0].genomes.map(({ id, parents, genome }) => ({ id, parents, genome })).sort((a, b) => a.id - b.id);
  expect(born).toEqual(last.genomes.map(({ genome }, i) => ({ id: i + 1, parents: [], genome })));
});

test("each Genome plays one Run on each training seed, its Fitness is the mean of the Runs, and the Run record of a new best is its Run on the first training seed", async () => {
  const bySeed: Player = async (genome, run) => {
    const played = await fakePlayer(genome, run);
    const frames = run.seed === TRAINING_SEEDS[0] ? 1000 : 20_000;
    return { record: { ...played.record, result: { ...played.record.result, frames } }, fitness: { ...played.fitness, note: played.fitness.note + (run.seed === 0x2468 ? 30 : 0) } };
  };
  const dir = await evolutionDir();
  const [first, second] = (await evolve(dir, { play: bySeed, bot, seed: 7, until: 2 })).generations;
  const [best] = first.genomes;
  expect(best.runs.map((run) => run.seed)).toEqual(TRAINING_SEEDS);
  expect(best.fitness).toBeCloseTo(noteOf(best.genome) + 10);
  expect(second.frameBudget).toBe(2 * 20_000);
  const record: RunRecord = await Bun.file(join(dir, first.record ?? "")).json();
  expect(record.header.seed).toBe(TRAINING_SEEDS[0]);
  expect(record.result.frames).toBe(1000);
});

test("a file of format 3 reads with one Run for each Genome, on its one training seed, and does not continue", async () => {
  const dir = await evolutionDir();
  const genome: Genome = { walk: {}, choice: {}, battle: {} };
  const { terms } = (await fakePlayer(genome, { seed: 0x4c41, frameBudget: 30_000, noProgressLimit: 200 })).fitness;
  const outcome: Omit<SeedRun, "seed"> = { fitness: 2000, terms, frames: 500, milestones: ["has-pokemon"], endReason: "no progress" };
  const member = { id: 1, parents: [], genome, ...outcome };
  await Bun.write(join(dir, "evolution.json"), JSON.stringify({ format: 3, seed: 7, seeds: { training: 0x4c41, tests: [1] }, bot, fitnessVersion: "4", generations: [{ number: 1, frameBudget: 30_000, genomes: [member] }] }));
  const [generation] = (await readEvolution(dir))?.generations ?? [];
  expect(generation.genomes[0]).toEqual({ id: 1, parents: [], genome, fitness: 2000, terms, runs: [{ seed: 0x4c41, ...outcome }] });
  await expect(evolve(dir, { play: fakePlayer, bot, until: 2 })).rejects.toThrow("its file has the format 3, not 4");
});
