import { relative } from "node:path";
import { parseArgs } from "node:util";
import { geneticBot } from "../../bots/genetic";
import { DEFAULT_PARALLEL, MAX_PARALLEL } from "../protocol";
import { evolutionDir, evolve, type Generation, readEvolution, runsOfGeneration, type SeedRun } from "./evolution";
import { type EvolveNews, STOP_EVOLUTION } from "./evolve-process";
import { EvolvePool } from "./evolve-pool";

const USAGE = `Usage: bun run evolve <name> [--parallel <1 to ${MAX_PARALLEL}>] [--from <Evolution>]`;

const { values, positionals } = parseArgs({ args: process.argv.slice(2), allowPositionals: true, options: { parallel: { type: "string" }, from: { type: "string" } } });
const parallel = values.parallel === undefined ? DEFAULT_PARALLEL : Number(values.parallel);
if (positionals.length !== 1 || !Number.isInteger(parallel) || parallel < 1 || parallel > MAX_PARALLEL) {
  console.error(USAGE);
  process.exit(1);
}
const [name] = positionals;
const from = values.from;

const tell = (news: EvolveNews) => process.send?.(news);
let stopAsked = false;
process.on("message", (message) => {
  if (message === STOP_EVOLUTION) stopAsked = true;
});

const dir = evolutionDir(name);
const before = await readEvolution(dir);
const { name: botName, version } = geneticBot();
const pool = new EvolvePool(parallel, () => tell({ kind: "run" }));
const seed = before ? undefined : crypto.getRandomValues(new Uint32Array(1))[0];
const origin = from === undefined ? "random weights" : `the last Generation of ${from}`;
console.log(before ? `The Evolution ${name} continues after Generation ${before.generations.length}, in ${relative(process.cwd(), dir)}` : `A new Evolution ${name} from ${origin}, seed ${seed}, in ${relative(process.cwd(), dir)}`);
console.log(`${parallel} Runs at the same time`);
tell({ kind: "start", generation: (before?.generations.length ?? 0) + 1, runs: runsOfGeneration(before) });
let start = performance.now();
const runText = ({ seed, fitness, frames, endReason, milestones }: SeedRun) => `seed 0x${seed.toString(16)}: Fitness ${fitness.toFixed(2)}, ${frames} frames, ${endReason}, ${milestones.join(", ") || "no Milestone"}`;
const onGeneration = ({ number, frameBudget, genomes, record, tests }: Generation) => {
  const seconds = (performance.now() - start) / 1000;
  start = performance.now();
  const [best] = genomes;
  const mean = genomes.reduce((sum, g) => sum + g.fitness, 0) / genomes.length;
  const newBest = record === undefined ? "" : `, new best: Run record ${relative(process.cwd(), `${dir}/${record}`)}`;
  console.log(`Generation ${number}: best Fitness ${best.fitness.toFixed(2)} (Genome ${best.id}), mean ${mean.toFixed(2)}, frame limit ${frameBudget}, ${seconds.toFixed(1)} s${newBest}`);
  for (const run of best.runs) console.log(`  Genome ${best.id} on the training ${runText(run)}`);
  for (const test of tests ?? []) console.log(`  Test of Genome ${best.id} on the ${runText(test)}`);
  tell({ kind: "generation", number, seconds });
};
try {
  const evolution = await evolve(dir, { play: pool.play, bot: { name: botName, version }, seed, from: from === undefined ? undefined : evolutionDir(from), stop: () => stopAsked, onGeneration });
  console.log(`The Evolution ${name} stops after Generation ${evolution.generations.length}, as asked.`);
} catch (error) {
  console.error(`The Evolution ${name} stops: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  pool.close();
  // An open IPC channel keeps the process alive.
  process.disconnect?.();
}
