import { Dna, Flag, Gauge, Layers, Milestone, Play, RotateCcw, Square, Timer, Trophy, Users } from "lucide-preact";
import { type ComponentChildren, render } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Evolution, EvolutionFacts, Generation } from "../src/genetic/evolution";
import type { Fitness } from "../src/genetic/fitness";
import type { EvolutionRun } from "../src/genetic/evolve-process";
import { GROUP_NAMES, GROUPS, type Genome, weightOf } from "../src/genetic/genome";
import { BESTS_RACE, type ClientMessage, DEFAULT_PARALLEL, evolutionPath, generationRace, MAX_PARALLEL, PLAIN_NAME } from "../src/protocol";
import { Bar, Button, Card, Code, Field, Input, LABEL, Legend, Pill, Slider, StatTile, TermList, type Tone, Tooltip } from "./components";
import { GenerationChart, SignedBar, StackedBar } from "./components-chart";
import { Select } from "./components-layers";
import { fetched, Store, useStore } from "./cursor";
import { GhostState } from "./race-cards";

type Member = Generation["genomes"][number];

const farthest = (member: Member) => member.runs.reduce((a, b) => (b.milestones.length > a.milestones.length ? b : a));
const seedText = (seed: number) => `0x${seed.toString(16)}`;

// The terms of the bars, in the order of the series colors. `frames` is negative and small: the rows give its value as a number.
const BAR_TERMS = ["milestones", "maps", "exits", "texts", "triggers", "levels", "parcel", "towardOak"] as const;
type Terms = Partial<Fitness["terms"]>;

/** The points of each term of the bars, with `undefined` for a term that the Fitness version of the file does not have (`triggers` before version 2, `parcel` and `towardOak` before version 4). */
const pointsOf = (terms: Terms) => BAR_TERMS.map((term) => terms[term]?.points);
const seriesOf = (i: number) => `series-${i + 1}`;
const segmentsOf = (points: readonly (number | undefined)[]) => points.flatMap((value, i) => (value === undefined ? [] : [{ label: BAR_TERMS[i], value, color: seriesOf(i) }]));
const ROW = "grid grid-cols-[3ch_8ch_1fr_7ch_7ch] items-center gap-3 @3xl:grid-cols-[3ch_8ch_1fr_7ch_7ch_14ch_22ch]";

const fitnessText = (value: number) => value.toFixed(2);
const count = (value: number) => value.toLocaleString("en-US");
const raceOf = (evolution: string, generation: number | typeof BESTS_RACE) => evolutionPath(evolution, generation === BESTS_RACE ? BESTS_RACE : generationRace(generation));

function command(name: string, parallel: number, from: string): string {
  return `bun run evolve ${name || "<name>"}${parallel === DEFAULT_PARALLEL ? "" : ` --parallel ${parallel}`}${from ? ` --from ${from}` : ""}`;
}

async function json<T>(url: string): Promise<T> {
  return (await fetched(url)).json();
}

function stateOf(facts: EvolutionFacts | undefined, run: EvolutionRun | null): { tone: Tone; text: string } {
  if (run && run.name === facts?.name) return run.stopping ? { tone: "warn", text: `stops after Generation ${run.generation ?? "…"}` } : { tone: "info", text: `running · Generation ${run.generation ?? "…"}` };
  if (!facts) return { tone: "info", text: "no Generation yet" };
  if (facts.problem) return { tone: "bad", text: `does not continue: ${facts.problem}` };
  return { tone: "warn", text: `stopped after Generation ${facts.generations}` };
}

function bornIn({ generations }: Evolution, id: number): number {
  return generations.find((g) => g.genomes.some((m) => m.id === id))?.number ?? 0;
}

function Weights({ genome, version }: { genome: Partial<Genome>; version: string }) {
  return (
    <div class="grid grid-cols-1 gap-5 @3xl:grid-cols-3">
      {GROUP_NAMES.map((group) => (
        <div key={group} class="flex min-w-0 flex-col gap-1.5">
          <span class={LABEL}>{group}</span>
          {genome[group] === undefined ? (
            <span class="text-xs text-muted">Not in the Genetic bot version {version}: each weight of this group is 0.</span>
          ) : (
            GROUPS[group].map((criterion) => {
              const weight = weightOf(genome, group, criterion);
              return (
                <div key={criterion} class="grid grid-cols-[18ch_1fr_5ch] items-center gap-2 text-xs">
                  <span class="truncate font-mono text-muted">{criterion}</span>
                  <SignedBar value={weight} />
                  <span class="text-right tabular-nums">{weight.toFixed(2)}</span>
                </div>
              );
            })
          )}
        </div>
      ))}
    </div>
  );
}

