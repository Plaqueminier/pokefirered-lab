import { DIRECTION_STEPS, type Direction, KIND } from "../cells";
import { type AtlasMap, cellAt, mapNamed, UNSEEN } from "../harness/atlas";
import { type Cell, cellKey, inside } from "../harness/path";
import { Parts } from "../model/parts";
import { distance, edgeSteps, type Overworld } from "../model/targets";
import type { WalkCriterion } from "./genome";
import { guideOf, towardGoal } from "./guide";

export type WalkTarget =
  | { kind: "exit"; cell: Cell; to: string | null }
  | { kind: "edge"; side: Direction; to: string | null }
  | { kind: "person"; cell: Cell; localId: number }
  | { kind: "sign"; cell: Cell; facing: Direction | "any" }
  | { kind: "cell"; cell: Cell };

export type WalkAction = { target: WalkTarget; key: string; criteria: Partial<Record<WalkCriterion, number>> };

type Unkeyed = Omit<WalkAction, "key">;

export type WalkMemory = { walked: ReadonlyMap<string, ReadonlySet<string>>; arrivals: readonly string[]; targets: readonly string[] };

const RECENT = 10;

export function recentShare(list: readonly string[], value: string): number {
  return list.slice(-RECENT).filter((item) => item === value).length / RECENT;
}

function targetKey(map: string, target: WalkTarget): string {
  if (target.kind === "edge") return `${map}:${target.side}`;
  if (target.kind === "person") return `${map}:person ${target.localId}`;
  return `${map}:${cellKey(target.cell)}`;
}

function unknownNeighbours(map: AtlasMap, { x, y }: Cell): number {
  const unknown = DIRECTION_STEPS.filter(([, [dx, dy]]) => {
    const next = { x: x + dx, y: y + dy };
    return inside({ mapWidth: map.width, mapHeight: map.height }, next) && cellAt(map, next) === UNSEEN;
  });
  return unknown.length / DIRECTION_STEPS.length;
}

function onMapEdge({ width, height }: AtlasMap, { x, y }: Cell): boolean {
  return x === 0 || y === 0 || x === width - 1 || y === height - 1;
}

// Unlike `localTargets` of the model bot, the list keeps the blocked edges (water) and each warp of an elevator. A Genome needs no filter: an action that cannot play answers `impossible` and leaves the list. A filter would change the choices of every Genome, so it needs a new version of the Genetic bot.
export function walkActions(overworld: Overworld, { walked, arrivals, targets }: WalkMemory): WalkAction[] {
  const { atlas, map, player, grid, people } = overworld;
  const here = mapNamed(atlas, map.name);
  const scale = here.width + here.height;
  const near = (steps: number) => Math.min(1, steps / scale);
  const previous = arrivals.findLast((name) => name !== here.name);
  const guide = guideOf(overworld);
  // At the `player` Knowledge level, the Bot knows where an exit leads only after it took the exit.
  const exitCriteria = (to: string | null, steps: number) => ({
    notUsed: Number(to === null),
    distance: near(steps),
    isExit: 1,
    newMap: Number(to === null || !arrivals.includes(to)),
    previousMap: Number(to !== null && to === previous),
    mapVisits: to === null ? 0 : recentShare(arrivals, to),
  });
  const exits = here.warps.map(({ x, y, to }): Unkeyed => ({ target: { kind: "exit", cell: { x, y }, to }, criteria: exitCriteria(to, distance(player, { x, y })) }));
  const edges = here.edges.map(({ side, to }): Unkeyed => ({ target: { kind: "edge", side, to }, criteria: exitCriteria(to, edgeSteps(here, player, side)) }));
  // A person that left the map, for example the Poké Ball of the starter, is not a target.
  const present = new Set(people.map((p) => p.localId));
  const talks = here.people.filter((p) => present.has(p.localId)).map(({ localId, x, y, texts }): Unkeyed => {
    const cell = people.find((p) => p.localId === localId && p.loaded) ?? { x, y };
    return { target: { kind: "person", cell: { x: cell.x, y: cell.y }, localId }, criteria: { notUsed: Number(texts.length === 0), distance: near(distance(player, cell)), isPerson: 1 } };
  });
  // The Genetic bot only leaves a PC, so it does not walk to one.
  const signs = here.signs.filter((s) => !s.pc).map(({ x, y, facing, text }): Unkeyed => ({ target: { kind: "sign", cell: { x, y }, facing }, criteria: { notUsed: Number(text === null), distance: near(distance(player, { x, y })), isSign: 1 } }));
  const exitCells = new Set(here.warps.map(cellKey));
  const walkedHere = walked.get(here.name);
  const reachable = new Parts(atlas, here, grid, player, people.filter((p) => p.stays)).own.cells.slice(1).filter((cell) => !exitCells.has(cellKey(cell)));
  const cells = reachable.map(
    (cell): Unkeyed => ({
      target: { kind: "cell", cell },
      criteria: { distance: near(distance(player, cell)), isCell: 1, neverWalked: Number(!walkedHere?.has(cellKey(cell))), unknownNeighbours: unknownNeighbours(here, cell), mapEdge: Number(onMapEdge(here, cell)), tallGrass: Number(cellAt(here, cell) === KIND.grass) },
    }),
  );
  return [...exits, ...edges, ...talks, ...signs, ...cells].map(({ target, criteria }) => {
    const key = targetKey(here.name, target);
    return { target, key, criteria: { ...criteria, towardGoal: towardGoal(guide, here.name, player, target), targetUses: recentShare(targets, key) } };
  });
}
