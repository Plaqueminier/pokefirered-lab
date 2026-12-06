import type { BagPocket } from "../bag";
import type { Direction } from "../cells";
import type { Cell } from "../harness/path";
import { distance } from "../model/targets";
import { cellsToOak, OAKS_LAB, PARCEL_MAP } from "./fitness";
import type { WalkTarget } from "./walk";

export type Guide = {
  cellsTo: (map: string, cell: Cell) => number | null;
  warpsTo: ReadonlySet<string>;
  edges: Readonly<Partial<Record<string, Direction>>>;
  people: Readonly<Partial<Record<string, readonly number[]>>>;
  leave: string | null;
};

const PARCEL = "OAK'S PARCEL";

// With no Pokémon, PROF. OAK stops the player at the north edge of Pallet Town and walks with the player into his lab: no warp is on the way.
const ROUTE_1_START = { x: 12, y: -1 };
const BELOW_THE_BALLS = { x: 9, y: 5 };

function cellsToStarter(map: string, cell: Cell): number | null {
  if (map === "PalletTown") return distance(cell, ROUTE_1_START);
  if (map === OAKS_LAB) return distance(cell, BELOW_THE_BALLS);
  return null;
}

// The local ids of the lab come from the order of its map.json: PROF. OAK is 4, the 3 Poké Balls are 5, 6 and 7.
const TO_STARTER: Guide = { cellsTo: cellsToStarter, warpsTo: new Set(), edges: { PalletTown: "north" }, people: { [OAKS_LAB]: [5, 6, 7] }, leave: null };
const TO_OAK: Guide = { cellsTo: (map, { x, y }) => cellsToOak(map, x, y), warpsTo: new Set([OAKS_LAB]), edges: { ViridianCity: "south", Route1: "south" }, people: { [OAKS_LAB]: [4] }, leave: PARCEL_MAP };

export function guideOf({ party, bag }: { party: readonly unknown[]; bag: readonly BagPocket[] }): Guide | null {
  if (party.length === 0) return TO_STARTER;
  return bag.some(({ items }) => items.some((item) => item.name === PARCEL)) ? TO_OAK : null;
}

export function towardGoal(guide: Guide | null, map: string, player: Cell, target: WalkTarget): number {
  if (!guide) return 0;
  if (target.kind === "edge") return Number(guide.edges[map] === target.side);
  if (map === guide.leave) return Number(target.kind === "exit");
  if (target.kind === "person" && guide.people[map]?.includes(target.localId)) return 1;
  if (target.kind === "exit" && (target.to === null || !guide.warpsTo.has(target.to))) return 0;
  const from = guide.cellsTo(map, player);
  const to = guide.cellsTo(map, target.cell);
  return Number(from !== null && to !== null && to < from);
}