type Actions = { send: (message: ClientMessage) => void; openRace: (name: string) => void; replay: (name: string) => void };

function StartCard({ list, initial, send, onStart }: { list: readonly EvolutionFacts[]; initial: string; send: Actions["send"]; onStart: (name: string) => void }) {
  const [name, setName] = useState(initial);
  const [parallel, setParallel] = useState(DEFAULT_PARALLEL);
  // "": random weights.
  const [from, setFrom] = useState("");
  useEffect(() => setName(initial), [initial]);
  const known = list.find((facts) => facts.name === name);
  const error = name !== "" && !PLAIN_NAME.test(name) ? 'Only letters, digits, "-" and "_".' : known?.problem ? `It does not continue: ${known.problem}.` : undefined;
  const hint = known ? `It has ${known.generations} Generations: Continue plays Generation ${known.generations + 1}.` : "A new folder runs/evolutions/<name>/.";
  const others = list.filter((facts) => facts.name !== name).map((facts) => ({ value: facts.name, label: `${facts.name}, Generation ${facts.generations}`, group: "The last Generation of" }));
  const startFrom = known ? "" : from;
  return (
    <Card>
      <div class="flex flex-col gap-4">
        <span class={LABEL}>Start or continue</span>
        <Field label="Name of the Evolution" hint={hint} error={error}>
          <Input value={name} invalid={error !== undefined} placeholder="night-1" onInput={(event) => setName(event.currentTarget.value.trim())} />
        </Field>
        <Field label="Start from" hint={known ? "Continue plays from the file of the Evolution." : startFrom ? `Generation 1: the Genomes of the last Generation of ${startFrom}, in their order.` : "Generation 1: Genomes with random weights from −1 to 1."}>
          <Select options={[{ value: "", label: "random weights" }, ...others]} value={startFrom} title="The Genomes of Generation 1" disabled={known !== undefined} onChange={setFrom} />
        </Field>
        <div class="flex flex-col gap-1.5">
          <span class="flex items-baseline justify-between text-xs font-semibold text-muted">
            Runs at the same time <span class="text-fg tabular-nums">{parallel}</span>
          </span>
          <Slider value={parallel} max={MAX_PARALLEL} label="Runs at the same time" live onSeek={(value) => setParallel(Math.max(1, value))} />
          <span class="text-xs text-faint">
            {DEFAULT_PARALLEL} by default, {MAX_PARALLEL} at most. They play out of the places of the Viewer.
          </span>
        </div>
        <Button
          variant="primary"
          disabled={name === "" || error !== undefined}
          onClick={() => {
            send({ type: "start-evolution", name, parallel, ...(startFrom ? { from: startFrom } : {}) });
            onStart(name);
          }}
        >
          {known ? <RotateCcw size={14} /> : <Play size={14} />} {known ? "Continue" : "Start"}
        </Button>
        <span class="text-xs text-muted">
          The same as <Code>{command(name, parallel, startFrom)}</Code>
        </span>
      </div>
    </Card>
  );
}

function RunningCard({ run, send }: { run: EvolutionRun; send: Actions["send"] }) {
  const reading = run.generation === null;
  return (
    <Card>
      <div class="flex flex-col gap-3.5">
        <div class="flex items-center gap-2">
          <Pill tone="info">running</Pill>
          <span class="min-w-0 truncate text-sm font-semibold">{reading ? `${run.name}: reads its file` : `${run.name}, Generation ${run.generation}`}</span>
        </div>
        <div class="flex flex-col gap-1.5">
          <span class="flex justify-between text-xs text-muted tabular-nums">
            Runs of the Generation
            <span class="text-fg">
              {Math.min(run.played, run.runs)} / {run.runs}
            </span>
          </span>
          <Bar value={run.played} max={run.runs} tone="info" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <StatTile size="sm" label="Runs at the same time" value={run.parallel} icon={Users} />
          <StatTile size="sm" label="Last Generation" value={run.lastSeconds === null ? "–" : `${run.lastSeconds.toFixed(0)} s`} icon={Timer} />
        </div>
        <Button variant="danger" disabled={run.stopping} onClick={() => send({ type: "stop-evolution" })}>
          <Square size={13} /> {run.stopping ? `Stops after Generation ${run.generation ?? "…"}` : "Stop after this Generation"}
        </Button>
        <span class="text-xs text-faint">A stop at once would lose the Runs of the Generation that plays: the stop waits for its end.</span>
      </div>
    </Card>
  );
}

