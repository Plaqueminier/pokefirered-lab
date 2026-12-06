import { describe, expect, test } from "bun:test";
import type { BagPocket } from "../bag";
import { type Guide, guideOf, towardGoal } from "./guide";
import { recentShare, type WalkTarget } from "./walk";

const pocket = (names: string[]): BagPocket => ({ pocket: "KEY ITEMS", items: names.map((name) => ({ name, quantity: 1, description: "", price: 0, battle: null, walk: null })) });
const mon = { species: "BULBASAUR" };
const toStarter = guideOf({ party: [], bag: [] }) as Guide;
const toOak = guideOf({ party: [mon], bag: [pocket(["OAK'S PARCEL"])] }) as Guide;
const cell = (x: number, y: number): WalkTarget => ({ kind: "cell", cell: { x, y } });
const LAB = "PalletTown_ProfessorOaksLab";

describe("the Guide of the next Milestone", () => {
  test("no Pokémon gives the Guide to the starter, the parcel gives the Guide to PROF. OAK, and a Pokémon with no parcel gives none", () => {
    expect(toStarter.warpsTo).toEqual(new Set());
    expect(toOak.leave).toBe("ViridianCity_Mart");
    expect(guideOf({ party: [mon], bag: [pocket(["POTION"])] })).toBeNull();
  });
});

describe("towardGoal", () => {
  test("with no Pokémon, a cell or the edge to the north of Pallet Town is 1, and a cell or the edge to the south is 0", () => {
    const player = { x: 10, y: 8 };
    expect(towardGoal(toStarter, "PalletTown", player, cell(10, 5))).toBe(1);
    expect(towardGoal(toStarter, "PalletTown", player, cell(10, 11))).toBe(0);
    expect(towardGoal(toStarter, "PalletTown", player, { kind: "edge", side: "north", to: null })).toBe(1);
    expect(towardGoal(toStarter, "PalletTown", player, { kind: "edge", side: "south", to: null })).toBe(0);
  });

  test("a warp to a map out of the way is 0, even when its door is nearer to the end of the Guide", () => {
    expect(towardGoal(toStarter, "PalletTown", { x: 15, y: 10 }, { kind: "exit", cell: { x: 15, y: 7 }, to: "PalletTown_RivalsHouse" })).toBe(0);
    expect(towardGoal(toStarter, "PalletTown", { x: 15, y: 10 }, { kind: "exit", cell: { x: 15, y: 7 }, to: null })).toBe(0);
  });

  test("with no Pokémon in the lab, a Poké Ball is 1, and the door of the lab or a cell to the door is 0", () => {
    const player = { x: 6, y: 7 };
    expect(towardGoal(toStarter, LAB, player, { kind: "person", cell: { x: 9, y: 4 }, localId: 6 })).toBe(1);
    expect(towardGoal(toStarter, LAB, player, { kind: "exit", cell: { x: 6, y: 12 }, to: "PalletTown" })).toBe(0);
    expect(towardGoal(toStarter, LAB, player, cell(11, 9))).toBe(0);
  });

  test("at the end of the Guide, the person that gives the next Milestone is still 1, and another person is 0", () => {
    expect(towardGoal(toStarter, LAB, { x: 9, y: 5 }, { kind: "person", cell: { x: 8, y: 4 }, localId: 5 })).toBe(1);
    expect(towardGoal(toStarter, LAB, { x: 9, y: 5 }, { kind: "person", cell: { x: 5, y: 4 }, localId: 8 })).toBe(0);
    expect(towardGoal(toOak, LAB, { x: 6, y: 4 }, { kind: "person", cell: { x: 6, y: 3 }, localId: 4 })).toBe(1);
  });

  test("a map out of the way gives 0 to each target", () => {
    expect(towardGoal(toStarter, "PalletTown_PlayersHouse_1F", { x: 10, y: 2 }, { kind: "exit", cell: { x: 4, y: 8 }, to: null })).toBe(0);
  });

  test("with the parcel, each exit of the shop is 1, and a cell of the shop is 0", () => {
    expect(towardGoal(toOak, "ViridianCity_Mart", { x: 4, y: 3 }, { kind: "exit", cell: { x: 4, y: 7 }, to: null })).toBe(1);
    expect(towardGoal(toOak, "ViridianCity_Mart", { x: 4, y: 3 }, cell(4, 6))).toBe(0);
  });

  test("with the parcel, the edges to the south of Viridian City and Route 1 and the door of the lab are 1, and the other edges and a cell away from PROF. OAK are 0", () => {
    expect(towardGoal(toOak, "ViridianCity", { x: 20, y: 20 }, { kind: "edge", side: "south", to: "Route1" })).toBe(1);
    expect(towardGoal(toOak, "Route1", { x: 10, y: 20 }, { kind: "edge", side: "south", to: "PalletTown" })).toBe(1);
    expect(towardGoal(toOak, "Route1", { x: 10, y: 20 }, { kind: "edge", side: "north", to: "ViridianCity" })).toBe(0);
    expect(towardGoal(toOak, "PalletTown", { x: 12, y: 2 }, { kind: "edge", side: "south", to: "Route21_North" })).toBe(0);
    expect(towardGoal(toOak, "PalletTown", { x: 12, y: 2 }, { kind: "exit", cell: { x: 16, y: 13 }, to: LAB })).toBe(1);
    expect(towardGoal(toOak, LAB, { x: 6, y: 7 }, cell(6, 10))).toBe(0);
  });

  test("no Guide gives 0", () => {
    expect(towardGoal(null, "PalletTown", { x: 10, y: 8 }, cell(10, 5))).toBe(0);
  });
});

describe("recentShare", () => {
  test("counts a value among the last 10 values only: a loop between two maps keeps each one at 0.5, and an old value goes to 0", () => {
    expect(recentShare(Array.from({ length: 30 }, (_, i) => (i % 2 ? "a" : "b")), "a")).toBe(0.5);
    expect(recentShare(["a", "a", ...Array(10).fill("b")], "a")).toBe(0);
    expect(recentShare(["a", "b", "a"], "a")).toBe(0.2);
  });
});