function BestCard({ evolution, best, record, actions, name }: { evolution: Evolution; best: Member; record: string | undefined; actions: Actions; name: string }) {
  const { version } = evolution.bot;
  const first = evolution.from ? `weights of ${evolution.from.evolution}, Generation ${evolution.from.generation}` : "random weights";
  const parents = best.parents.length > 0 ? `parents ${best.parents.join(" × ")}` : first;
  return (
    <Card>
      <div class="@container flex flex-col gap-4">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span class={LABEL}>Best Genome {best.id}</span>
          <span class="text-xs text-muted tabular-nums">
            born in Generation {bornIn(evolution, best.id)} · {parents} · {best.runs.map((run) => `seed ${seedText(run.seed)}: ${count(run.frames)} frames, ${run.endReason}`).join(" · ")}
          </span>
          <span class="ml-auto">
            <Button size="sm" disabled={!record} onClick={() => record && actions.replay(evolutionPath(name, record))}>
              <Play size={12} /> Replay its Run
            </Button>
          </span>
        </div>
        <div class="grid grid-cols-1 gap-6 @4xl:grid-cols-[1fr_240px]">
          <Weights genome={best.genome} version={version} />
          <div class="flex flex-col gap-2">
            <span class={LABEL}>Fitness {fitnessText(best.fitness)}</span>
            <TermList rows={Object.entries(best.terms).map(([term, { count: n, points }]) => [points.toFixed(2), `${term}: ${count(n)}`] as const)} />
          </div>
        </div>
      </div>
    </Card>
  );
}

function MeanTerms({ genomes, max, version }: { genomes: readonly Member[]; max: number; version: string }) {
  const mean = (value: (m: Member) => number) => genomes.reduce((sum, m) => sum + value(m), 0) / genomes.length;
  const note = mean((m) => m.fitness);
  const means = BAR_TERMS.map((term) => (genomes[0].terms[term] === undefined ? undefined : mean((m) => m.terms[term]?.points ?? 0)));
  const share = (points: number) => (note > 0 ? ` · ${((points / note) * 100).toFixed(0)} %` : "");
  return (
    <div class="grid grid-cols-1 gap-4 @3xl:grid-cols-[1fr_minmax(0,420px)]">
      <div class="flex min-w-0 flex-col gap-2">
        <span class={LABEL}>Mean Fitness {fitnessText(note)}</span>
        <StackedBar segments={segmentsOf(means)} max={max} format={fitnessText} />
        <span class="text-xs text-faint">
          The bar of the mean has the scale of the rows: the full width is the largest sum of points, the sum of the best Genome. The term frames gives {fitnessText(mean((m) => m.terms.frames.points))} on average, out of the bars.
        </span>
      </div>
      <Legend
        title="Mean points of each term"
        columns={2}
        items={means.map((points, i) => ({ label: points === undefined ? `${BAR_TERMS[i]}: not in Fitness v${version}` : `${BAR_TERMS[i]} ${fitnessText(points)}${share(points)}`, style: `background: var(--color-${seriesOf(i)})` }))}
      />
    </div>
  );
}

function GenomeRow({ rank, member, max }: { rank: number; member: Member; max: number }) {
  const run = farthest(member);
  const milestones = run.milestones.join(", ");
  const perSeed = member.runs.map((r) => `${seedText(r.seed)}: ${r.milestones.join(", ") || "no Milestone"}`).join(" · ");
  return (
    <div class={`${ROW} py-1 text-xs tabular-nums`}>
      <span class="text-right text-faint">{rank}</span>
      <span class="truncate font-mono">{member.id}</span>
      <StackedBar segments={segmentsOf(pointsOf(member.terms))} max={max} format={fitnessText} />
      <span class="text-right font-semibold">{fitnessText(member.fitness)}</span>
      <span class="text-right text-muted">{fitnessText(member.terms.frames.points)}</span>
      <span class="hidden @3xl:flex">
        <GhostState ghost={{ result: run.endReason, battle: null }} />
      </span>
      <span class="hidden min-w-0 text-muted @3xl:flex">
        {milestones ? (
          <Tooltip text={perSeed}>
            <span class="truncate">{milestones}</span>
          </Tooltip>
        ) : (
          "–"
        )}
      </span>
    </div>
  );
}

function GenerationCard({ generation, version, race, openRace }: { generation: Generation; version: string; race: boolean; openRace: () => void }) {
  const genomes = generation.genomes.toSorted((a, b) => b.fitness - a.fitness);
  const max = Math.max(...genomes.map((m) => pointsOf(m.terms).reduce<number>((sum, points) => sum + Math.max(0, points ?? 0), 0)));
  return (
    <Card>
      <div class="@container flex flex-col gap-4">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span class={LABEL}>Generation {generation.number}</span>
          <span class="text-xs text-muted tabular-nums">
            {genomes.length} Genomes, by Fitness · frame limit {count(generation.frameBudget)}
          </span>
          <span class="ml-auto">
            <Tooltip text={race ? "The Genomes of this Generation, in the Race tab" : "This Generation has no Race"}>
              <Button size="sm" disabled={!race} onClick={openRace}>
                <Flag size={12} /> Race of Generation {generation.number}
              </Button>
            </Tooltip>
          </span>
        </div>
        <MeanTerms genomes={genomes} max={max} version={version} />
        <div class="flex min-w-0 flex-col">
          <div class={`${ROW} border-b border-line pb-1.5 text-xs text-faint`}>
            <span class="text-right">#</span>
            <span>Genome</span>
            <span>Points of each term</span>
            <span class="text-right">Fitness</span>
            <span class="text-right">frames</span>
            <span class="hidden @3xl:block">End</span>
            <span class="hidden @3xl:block">Milestones</span>
          </div>
          <div class="max-h-[520px] overflow-y-auto">
            {genomes.map((member, i) => (
              <GenomeRow key={member.id} rank={i + 1} member={member} max={max} />
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}

const COLUMNS = "grid grid-cols-1 gap-4 @5xl:grid-cols-[1fr_340px]";

function Dashboard({ name, evolution, races, actions, side }: { name: string; evolution: Evolution; races: ReadonlySet<string>; actions: Actions; side: ComponentChildren }) {
  const { generations, settings } = evolution;
  const [pick, setPick] = useState<string | null>(null);
  const last = generations[generations.length - 1];
  const bestGeneration = generations.findLast((g) => g.record) ?? last;
  const best = bestGeneration.genomes[0];
  const meanOf = (g: Generation) => g.genomes.reduce((sum, m) => sum + m.fitness, 0) / g.genomes.length;
  const lastRuns = last.genomes.flatMap((m) => m.runs);
  const stuck = lastRuns.filter((run) => run.endReason === "no progress").length;
  const bestRun = farthest(best);
  const openRace = (generation: number) => actions.openRace(raceOf(name, generation));
  const pickedGeneration = generations.find((g) => String(g.number) === pick) ?? last;
  return (
    <>
      <div class="grid grid-cols-2 gap-3 @3xl:grid-cols-3 @5xl:grid-cols-5">
        <StatTile size="lg" label="Generations" value={generations.length} detail={`bot v${evolution.bot.version} · Fitness v${evolution.fitnessVersion}${evolution.from ? ` · from ${evolution.from.evolution}, Generation ${evolution.from.generation}` : ""}`} icon={Layers} />
        <StatTile size="lg" label="Best Fitness" value={fitnessText(best.fitness)} detail={`Genome ${best.id}, Generation ${bestGeneration.number}`} icon={Trophy} tone="accent" />
        <StatTile size="lg" label="Mean, last Generation" value={meanOf(last).toFixed(1)} detail={`from ${meanOf(generations[0]).toFixed(1)} in Generation 1`} icon={Gauge} />
        <StatTile size="lg" label="Milestones of the best" value={bestRun.milestones.length} detail={`${bestRun.milestones.join(", ") || "no Milestone"} · seed ${seedText(bestRun.seed)}`} icon={Milestone} />
        <StatTile size="lg" label="Frame limit" value={count(last.frameBudget)} detail={`${stuck} of ${lastRuns.length} Runs end at Stuck ${settings.noProgressLimit}`} icon={Timer} />
      </div>
      <div class={COLUMNS}>
        <Card>
          <div class="flex flex-col gap-4">
            <GenerationChart
              label="Fitness by Generation"
              points={generations.map((g) => ({ generation: g.number, best: g.genomes[0].fitness, mean: meanOf(g), newBest: g.record !== undefined }))}
              pickText="its Genomes"
              onPick={(generation) => setPick(String(generation))}
            />
            <div class="flex flex-wrap items-center gap-2">
              <div class="w-44">
                <Select options={generations.map((g) => ({ value: String(g.number), label: `Generation ${g.number}` }))} value={String(pickedGeneration.number)} title="The Generation of the card under the chart" onChange={setPick} />
              </div>
              <span class="text-xs text-faint">Or click the chart at a Generation: the card under the chart shows its Genomes.</span>
            </div>
          </div>
        </Card>
        {side}
      </div>
      <GenerationCard generation={pickedGeneration} version={evolution.fitnessVersion} race={races.has(raceOf(name, pickedGeneration.number))} openRace={() => openRace(pickedGeneration.number)} />
      <BestCard evolution={evolution} best={best} record={bestGeneration.record} actions={actions} name={name} />
    </>
  );
}

type Props = { shown: Store<boolean>; run: Store<EvolutionRun | null>; actions: Actions };

function EvolutionsRoot({ shown, run: runStore, actions }: Props) {
  const visible = useStore(shown);
  const run = useStore(runStore);
  const [list, setList] = useState<EvolutionFacts[] | null>(null);
  const [races, setRaces] = useState<ReadonlySet<string>>(new Set());
  const [name, setName] = useState("");
  const [evolution, setEvolution] = useState<Evolution | null>(null);
  const [error, setError] = useState<string | null>(null);
  const changes = run ? `${run.name}:${run.generation}` : "none";
  useEffect(() => {
    if (!visible) return;
    Promise.all([json<EvolutionFacts[]>("/evolution/list.json"), json<string[]>("/race/list.json")])
      .then(([facts, raceNames]) => {
        setError(null);
        setList(facts);
        setRaces(new Set(raceNames));
        setName((current) => current || (facts.toSorted((a, b) => a.changed - b.changed).at(-1)?.name ?? ""));
      })
      .catch((failure) => setError(String(failure)));
  }, [visible, changes]);
  const facts = list?.find((f) => f.name === name);
  useEffect(() => {
    if (!visible || !facts) return setEvolution(null);
    let cancelled = false;
    json<Evolution>(`/evolution/file/${encodeURIComponent(facts.name)}`)
      .then((file) => !cancelled && setEvolution(file))
      .catch((failure) => !cancelled && setError(String(failure)));
    return () => {
      cancelled = true;
    };
  }, [visible, facts?.name, facts?.generations]);
  if (!visible) return null;
  const state = stateOf(facts, run);
  const shownFile = evolution && facts && evolution.generations.length > 0 ? evolution : null;
  const side = run ? <RunningCard run={run} send={actions.send} /> : <StartCard list={list ?? []} initial={name} send={actions.send} onStart={setName} />;
  const options = [...(list ?? []).map((f) => f.name), ...(run && !list?.some((f) => f.name === run.name) ? [run.name] : [])];
  return (
    <div class="@container mx-auto flex max-w-[1300px] flex-col gap-4 p-4 min-[900px]:p-6">
      <div class="flex flex-wrap items-center gap-3">
        <Dna size={22} class="text-accent" />
        <span class="text-xl font-semibold">Evolutions</span>
        <div class="w-56">
          <Select options={options.map((value) => ({ value, label: value, group: "runs/evolutions" }))} value={name} placeholder="No Evolution yet" title="The Evolution that the page shows" onChange={setName} />
        </div>
        {name && <Pill tone={state.tone}>{state.text}</Pill>}
        <span class="ml-auto">
          <Tooltip text={races.has(raceOf(name, "bests")) ? "The best Genome of each Generation, in the Race tab" : "This Evolution has no Race of the bests"}>
            <Button disabled={!races.has(raceOf(name, "bests"))} onClick={() => actions.openRace(raceOf(name, "bests"))}>
              <Flag size={14} /> Race of the bests
            </Button>
          </Tooltip>
        </span>
      </div>
      {error && <p class="text-sm text-bad">{error}</p>}
      {shownFile ? (
        <Dashboard key={name} name={name} evolution={shownFile} races={races} actions={actions} side={side} />
      ) : (
        <div class={COLUMNS}>
          <Card>
            <p class="text-sm text-muted">{list === null ? "Reading runs/evolutions/…" : name ? `${name} has no Generation yet: its file comes after its first Generation.` : "No Evolution in runs/evolutions/ yet. Start one with the form."}</p>
          </Card>
          {side}
        </div>
      )}
    </div>
  );
}

export class EvolutionsTab {
  readonly #shown = new Store(false);
  readonly #run = new Store<EvolutionRun | null>(null);

  constructor(root: HTMLElement, actions: Actions) {
    render(<EvolutionsRoot shown={this.#shown} run={this.#run} actions={actions} />, root);
  }

  onTab(shown: boolean): void {
    this.#shown.set(shown);
  }

  onRun(run: EvolutionRun | null): void {
    this.#run.set(run);
  }
}
