// FireRed-specific reads: what the Viewer and the Harness see. The addresses and the C layouts come
// from the debug info; the byte layouts of script data and of text come from the decomp sources.
import { join } from "node:path";
import { DIRECTION_STEP, type Direction, ELEVATION_SHIFT, isBlocked, KIND, LEDGE, PASSAGE_ROCK, SHORE_ELEVATION, SPIN, STOP, SWITCH, WALL } from "./cells";
import { type BagMenu, type BagPlace, type BagPocket, bagMenu, bagQuantity, type BerryPouchMenu, berryPouchMenu, findInBag, itemSceneRuns, readBag, readStones, readTeachables, type Stone, type Teachable, tmCaseItemMenu, tmCaseRow } from "./bag";
import {
  arenaWaitsForA,
  type Battle,
  type BattleMenu,
  battleCursor,
  battleMenu,
  battleMenuSlot,
  battleTargetCursor,
  battleYesNoCursor,
  dexPageWaits,
  enemyMovesPrinted,
  evolutionCanStop,
  evolutionSceneRuns,
  forgetMoveCursor,
  type LearnMoveBox,
  learnMoveBox,
  levelUpBoxWaits,
  type PrintedMove,
  readBattle,
  safariMenu,
} from "./battle";
import { readTypeChart, type TypeChart } from "./battle-facts";
import { type FlyData, type FlyDestination, flyData } from "./fly-destinations";
import { REPO_DIR, readMapJsons, readSectionNames } from "./map-data";
import { EventReads, FLAG_HIDDEN_ITEMS_COUNT, FLAG_HIDDEN_ITEMS_START, FLAG_SYS_FLASH_ACTIVE, FLAG_SYS_USE_STRENGTH, isTemporaryFlag, TRAINER_FLAGS_COUNT, TRAINER_FLAGS_START } from "./event-reads";
import type { Inventory } from "./inventory";
import { bitAt, type Memory, type Ref } from "./memory";
import { keyboardBytes, FLAG_SYS_GAME_CLEAR, FLAG_SYS_POKEDEX_GET, multichoice, multichoiceGrid, type NamingScreen, namingScreen, partyLearnMoveBox, type PartyMenu, partyMenu, pcMenu, playerPcMenu, ppMoveCursor, SCRIPT_CONTEXT_SHUTDOWN, scriptListMenu, startMenu, type WordScreen, wordScreen } from "./menus";
import { type BoxMon, nameAt, newMove, type PartyMon, type PartyMove, readBoxMons, readParty, readPartyLevels } from "./party";
import { currentBox, itemPcRow, itemStorageCursor, type PcItem, pcItems, pcQuantity, pcTransfer, pokemonPcCursor, storageScreen, type StorageScreen, withdrawMenuCursor } from "./pc";
import { activeTask, type Choice, type Decode, decoder, type Messages, oneLine, Prompts } from "./prompts";
import { namedSave, type TrainerNames } from "./save-file";
import { type BuyList, buyList, type ShopItem, type ShopMenu, shopMenu, tradeDone, tradeQuantity, tradeYesNo } from "./shop";
import { functionName } from "./symbols";

/** Cells around the visible map: the map grid adds this border on each side. */
const MAP_OFFSET = 7;
const NUM_METATILES_IN_PRIMARY = 640;
const MAP_DYNAMIC = 0x7f;
const FLAG_BADGE01_GET = 0x820;
const FLAG_SYS_POKEMON_GET = 0x828;
const FLAG_SYS_SAFARI_MODE = 0x800;
// IsNationalPokedexEnabled (event_data.c).
const FLAG_SYS_NATIONAL_DEX = 0x840;
const VAR_NATIONAL_DEX = 0x404e;
const NATIONAL_DEX_VALUE = 0x6258;
const NATIONAL_DEX_MAGIC = 0xb9;
// EndRivalBattle sets it after the first rival battle, won or lost.
const FLAG_BEAT_RIVAL_IN_OAKS_LAB = 0x258;
const BADGES = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const ELITE_FOUR = [1, 2, 3, 4] as const;
// The game sets these flags at the first entry into the map.
const FLAG_WORLD_MAP_VICTORY_ROAD_1F = 0x8aa;
const FLAG_WORLD_MAP_INDIGO_PLATEAU_EXTERIOR = 0x899;
// The 4 flags of the Elite Four are in a row: Lorelei, Bruno, Agatha, Lance.
const FLAG_DEFEATED_LORELEI = 0x4b8;
const MILESTONE_FLAGS: [Milestone, number][] = [
  ["has-pokemon", FLAG_SYS_POKEMON_GET],
  ["first-rival-battle", FLAG_BEAT_RIVAL_IN_OAKS_LAB],
  ["pokedex", FLAG_SYS_POKEDEX_GET],
  ...BADGES.map((n): [Milestone, number] => [`badge-${n}`, badgeFlag(n)]),
  ["victory-road", FLAG_WORLD_MAP_VICTORY_ROAD_1F],
  ["indigo-plateau", FLAG_WORLD_MAP_INDIGO_PLATEAU_EXTERIOR],
  ...ELITE_FOUR.map((n): [Milestone, number] => [`elite-four-${n}`, FLAG_DEFEATED_LORELEI + n - 1]),
  // Not FLAG_DEFEATED_CHAMP: DoWhiteOut and the Hall of Fame clear it.
  ["champion", FLAG_SYS_GAME_CLEAR],
];
export const MILESTONES: readonly Milestone[] = MILESTONE_FLAGS.map(([milestone]) => milestone);
export const LAST_MILESTONE = MILESTONES[MILESTONES.length - 1];
// CB2_BuyMenu draws the map behind the buy list, so the map stays the same.
const OVERWORLD_CALLBACKS = new Set(["CB2_Overworld", "CB2_OverworldBasic", "CB2_BuyMenu"]);
const BATTLE_START_CALLBACKS = new Set(["CB2_InitBattle", "CB2_HandleStartBattle"]);
const MB_TALL_GRASS = 0x02;
const MB_WALL: Record<number, string> = { 0x30: WALL.east, 0x31: WALL.west, 0x32: WALL.north, 0x33: WALL.south };
const MB_JUMP: Record<number, string> = { 0x38: LEDGE.east, 0x39: LEDGE.west, 0x3a: LEDGE.north, 0x3b: LEDGE.south };
const MB_SPIN: Record<number, string> = { 0x54: SPIN.east, 0x55: SPIN.west, 0x56: SPIN.north, 0x57: SPIN.south };
const MB_STOP_SPINNING = 0x58;
const MB_STRENGTH_BUTTON = 0x20;
// METATILE_Cave_RockBarrier_Top and _Bottom of gTileset_Cave: only the setmetatile of the Victory Road map scripts puts them.
const PASSAGE_ROCK_METATILES = new Set([0x307, 0x317]);
// GetInteractedMetatileScript runs EventScript_PC when the player faces this metatile, from any side.
const MB_PC = 0x83;
const MB_STRONG_WATER = new Set([0x11, 0x50, 0x51, 0x52, 0x53]);
const TERRAIN_SHIFT = 9;
const TERRAIN_MASK = 0x1f;
const TILE_TERRAIN_WATER = 2;
const PLAYER_AVATAR_FLAG_ON_LAND = (1 << 0) | (1 << 1) | (1 << 2);
const PLAYER_AVATAR_FLAG_SURFING = 1 << 3;
const PLAYER_AVATAR_FLAG_FORCED = 1 << 6;
const PLAYER_AVATAR_FLAG_BICYCLE = (1 << 1) | (1 << 2);
const PLAYER_AVATAR_FLAG_ON_WATER = (1 << 3) | (1 << 4);
export const FLAG_SYS_B_DASH = 0x82f;
const FLAG_SYS_ON_CYCLING_ROAD = 0x830;
// From IsWarpMetatileBehavior, TryArrowWarp and TryDoorWarp in field_control_avatar.c.
const STEP_WARPS = new Set(["MB_CAVE_DOOR", "MB_LADDER", "MB_UP_ESCALATOR", "MB_DOWN_ESCALATOR", "MB_REGULAR_WARP", "MB_UNION_ROOM_WARP", "MB_FALL_WARP", "MB_LAVARIDGE_1F_WARP"]);
const PUSH_WARPS: Record<string, { direction: Direction; from: "cell" | "below" }> = {
  MB_NORTH_ARROW_WARP: { direction: "north", from: "cell" },
  MB_SOUTH_ARROW_WARP: { direction: "south", from: "cell" },
  MB_WEST_ARROW_WARP: { direction: "west", from: "cell" },
  MB_EAST_ARROW_WARP: { direction: "east", from: "cell" },
  MB_UP_LEFT_STAIR_WARP: { direction: "west", from: "cell" },
  MB_DOWN_LEFT_STAIR_WARP: { direction: "west", from: "cell" },
  MB_UP_RIGHT_STAIR_WARP: { direction: "east", from: "cell" },
  MB_DOWN_RIGHT_STAIR_WARP: { direction: "east", from: "cell" },
  MB_WARP_DOOR: { direction: "north", from: "below" },
};
const BG_EVENT_HIDDEN_ITEM = 7;
const OBJ_KIND_NORMAL = 0;
const TRAINER_TYPE_NORMAL = 1;
const VARS_START = 0x4000;
const SPECIAL_VARS_START = 0x8000;
const VAR_REPEL_STEP_COUNT = 0x4020;
// The flags and vars that the map scripts of a map read when the map loads, and that the scripts of another map change.
// The OnTransition script of Route 23 resets the vars of the Victory Road floor switches.
// The hide flags of the boulders are not here: the Atlas reads them at each look.
const FLAG_POKEMON_MANSION_SWITCH_STATE = 0x26c;
const VAR_MAP_SCENE_VICTORY_ROAD_1F = 0x4064;
const VAR_MAP_SCENE_VICTORY_ROAD_2F_BOULDER1 = 0x4065;
const VAR_MAP_SCENE_VICTORY_ROAD_2F_BOULDER2 = 0x4066;
const VAR_MAP_SCENE_VICTORY_ROAD_3F = 0x4067;
type ScriptValue = { flag: number } | { var: number };
const MANSION_SWITCH: ScriptValue[] = [{ flag: FLAG_POKEMON_MANSION_SWITCH_STATE }];
const MAP_SCRIPT_VALUES: Record<string, ScriptValue[]> = {
  PokemonMansion_1F: MANSION_SWITCH,
  PokemonMansion_2F: MANSION_SWITCH,
  PokemonMansion_3F: MANSION_SWITCH,
  PokemonMansion_B1F: MANSION_SWITCH,
  VictoryRoad_1F: [{ var: VAR_MAP_SCENE_VICTORY_ROAD_1F }],
  VictoryRoad_2F: [{ var: VAR_MAP_SCENE_VICTORY_ROAD_2F_BOULDER1 }, { var: VAR_MAP_SCENE_VICTORY_ROAD_2F_BOULDER2 }],
  VictoryRoad_3F: [{ var: VAR_MAP_SCENE_VICTORY_ROAD_3F }],
};
const DIRECTION_OF_DIR: Record<number, Direction> = { 1: "south", 2: "north", 3: "west", 4: "east" };
// BG_EVENT_PLAYER_FACING_NORTH, _SOUTH, _EAST and _WEST.
const SIGN_PLAYER_FACING: Record<number, Direction> = { 1: "north", 2: "south", 3: "east", 4: "west" };
const CONNECTION_SIDES: Record<number, ConnectionSide> = { ...DIRECTION_OF_DIR, 5: "dive", 6: "emerge" };
// MOVEMENT_TYPE_FACE_UP/DOWN/LEFT/RIGHT: the direction of a person not loaded in memory.
const FACING_OF_MOVEMENT: Record<number, number> = { 0x7: 2, 0x8: 1, 0x9: 3, 0xa: 4 };
const T_NOT_MOVING = 0;
// MOVEMENT_TYPE_* (event_object_movement.h) that leave the cell: wander, walk, copy. Any other type stays on its cell, whatever its range.
const WALKING_MOVEMENTS: [from: number, to: number][] = [[0x2, 0x6], [0x19, 0x38], [0x3b, 0x3e], [0x50, 0x50]];
const SCRIPT_MODE_NATIVE = 2;
// Map script tables (script.c): entries of a tag byte and a pointer; frame table rows of two variables and a pointer.
const MAP_SCRIPT_ON_FRAME_TABLE = 2;
const MAP_SCRIPT_ENTRY_SIZE = 5;
const MAP_SCRIPT_ROW_SIZE = 8;
export type Milestone = "has-pokemon" | "first-rival-battle" | "pokedex" | `badge-${(typeof BADGES)[number]}` | "victory-road" | "indigo-plateau" | `elite-four-${(typeof ELITE_FOUR)[number]}` | "champion";

export type GameState = {
  map: { group: number; num: number; name: string };
  player: { x: number; y: number } | null;
  party: PartyMon[];
  badges: boolean[];
  money: number;
  context: { mode: "overworld" | "battle" | "other"; callback1: string; callback2: string };
};

export type Camera = { x: number; y: number };

export type WaitingFor =
  | { kind: "walk" }
  | { kind: "text" }
  | ({ kind: "choice"; columns: number } & Choice)
  | { kind: "battleAction" }
  | { kind: "battleMove" }
  | { kind: "partyPick" }
  | { kind: "shopMenu"; items: ShopItem[]; screen: "menu" | "buyList" }
  | { kind: "itemPc"; items: PcItem[] }
  | { kind: "pokemonPc" }
  | { kind: "naming"; subject: string; maxLength: number; keys: string[] }
  | { kind: "learnMove"; slot: number; move: PartyMove }
  | { kind: "busy" };

export function isDecisionPoint({ kind }: WaitingFor): boolean {
  return kind !== "text" && kind !== "busy";
}


export type PlayerPosition = { x: number; y: number; facing: Direction };

type WarpHow = { how: "step"; from?: { x: number; y: number } } | { how: "press"; from: { x: number; y: number }; direction: Direction } | { how: "none" };

/** `dynamic`: the warp aims at MAP_DYNAMIC, the floor chosen at the panel of an Elevator; "known" when `to` is that floor. */
export type WarpExit = { x: number; y: number; to: string; warpId: number; dynamic?: "unknown" | "known" } & WarpHow;

export type SafariZone = { steps: number; balls: number };

export type MapKind = "outdoor" | "underground" | "indoor";

export type Warp = WarpExit & { group: number; num: number; behavior: string; toKind: MapKind };

export function destinationNow(warp: Pick<WarpExit, "to" | "dynamic">): string | null {
  return warp.dynamic === "unknown" ? null : warp.to;
}

export type GameInterruption = "trigger" | "trainer" | "script" | "battle";

export type ConnectionSide = Direction | "dive" | "emerge";

/** The part of a grid that the map scripts can change: the cells, with the border of the map of the player. */
export type MapScriptCells = Pick<MapGrid, "x0" | "y0" | "width" | "height" | "kinds" | "blocks" | "behaviors" | "behaviorNames">;

export function mapScriptCells({ x0, y0, width, height, kinds, blocks, behaviors, behaviorNames }: MapGrid): MapScriptCells {
  return { x0, y0, width, height, kinds, blocks, behaviors, behaviorNames };
}

export type MapGrid = {
  /** "group.num": changes when the map changes. */
  key: string;
  group: number;
  num: number;
  name: string;
  /** Map coordinates of the first cell: the player's map has a border of 7 cells on each side. */
  x0: number;
  y0: number;
  width: number;
  height: number;
  /** Size of the map itself, inside the border. */
  mapWidth: number;
  mapHeight: number;
  /** One character per cell, row by row: # blocked, ~ water, " tall grass, ^ v < > ledge (jump direction), - _ [ ] open with a thin wall on its north, south, west or east side (no step across it in either direction: IsMetatileDirectionallyImpassable), ↑ ↓ ← → spin tile, o stop tile, s switch of a boulder puzzle, . open. */
  kinds: string;
  outside: boolean;
  cave: boolean;
  /** The header allows Running (IsRunningDisallowed). */
  allowsRunning: boolean;
  /** The header allows the BICYCLE. */
  allowsBiking: boolean;
  /** Raw grid value per cell: metatile (bits 0-9), collision (10-11), elevation (12-15). */
  blocks: number[];
  /** Metatile behavior id per cell; names in behaviorNames. */
  behaviors: number[];
  behaviorNames: Record<number, string>;
  warps: Warp[];
  connections: { direction: ConnectionSide; offset: number; map: string; group: number; num: number }[];
  /** `playerFacing`: the direction that the player must face to read the sign. The bg events come first, in their order, then the PC metatiles (`pc`). */
  signs: ({ x: number; y: number } & ({ kind: "sign"; playerFacing: Direction | "any"; pc?: true } | { kind: "hidden-item" }))[];
  /** Cells that start a script when the player steps on them, if `variable` has `value`. */
  triggers: { x: number; y: number; variable: number; value: number; weather: boolean }[];
};

const OBSTACLES: Record<string, Pick<Obstacle, "name" | "move">> = {
  CUT_TREE: { name: "CUT TREE", move: "CUT" },
  ROCK_SMASH_ROCK: { name: "ROCK SMASH ROCK", move: "ROCK SMASH" },
  PUSHABLE_BOULDER: { name: "PUSHABLE BOULDER", move: "STRENGTH" },
};

// SURF starts on the terrain water of a metatile, not on its behavior (IsPlayerFacingSurfableFishableWater).
// Water at the elevation of the shore is land for the game: the player walks on it, and SURF does not start on it (Route 14).
function surfableKind(attrs: number, behavior: number, elevation: number): string {
  if (elevation === SHORE_ELEVATION) return KIND.open;
  return ((attrs >> TERRAIN_SHIFT) & TERRAIN_MASK) === TILE_TERRAIN_WATER && !MB_STRONG_WATER.has(behavior) ? KIND.water : KIND.blocked;
}

export type FieldMove = "CUT" | "ROCK SMASH" | "STRENGTH" | "SURF";

const WALK_MOVE_BADGE = new Map<FieldMove, number>([["CUT", 2], ["STRENGTH", 4], ["ROCK SMASH", 6], ["SURF", 5]]);

const FLASH_BADGE = 1;
const FLY_BADGE = 3;
// Task_FlyMap reads the keys in this state.
const FLY_MAP_INPUT_STATE = 4;

export type Obstacle = { localId: number; x: number; y: number; name: string; move: FieldMove };

export function walkRemoves({ move }: Pick<Obstacle, "move">, usable: ReadonlySet<FieldMove>): boolean {
  return move !== "STRENGTH" && usable.has(move);
}

export type MapActors = {
  player: { x: number; y: number; facing: number } | null;
  /** Every person of the map. `loaded`: the game has it in memory now (near the screen). */
  people: {
    localId: number;
    x: number;
    y: number;
    graphics: string;
    /** 1 south, 2 north, 3 west, 4 east, 0 unknown. */
    facing: number;
    loaded: boolean;
    /** The area where a wandering person can walk. */
    wander?: { x: number; y: number; w: number; h: number };
    stays: boolean;
    trainer?: { id: number; defeated: boolean; range: number; allDirections: boolean; sight: [number, number][] };
  }[];
  obstacles: Obstacle[];
  /** Per grid trigger: true active, false inactive, null unknown (special variable). */
  triggers: (boolean | null)[];
  /** Per grid sign: hidden items say if they were found. */
  signs: ({ found: boolean } | null)[];
};

/** Reads game memory; returns null while the game is in a state where the reads fail (boot, transitions). */
export function safely<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}

// People have hide flags too, so the item ball flags come from the map data, not from a flag range.
async function readItemBallFlags(): Promise<number[]> {
  const flagsText = await Bun.file(join(REPO_DIR, "include/constants/flags.h")).text();
  const ids = new Map([...flagsText.matchAll(/^#define (FLAG_\w+)\s+(0x[0-9A-Fa-f]+)\b/gm)].map((m) => [m[1], Number(m[2])]));
  const maps = await readMapJsons();
  const flags = maps.flatMap((map) => (map.object_events ?? []).filter((o) => o.graphics_id === "OBJ_EVENT_GFX_ITEM_BALL").map((o) => ids.get(o.flag)));
  return [...new Set(flags.filter((id) => id !== undefined))];
}

// The ROM data does not change in a process, and the tests open many Games.
let itemBallFlagsOnce: Promise<number[]> | undefined;

/** The number of set bits in `count` bits of a flag array, from bit `first`. */
function countSet(bytes: Uint8Array, first: number, count: number): number {
  let total = 0;
  for (let id = first; id < first + count; id++) total += bitAt(bytes, id);
  return total;
}

type MapArea = { area: string; place: string | null };

export type Areas = Readonly<Record<string, MapArea>>;

const OUTSIDE_MAP_TYPES = new Set(["MAP_TYPE_TOWN", "MAP_TYPE_CITY", "MAP_TYPE_ROUTE", "MAP_TYPE_OCEAN_ROUTE"]);

function mapKindOf(type: string): MapKind {
  if (OUTSIDE_MAP_TYPES.has(type)) return "outdoor";
  return type === "MAP_TYPE_UNDERGROUND" ? "underground" : "indoor";
}

export async function readAreas(): Promise<Areas> {
  const [names, maps] = await Promise.all([readSectionNames(), readMapJsons()]);
  return Object.fromEntries(
    maps.flatMap((map) => {
      const area = names.get(map.region_map_section);
      return area ? [[map.name, { area, place: OUTSIDE_MAP_TYPES.has(map.map_type) ? null : placeName(map.name, area) }]] : [];
    }),
  );
}

const PLACE_WORDS: Record<string, string> = { PlayersHouse: "Player's House", RivalsHouse: "Rival's House", ProfessorOaksLab: "Prof. Oak's Lab", PokemonCenter: "Pokémon Center", Mart: "Poké Mart" };

// The Area name can follow a prefix (`FiveIsland_LostCave_Room1`), and the map names have no accents ("Pokemon").
function placeName(map: string, area: string): string {
  const parts = map.split("_");
  const key = (text: string) => text.normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toLowerCase();
  let after = 0;
  for (let from = 0; from < parts.length && after === 0; from++) {
    for (let to = from + 1; to <= parts.length; to++) if (key(parts.slice(from, to).join("")) === key(area)) after = to;
  }
  return parts.slice(after).map(placeWords).join(" ");
}

function placeWords(part: string): string {
  return PLACE_WORDS[part] ?? part.replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/\bPokemon\b/g, "Pokémon");
}

export function mapTitle(map: string): string {
  return map.split("_").map(placeWords).join(" · ");
}

function namingWaitingFor(naming: NamingScreen): WaitingFor {
  switch (naming.phase) {
    case "input":
      return { kind: "naming", subject: naming.subject, maxLength: naming.maxLength, keys: naming.characters() };
    case "pcMessage":
      return { kind: "text" };
    case "busy":
      return { kind: "busy" };
  }
}

export class Game {
  private readonly decode: Decode;
  private readonly prompts: Prompts;
  private readonly behaviorNames: Map<number, string>;
  private readonly graphicsNames: Map<number, string>;
  private readonly mapKinds: Map<number, MapKind>;
  private readonly mapNames: string[][];
  private readonly itemBallFlags: number[];
  private readonly flyData: FlyData;
  private readonly attributeCache = new Map<number, Uint32Array>();
  private chart: TypeChart | null = null;
  private reads: EventReads | null = null;

  private constructor(
    readonly mem: Memory,
    tables: { decode: Decode; behaviorNames: Map<number, string>; graphicsNames: Map<number, string>; mapKinds: Map<number, MapKind>; mapNames: string[][]; itemBallFlags: number[]; flyData: FlyData },
  ) {
    this.decode = tables.decode;
    this.prompts = new Prompts(mem, tables.decode);
    this.behaviorNames = tables.behaviorNames;
    this.graphicsNames = tables.graphicsNames;
    this.mapKinds = tables.mapKinds;
    this.mapNames = tables.mapNames;
    this.itemBallFlags = tables.itemBallFlags;
    this.flyData = tables.flyData;
  }

  static async create(mem: Memory): Promise<Game> {
    const [charmapText, behaviorsText, graphicsText, mapTypesText, groups, itemBallFlags, fly] = await Promise.all([
      Bun.file(join(REPO_DIR, "charmap.txt")).text(),
      Bun.file(join(REPO_DIR, "include/constants/metatile_behaviors.h")).text(),
      Bun.file(join(REPO_DIR, "include/constants/event_objects.h")).text(),
      Bun.file(join(REPO_DIR, "include/constants/map_types.h")).text(),
      Bun.file(join(REPO_DIR, "data/maps/map_groups.json")).json(),
      (itemBallFlagsOnce ??= readItemBallFlags()),
      flyData(),
    ]);
    const behaviorNames = new Map<number, string>();
    for (const m of behaviorsText.matchAll(/^#define (MB_\w+)\s+(0x[0-9A-Fa-f]+)/gm)) behaviorNames.set(Number(m[2]), m[1]);
    const graphicsNames = new Map<number, string>();
    for (const m of graphicsText.matchAll(/^#define OBJ_EVENT_GFX_(\w+)\s+(\d+)\s*$/gm)) graphicsNames.set(Number(m[2]), m[1]);
    const mapKinds = new Map([...mapTypesText.matchAll(/^#define (MAP_TYPE_\w+)\s+(\d+)/gm)].map((m): [number, MapKind] => [Number(m[2]), mapKindOf(m[1])]));
    const mapNames = (groups.group_order as string[]).map((g) => groups[g] as string[]);
    return new Game(mem, { decode: decoder(charmapText), behaviorNames, graphicsNames, mapKinds, mapNames, itemBallFlags, flyData: fly });
  }

  private get saveBlock1(): Ref {
    return this.mem.global("gSaveBlock1Ptr").deref();
  }

  private playerObject(): Ref | null {
    const avatar = this.mem.global("gPlayerAvatar");
    const objects = this.mem.global("gObjectEvents");
    const id = avatar.field("objectEventId").int();
    if (id >= objects.length) return null;
    const obj = objects.at(id);
    return obj.field("active").int() ? obj : null;
  }

  playerPlace(): { map: string; x: number; y: number } {
    const player = this.player();
    if (!player) throw new Error("the player is not on the overworld");
    return { map: this.map().name, x: player.x, y: player.y };
  }

  player(): PlayerPosition | null {
    const obj = this.playerObject();
    if (!obj) return null;
    const coords = obj.field("currentCoords");
    return { x: coords.field("x").int() - MAP_OFFSET, y: coords.field("y").int() - MAP_OFFSET, facing: DIRECTION_OF_DIR[obj.field("facingDirection").int()] };
  }

  /** `facing`: 0 south, 1 north, 2 west, 3 east, null when the player object is not there. */
  place(): { group: number; num: number; x: number; y: number; facing: number | null } {
    const block = this.saveBlock1;
    const pos = block.field("pos");
    const { group, num } = this.location();
    const direction = this.playerObject()?.field("facingDirection").int() ?? 0;
    return { group, num, x: pos.field("x").int(), y: pos.field("y").int(), facing: direction >= 1 && direction <= 4 ? direction - 1 : null };
  }

  waitingFor(): WaitingFor {
    const naming = this.namingScreen();
    if (naming) return namingWaitingFor(naming);
    const { mode, callback1 } = this.context();
    if (mode === "battle") return this.battleWaitingFor();
    if (mode !== "overworld") return this.learnMoveWait() ?? { kind: "busy" };
    const list = this.buyList();
    if (list) return { kind: "shopMenu", items: list.items, screen: "buyList" };
    const shop = this.shopMenu();
    if (shop) return { kind: "shopMenu", items: shop.items, screen: "menu" };
    if (itemStorageCursor(this.mem) !== null) return { kind: "itemPc", items: this.pcItems() };
    if (pokemonPcCursor(this.mem) !== null) return { kind: "pokemonPc" };
    const menu = this.prompts.choice() ?? playerPcMenu(this.mem, this.decode) ?? pcMenu(this.mem, this.decode, (id) => this.flag(id)) ?? multichoice(this.mem, this.decode) ?? scriptListMenu(this.mem, this.decode);
    if (menu) return { kind: "choice", ...menu, columns: 1 };
    const grid = multichoiceGrid(this.mem, this.decode);
    if (grid) return { kind: "choice", ...grid };
    if (this.textWaits()) return { kind: "text" };
    return callback1 === "CB1_Overworld" && this.canWalk() ? { kind: "walk" } : { kind: "busy" };
  }

  // DoCB1_Overworld (overworld.c) reads the player input only while the field controls are unlocked.
  // ProcessPlayerFieldInput starts a waiting frame script of the map instead of reading the input.
  private canWalk(): boolean {
    const avatar = this.mem.global("gPlayerAvatar");
    return (
      !this.fieldLocked() &&
      avatar.field("tileTransitionState").int() === T_NOT_MOVING &&
      !(avatar.field("flags").int() & PLAYER_AVATAR_FLAG_FORCED) &&
      !this.mem.global("gPaletteFade").field("active").int() &&
      !this.frameScriptWaits()
    );
  }

  // The first step from a stop changes the coordinates one frame before tileTransitionState.
  stepStarts(): boolean {
    const obj = this.playerObject();
    return obj !== null && this.mem.global("gPlayerAvatar").field("tileTransitionState").int() === T_NOT_MOVING && obj.field("heldMovementActive").int() !== 0 && obj.field("heldMovementFinished").int() === 0;
  }

  // As MapHeaderGetScriptTable (script.c).
  private mapScriptTable(tag: number): number | null {
    let entry = this.mem.global("gMapHeader").field("mapScripts").pointer();
    if (entry === 0) return null;
    for (; this.mem.u8(entry) !== 0; entry += MAP_SCRIPT_ENTRY_SIZE) if (this.mem.u8(entry) === tag) return this.mem.u32(entry + 1);
    return null;
  }

  // As MapHeaderCheckScriptTable (script.c): a row runs when its two variables have the same value.
  private frameScriptWaits(): boolean {
    const table = this.mapScriptTable(MAP_SCRIPT_ON_FRAME_TABLE);
    if (table === null) return false;
    for (let row = table; this.mem.u16(row) !== 0; row += MAP_SCRIPT_ROW_SIZE) {
      if (this.knownVar(this.mem.u16(row)) === this.knownVar(this.mem.u16(row + 2))) return true;
    }
    return false;
  }

  // No frame table of the game compares a special variable, and varGet cannot read them.
  private knownVar(id: number): number {
    const value = this.varGet(id);
    if (value === null) throw new Error(`a frame script of the map compares the special variable 0x${id.toString(16)}`);
    return value;
  }

  private battleWaitingFor(): WaitingFor {
    if (this.partyMenu()?.kind === "pick") return { kind: "partyPick" };
    if (this.prompts.anyPrinterWaits() || levelUpBoxWaits(this.mem) || dexPageWaits(this.mem) || arenaWaitsForA(this.mem)) return { kind: "text" };
    const learnMove = this.learnMoveWait();
    if (learnMove) return learnMove;
    const yesNo = battleYesNoCursor(this.mem);
    if (yesNo !== null) return { kind: "choice", options: this.prompts.yesNo(), cursor: yesNo, columns: 1 };
    const menu = battleMenu(this.mem);
    const safari = safariMenu(this.mem, menu);
    if (safari) return { kind: "choice", ...safari };
    return { kind: menu ?? "busy" };
  }

  private learnMoveWait(): WaitingFor | null {
    const box = this.learnMoveBox();
    return box?.question === "learn" ? { kind: "learnMove", slot: box.slot, move: newMove(this.mem, this.decode, box.move) } : null;
  }

  // Outside a battle, gBattlescriptCurrInstr keeps its old value, so the battle read is false there.
  learnMoveBox(): LearnMoveBox | null {
    return this.learnsInBattleWindows() ? learnMoveBox(this.mem) : partyLearnMoveBox(this.mem);
  }

  learnsInBattleWindows(): boolean {
    return this.context().mode === "battle" || evolutionSceneRuns(this.mem);
  }

  evolutionCanStop(): boolean {
    return evolutionCanStop(this.mem);
  }

  ppMoveCursor(): number | null {
    return ppMoveCursor(this.mem);
  }

  berryPouchMenu(): BerryPouchMenu | null {
    return berryPouchMenu(this.mem);
  }

  itemSceneRuns(): boolean {
    return itemSceneRuns(this.mem);
  }

  stones(): Stone[] {
    return readStones(this.mem, this.decode, this.nationalDex());
  }

  private nationalDex(): boolean {
    return this.mem.global("gSaveBlock2Ptr").deref().field("pokedex").field("nationalMagic").int() === NATIONAL_DEX_MAGIC && this.varGet(VAR_NATIONAL_DEX) === NATIONAL_DEX_VALUE && this.flag(FLAG_SYS_NATIONAL_DEX);
  }

  forgetMoveCursor(): number | null {
    return forgetMoveCursor(this.mem);
  }

  private textWaits(): boolean {
    if (this.prompts.fieldPrinterActive()) return this.prompts.fieldPrinterWaits();
    const script = this.mem.global("sGlobalScriptContext");
    return (
      this.scriptRunning() &&
      script.field("mode").int() === SCRIPT_MODE_NATIVE &&
      functionName(this.mem.symbols, script.field("nativePtr").pointer()) === "WaitForAorBPress"
    );
  }

  messages(): Messages {
    return this.context().mode === "battle" ? this.prompts.battleMessages() : this.prompts.fieldMessages();
  }

  messageText(window: number): string {
    return this.prompts.messageText(window);
  }

  waitingTexts(): string[] {
    return this.prompts.waitingWindows().map((window) => oneLine(this.prompts.messageText(window)).trim());
  }

  bag(): BagPocket[] {
    return readBag(this.mem, this.decode);
  }

  findInBag(name: string): BagPlace | null {
    return findInBag(this.mem, name, this.decode);
  }

  teachables(): Teachable[] {
    return readTeachables(this.mem, this.decode, this.party());
  }

  tmCaseRow(): number | null {
    return tmCaseRow(this.mem);
  }

  tmCaseItemMenu(): boolean {
    return tmCaseItemMenu(this.mem);
  }

  bagQuantity(item: number): number {
    return bagQuantity(this.mem, item);
  }

  bagMenu(): BagMenu | null {
    return bagMenu(this.mem);
  }

  shopMenu(): ShopMenu | null {
    return shopMenu(this.mem, this.decode);
  }

  buyList(): BuyList | null {
    return buyList(this.mem, this.decode);
  }

  tradeQuantity(): number | null {
    return tradeQuantity(this.mem);
  }

  tradeYesNo(): number | null {
    return tradeYesNo(this.mem);
  }

  tradeDone(): boolean {
    return tradeDone(this.mem);
  }

  pcItems(): PcItem[] {
    return pcItems(this.mem, this.decode);
  }

  inventory(): Inventory {
    const bag = this.bag().map(({ pocket, items }) => ({ pocket, items: items.map(({ name, quantity, description }) => ({ name, quantity, description })) }));
    return { bag, pc: { items: this.pcItems(), pokemon: this.boxMons().map((mon) => mon.species) } };
  }

  boxMons(): BoxMon[] {
    return readBoxMons(this.mem, this.decode);
  }

  currentBox(): number {
    return currentBox(this.mem);
  }

  pokemonPcCursor(): number | null {
    return pokemonPcCursor(this.mem);
  }

  storageScreen(): StorageScreen | null {
    return storageScreen(this.mem);
  }

  itemStorageCursor(): number | null {
    return itemStorageCursor(this.mem);
  }

  itemPcRow(): number | null {
    return itemPcRow(this.mem);
  }

  withdrawMenuCursor(): number | null {
    return withdrawMenuCursor(this.mem);
  }

  pcQuantity(): number | null {
    return pcQuantity(this.mem);
  }

  pcTransfer(): "done" | "refused" | null {
    return pcTransfer(this.mem);
  }

  menuMessage(): string {
    return oneLine(this.decode(this.mem.global("gStringVar4").bytes()));
  }

  battleCursor(menu: BattleMenu): number {
    return battleCursor(this.mem, menu);
  }

  battleTargetCursor(): number | null {
    return this.context().mode === "battle" ? battleTargetCursor(this.mem) : null;
  }

  fieldLocked(): boolean {
    return this.mem.global("sLockFieldControls").int() !== 0;
  }

  interruption(): GameInterruption | null {
    if (this.battleUnderway()) return "battle";
    if (!this.scriptRunning()) return null;
    const player = this.player();
    const grid = this.grid();
    if (!player || !grid) return "script";
    const actors = this.buildActors(grid, this.mem.global("gMapHeader"), true);
    const at = (x: number, y: number) => x === player.x && y === player.y;
    if (grid.triggers.some((t, i) => actors.triggers[i] && at(t.x, t.y))) return "trigger";
    if (actors.people.some((p) => p.trainer?.sight.some(([x, y]) => at(x, y)))) return "trainer";
    return "script";
  }

  // The status is 0 (RUNNING) from boot until the first overworld frame sets it.
  private scriptRunning(): boolean {
    return this.context().mode === "overworld" && this.mem.global("sGlobalScriptContextStatus").int() !== SCRIPT_CONTEXT_SHUTDOWN;
  }

  battleUnderway(): boolean {
    const { mode, callback2 } = this.context();
    return mode === "battle" || BATTLE_START_CALLBACKS.has(callback2) || activeTask(this.mem, "Task_BattleStart") !== null;
  }

  battle(): Battle | null {
    return this.context().mode === "battle" ? readBattle(this.mem, this.decode) : null;
  }

  requireBattle(): Battle {
    const battle = this.battle();
    if (!battle) throw new Error("the game is not in a battle");
    return battle;
  }

  // Read also outside a battle, so that BattleWatch sees the old value before the battle intro clears it.
  enemyMovesPrinted(): (PrintedMove | null)[] {
    return enemyMovesPrinted(this.mem);
  }

  keysRead(): { held: number; pressed: number } {
    const main = this.mem.global("gMain");
    return { held: main.field("heldKeysRaw").int(), pressed: main.field("newKeysRaw").int() };
  }

  startMenu(): Choice | null {
    return startMenu(this.mem, this.decode);
  }

  namingScreen(): NamingScreen | null {
    return namingScreen(this.mem, this.decode);
  }

  wordScreen(): WordScreen | null {
    return wordScreen(this.mem);
  }

  partyMenu(): PartyMenu | null {
    return partyMenu(this.mem, this.decode);
  }

  battleMenuSlot(partyIndex: number): number {
    return battleMenuSlot(this.mem, partyIndex);
  }

  typeChart(): TypeChart {
    this.chart ??= readTypeChart(this.mem, this.decode);
    return this.chart;
  }

  moveName(move: number): string {
    return nameAt(this.mem, "gMoveNames", move, this.decode);
  }

  map(): GameState["map"] {
    const { group, num } = this.location();
    return { group, num, name: this.mapName(group, num) };
  }

  mapKindHere(): MapKind {
    const { group, num } = this.location();
    return this.mapKind(group, num);
  }

  state(): GameState {
    const player = this.player();
    return {
      map: this.map(),
      player: player ? { x: player.x, y: player.y } : null,
      party: this.partyOnScreen(),
      badges: BADGES.map((n) => this.flag(badgeFlag(n))),
      money: this.money(),
      context: this.context(),
    };
  }

  money(): number {
    return (this.saveBlock1.field("money").int() ^ this.mem.global("gSaveBlock2Ptr").deref().field("encryptionKey").int()) >>> 0;
  }

  rivalName(): string {
    return this.decode(this.saveBlock1.field("rivalName").bytes());
  }

  playerName(): string {
    return this.decode(this.mem.global("gSaveBlock2Ptr").deref().field("playerName").bytes());
  }

  namedSave(save: Uint8Array, names: TrainerNames): Uint8Array {
    return namedSave(this.mem, keyboardBytes(this.mem, this.decode), save, names);
  }

  flag(id: number): boolean {
    const byte = this.saveBlock1.field("flags").at(id >> 3).int();
    return ((byte >> (id & 7)) & 1) === 1;
  }

  mode(): GameState["context"]["mode"] {
    return this.context().mode;
  }

  battleScreen(): boolean {
    return this.context().callback2 === "BattleMainCB2";
  }

  whitingOut(): boolean {
    return this.context().callback2 === "CB2_WhiteOut";
  }

  context(): GameState["context"] {
    const main = this.mem.global("gMain");
    const name = (field: string) => {
      const address = main.field(field).pointer();
      return address === 0 ? "-" : (functionName(this.mem.symbols, address) ?? `0x${address.toString(16)}`);
    };
    const callback1 = name("callback1");
    const callback2 = name("callback2");
    const mode = main.field("inBattle").int() ? "battle" : OVERWORLD_CALLBACKS.has(callback2) ? "overworld" : "other";
    return { mode, callback1, callback2 };
  }

  /** The party in the order of the game. */
  party(): PartyMon[] {
    return readParty(this.mem, this.decode);
  }

  partyLevels(): number[] {
    return readPartyLevels(this.mem);
  }

  /** The number of Pokémon of a species in the boxes of the PC. */
  pcCount(species: string): number {
    return this.boxMons().filter((mon) => mon.species === species).length;
  }

  /** The party in the order of the screen: the party menu of a battle lists the Pokémon in the battle order. */
  partyOnScreen(): PartyMon[] {
    const party = this.party();
    if (this.context().mode !== "battle" || !this.partyMenu()) return party;
    return party.map((_, i) => party[battleMenuSlot(this.mem, i)]);
  }

  /** The Milestones of the flags now: a whiteout clears the flags of the Elite Four. See `GameWatch.milestones`. */
  milestoneFlags(): Milestone[] {
    return MILESTONE_FLAGS.filter(([, flag]) => this.flag(flag)).map(([milestone]) => milestone);
  }

  /** Trainers beaten, items found and species owned. */
  flagProgress(): number {
    const flags = this.saveBlock1.field("flags").bytes();
    const owned = this.mem.global("gSaveBlock2Ptr").deref().field("pokedex").field("owned").bytes();
    const itemBalls = this.itemBallFlags.reduce((sum, id) => sum + bitAt(flags, id), 0);
    return countSet(flags, TRAINER_FLAGS_START, TRAINER_FLAGS_COUNT) + itemBalls + countSet(flags, FLAG_HIDDEN_ITEMS_START, FLAG_HIDDEN_ITEMS_COUNT) + countSet(owned, 0, owned.length * 8);
  }

  speciesName(species: number): string {
    return nameAt(this.mem, "gSpeciesNames", species, this.decode);
  }

  /** The reads for the Game events and the State track. */
  eventReads(): EventReads {
    return (this.reads ??= new EventReads(this, this.mem, this.decode, this.itemBallFlags));
  }

  /** Metatile attributes of a tileset, read once per tileset. */
  private attributes(tileset: Ref, count: number): Uint32Array {
    const address = tileset.pointer();
    let cached = this.attributeCache.get(address);
    if (!cached) {
      const table = tileset.deref().field("metatileAttributes").pointer();
      const bytes = this.mem.bus.read(table, count * 4);
      cached = new Uint32Array(bytes.buffer.slice(0));
      this.attributeCache.set(address, cached);
    }
    return cached;
  }

  /** Screen position of map cell (0, 0), in GBA pixels. Null when not on the overworld. */
  camera(): Camera | null {
    if (this.context().mode !== "overworld") return null;
    // The game draws cell (pos.x, pos.y) of the map grid at tile (xTileOffset, yTileOffset)
    // of the background, then scrolls the background by (HOFS, VOFS). See field_camera.c.
    const pos = this.saveBlock1.field("pos");
    const cam = this.mem.global("sFieldCameraOffset");
    const hofs = cam.field("xPixelOffset").int() + this.mem.global("sHorizontalCameraPan").int();
    const vofs = cam.field("yPixelOffset").int() + this.mem.global("sVerticalCameraPan").int() + 8;
    // The background is 256 px wide and wraps; the drawn area starts above and left of the screen.
    const wrap = (v: number) => ((((v + 128) % 256) + 256) % 256) - 128;
    const originX = wrap(cam.field("xTileOffset").int() * 8 - hofs);
    const originY = wrap(cam.field("yTileOffset").int() * 8 - vofs);
    return {
      x: originX + (MAP_OFFSET - pos.field("x").int()) * 16,
      y: originY + (MAP_OFFSET - pos.field("y").int()) * 16,
    };
  }

  /** Map header in ROM. The current map also has a copy in RAM (gMapHeader). */
  mapHeader(group: number, num: number): Ref {
    return this.mem.global("gMapGroups").at(group).at(num).deref();
  }

  private eventList(header: Ref, arrayField: string, countField: string): Ref[] {
    const events = header.field("events").deref();
    const count = events.field(countField).int();
    return Array.from({ length: count }, (_, i) => events.field(arrayField).at(i));
  }

  private mapKind(group: number, num: number): MapKind {
    // A warp can aim at a map that is not in the table of names, and such a map has no header to read.
    const kind = this.mapNames[group]?.[num] ? this.mapKinds.get(this.mapHeader(group, num).field("mapType").int()) : undefined;
    return kind ?? "indoor";
  }

  private mapName(group: number, num: number): string {
    return this.mapNames[group]?.[num] ?? `${group}.${num}`;
  }

  private mapId(name: string): { group: number; num: number } | null {
    for (const [group, names] of this.mapNames.entries()) {
      const num = names.indexOf(name);
      if (num >= 0) return { group, num };
    }
    return null;
  }

  mapView(name: string, lastStepCells: MapScriptCells | null = null): { grid: MapGrid; actors: MapActors } | null {
    const id = this.mapId(name);
    if (!id) return null;
    const here = this.location();
    if (id.group === here.group && id.num === here.num) {
      const grid = this.grid();
      if (grid) {
        const actors = this.buildActors(grid, this.mem.global("gMapHeader"), true);
        return { grid: this.withObstacles(grid, actors.obstacles), actors };
      }
    }
    const rom = this.gridOf(id.group, id.num);
    if (!rom) return null;
    const grid = lastStepCells ? { ...rom, ...lastStepCells } : rom;
    const actors = this.actorsOf(grid);
    return { grid: this.withObstacles(grid, actors.obstacles), actors };
  }

  usableFieldMoves(): ReadonlySet<FieldMove> {
    const known = this.partyMoves();
    return new Set([...WALK_MOVE_BADGE].flatMap(([move, badge]) => (known.has(move) && this.flag(badgeFlag(badge)) ? [move] : [])));
  }

  surfing(): boolean {
    return (this.avatarFlags() & PLAYER_AVATAR_FLAG_SURFING) !== 0;
  }

  onLand(): boolean {
    return (this.avatarFlags() & PLAYER_AVATAR_FLAG_ON_LAND) !== 0;
  }

  private avatarFlags(): number {
    return this.mem.global("gPlayerAvatar").field("flags").int();
  }

  strengthActive(): boolean {
    return this.flag(FLAG_SYS_USE_STRENGTH);
  }

  hasRunningShoes(): boolean {
    return this.flag(FLAG_SYS_B_DASH);
  }

  riding(): boolean {
    return (this.avatarFlags() & PLAYER_AVATAR_FLAG_BICYCLE) !== 0;
  }

  // No metatile of FireRed forbids a bicycle, so the cell under the player does not count.
  canChangeBicycle(): boolean {
    const onWater = (this.avatarFlags() & PLAYER_AVATAR_FLAG_ON_WATER) !== 0;
    return this.mem.global("gMapHeader").field("bikingAllowed").int() !== 0 && !this.flag(FLAG_SYS_ON_CYCLING_ROAD) && !onWater;
  }

  registeredItem(): number {
    return this.saveBlock1.field("registeredItem").int();
  }

  // The game keeps this flag between floors, and clears it at a warp outdoors, at Fly, Teleport, Dig, Escape Rope and a whiteout.
  flashActive(): boolean {
    return this.flag(FLAG_SYS_FLASH_ACTIVE);
  }

  flashUser(): number | null {
    return this.fieldMoveUser("FLASH", FLASH_BADGE);
  }

  flyUser(): number | null {
    return this.fieldMoveUser("FLY", FLY_BADGE);
  }

  // A Pokémon that fainted can use it: the party menu of the game does not test the HP.
  private fieldMoveUser(move: string, badge: number): number | null {
    if (!this.flag(badgeFlag(badge))) return null;
    const slot = this.party().findIndex((mon) => !mon.isEgg && mon.moves.some((known) => known.name === move));
    return slot < 0 ? null : slot;
  }

  flyDestinations(): FlyDestination[] {
    const region = this.flyData.regions.get(this.map().name);
    return this.flyData.destinations.filter((destination) => destination.region === region && this.flag(destination.flag));
  }

  flyMap(): { x: number; y: number; ready: boolean } | null {
    const fly = this.mem.global("sFlyMap");
    const cursor = this.mem.global("sMapCursor");
    if (fly.pointer() === 0 || cursor.pointer() === 0) return null;
    const at = cursor.deref();
    const ready = fly.deref().field("state").int() === FLY_MAP_INPUT_STATE && functionName(this.mem.symbols, at.field("inputHandler").pointer()) === "HandleRegionMapInput";
    return { x: at.field("x").int(), y: at.field("y").int(), ready };
  }

  flyLanding(): boolean {
    return functionName(this.mem.symbols, this.mem.global("gFieldCallback").pointer()) === "FieldCallback_FlyIntoMap";
  }

  flashBadgeMissing(): number | null {
    return !this.flag(badgeFlag(FLASH_BADGE)) && this.partyMoves().has("FLASH") ? FLASH_BADGE : null;
  }

  missingBadge(move: FieldMove): number | null {
    const badge = WALK_MOVE_BADGE.get(move);
    return badge !== undefined && !this.flag(badgeFlag(badge)) && this.partyMoves().has(move) ? badge : null;
  }

  private partyMoves(): Set<string> {
    return new Set(this.party().flatMap((mon) => (mon.isEgg ? [] : mon.moves.map((move) => move.name))));
  }

  // The game also sets this flag by itself, for an obstacle near a connection (SetHideObstacleFlag): only the script of the obstacle has it as the last talked object.
  obstacleRemovedBy(flag: number): Obstacle | null {
    const talked = this.mem.global("gSpecialVar_LastTalked").int();
    for (const template of this.eventList(this.mem.global("gMapHeader"), "objectEvents", "objectEventCount")) {
      if (template.field("kind").int() !== OBJ_KIND_NORMAL || template.field("flagId").int() !== flag || template.field("localId").int() !== talked) continue;
      const obstacle = OBSTACLES[this.graphicsNames.get(template.field("graphicsId").int()) ?? ""];
      if (obstacle) return { localId: talked, x: template.field("x").int(), y: template.field("y").int(), ...obstacle };
    }
    return null;
  }

  /** The grid with the cells of these fixed obstacles as blocked cells: a route, a target and the Atlas then see them as walls. */
  withObstacles(grid: MapGrid, obstacles: Obstacle[]): MapGrid {
    const kinds = [...grid.kinds];
    for (const { x, y } of obstacles) kinds[(y - grid.y0) * grid.width + (x - grid.x0)] = KIND.blocked;
    return { ...grid, kinds: kinds.join("") };
  }

  /** All map names, by group then number. */
  get allMapNames(): string[][] {
    return this.mapNames;
  }

  private location(): { group: number; num: number } {
    const location = this.saveBlock1.field("location");
    return { group: location.field("mapGroup").int(), num: location.field("mapNum").int() };
  }

  /**
   * The grid of the player's map, from RAM: it has a border of 7 cells with the edges of the
   * neighbor maps, and the cells that scripts changed. Null when not on the overworld.
   */
  grid(): MapGrid | null {
    if (this.context().mode !== "overworld") return null;
    const vmap = this.mem.global("VMap");
    const width = vmap.field("Xsize").int();
    const height = vmap.field("Ysize").int();
    const bytes = this.mem.bus.read(vmap.field("map").pointer(), width * height * 2);
    const { group, num } = this.location();
    return this.withDynamicDestination(this.buildGrid(group, num, this.mem.global("gMapHeader"), bytes, width, height, MAP_OFFSET));
  }

  private withDynamicDestination(grid: MapGrid): MapGrid {
    if (!grid.warps.some((w) => w.dynamic)) return grid;
    const destination = this.dynamicDestination();
    return destination ? { ...grid, warps: grid.warps.map((w) => (w.dynamic ? { ...w, ...destination, dynamic: "known" as const } : w)) } : grid;
  }

  private dynamicDestination(): Pick<Warp, "to" | "group" | "num" | "warpId" | "toKind"> | null {
    const data = this.saveBlock1.field("dynamicWarp");
    const group = data.field("mapGroup").int();
    const num = data.field("mapNum").int();
    if (!this.mapNames[group]?.[num]) return null;
    const warps = this.eventList(this.mapHeader(group, num), "warps", "warpCount");
    const id = data.field("warpId").int();
    const x = data.field("x").int();
    const y = data.field("y").int();
    // setdynamicwarp passes WARP_ID_NONE with the arrival cell; every Elevator floor in the ROM has its warp back on that cell.
    const warpId = id >= 0 && id < warps.length ? id : warps.findIndex((w) => w.field("x").int() === x && w.field("y").int() === y);
    return warpId < 0 ? null : { to: this.mapName(group, num), group, num, warpId, toKind: this.mapKind(group, num) };
  }

  /** The grid of any map, from ROM: no border, and as the map is before its scripts run. */
  gridOf(group: number, num: number): MapGrid | null {
    if (!this.mapNames[group]?.[num]) return null;
    const header = this.mapHeader(group, num);
    const layout = header.field("mapLayout").deref();
    const width = layout.field("width").int();
    const height = layout.field("height").int();
    const bytes = this.mem.bus.read(layout.field("map").pointer(), width * height * 2);
    return this.buildGrid(group, num, header, bytes, width, height, 0);
  }

  /** The PC metatiles inside the map, not in its border. */
  private pcCells(behaviors: number[], width: number, border: number, map: { width: number; height: number }): MapGrid["signs"] {
    return behaviors.flatMap((behavior, i) => {
      const x = (i % width) - border;
      const y = Math.floor(i / width) - border;
      const inMap = x >= 0 && y >= 0 && x < map.width && y < map.height;
      return behavior === MB_PC && inMap ? [{ x, y, kind: "sign" as const, playerFacing: "any" as const, pc: true as const }] : [];
    });
  }

  private buildGrid(group: number, num: number, header: Ref, bytes: Uint8Array, width: number, height: number, border: number): MapGrid {
    const layout = header.field("mapLayout").deref();
    const primary = this.attributes(layout.field("primaryTileset"), NUM_METATILES_IN_PRIMARY);
    const secondary = this.attributes(layout.field("secondaryTileset"), 1024 - NUM_METATILES_IN_PRIMARY);
    const surfable = this.mem.global("sBehaviorSurfable");
    const cave = layout.field("secondaryTileset").pointer() === this.mem.global("gTileset_Cave").addr;

    let kinds = "";
    const blocks: number[] = [];
    const behaviors: number[] = [];
    const behaviorNames: Record<number, string> = {};
    for (let i = 0; i < width * height; i++) {
      const block = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
      const metatile = block & 0x03ff;
      const attrs = metatile < NUM_METATILES_IN_PRIMARY ? primary[metatile] : secondary[metatile - NUM_METATILES_IN_PRIMARY];
      const behavior = (attrs ?? 0) & 0x1ff;
      behaviorNames[behavior] ??= this.behaviorNames.get(behavior) ?? `0x${behavior.toString(16)}`;
      blocks.push(block);
      behaviors.push(behavior);
      // Ledge metatiles have the collision bit set; the game checks the jump before the collision.
      kinds +=
        MB_JUMP[behavior] ??
        (cave && PASSAGE_ROCK_METATILES.has(metatile) ? PASSAGE_ROCK
        : block === 0x03ff || block & 0x0c00 ? KIND.blocked
        : MB_WALL[behavior] ? MB_WALL[behavior]
        : MB_SPIN[behavior] ? MB_SPIN[behavior]
        : behavior === MB_STOP_SPINNING ? STOP
        : behavior === MB_STRENGTH_BUTTON ? SWITCH
        : behavior < surfable.length && surfable.at(behavior).int() & 1 ? surfableKind(attrs ?? 0, behavior, block >> ELEVATION_SHIFT)
        : behavior === MB_TALL_GRASS ? KIND.grass
        : KIND.open);
    }

    const connectionsRef = header.field("connections");
    const connections: MapGrid["connections"] = [];
    if (connectionsRef.pointer() !== 0) {
      const list = connectionsRef.deref();
      for (let i = 0; i < list.field("count").int(); i++) {
        const c = list.field("connections").at(i);
        const toGroup = c.field("mapGroup").int();
        const toNum = c.field("mapNum").int();
        const direction = CONNECTION_SIDES[c.field("direction").int()];
        if (!direction) continue;
        connections.push({
          direction,
          offset: c.field("offset").int() | 0,
          map: this.mapName(toGroup, toNum),
          group: toGroup,
          num: toNum,
        });
      }
    }

    return {
      key: `${group}.${num}`,
      group,
      num,
      name: this.mapName(group, num),
      x0: -border,
      y0: -border,
      width,
      height,
      mapWidth: layout.field("width").int(),
      mapHeight: layout.field("height").int(),
      outside: this.mapKind(group, num) === "outdoor",
      cave: header.field("cave").int() !== 0,
      allowsRunning: header.field("allowRunning").int() !== 0,
      allowsBiking: header.field("bikingAllowed").int() !== 0,
      kinds,
      blocks,
      behaviors,
      behaviorNames,
      warps: this.eventList(header, "warps", "warpCount").map((w) => {
        const x = w.field("x").int();
        const y = w.field("y").int();
        const gx = x + border;
        const gy = y + border;
        const inside = gx >= 0 && gy >= 0 && gx < width && gy < height;
        const behavior = inside ? behaviorNames[behaviors[gy * width + gx]] : "?";
        const toGroup = w.field("mapGroup").int();
        const toNum = w.field("mapNum").int();
        const warp = { x, y, to: this.mapName(toGroup, toNum), group: toGroup, num: toNum, warpId: w.field("warpId").int(), behavior, toKind: this.mapKind(toGroup, toNum) };
        if (toGroup === MAP_DYNAMIC && toNum === MAP_DYNAMIC) return { ...warp, dynamic: "unknown" as const, ...warpHow(x, y, behavior) };
        return { ...warp, ...warpHow(x, y, behavior) };
      }),
      connections,
      signs: [
        ...this.eventList(header, "bgEvents", "bgEventCount").map((e) => {
          const kind = e.field("kind").int();
          const at = { x: e.field("x").int(), y: e.field("y").int() };
          return kind === BG_EVENT_HIDDEN_ITEM ? { ...at, kind: "hidden-item" as const } : { ...at, kind: "sign" as const, playerFacing: SIGN_PLAYER_FACING[kind] ?? "any" };
        }),
        ...this.pcCells(behaviors, width, border, { width: layout.field("width").int(), height: layout.field("height").int() }),
      ],
      triggers: this.eventList(header, "coordEvents", "coordEventCount").map((e) => ({
        x: e.field("x").int(),
        y: e.field("y").int(),
        variable: e.field("trigger").int(),
        value: e.field("index").int() & 0xff,
        weather: e.field("script").pointer() === 0,
      })),
    };
  }

  safariZone(): SafariZone | null {
    if (!this.flag(FLAG_SYS_SAFARI_MODE)) return null;
    return { steps: this.mem.global("gSafariZoneStepCounter").int(), balls: this.mem.global("gNumSafariBalls").int() };
  }

  repelActive(): boolean {
    return this.varGet(VAR_REPEL_STEP_COUNT) !== 0;
  }

  /** The values now of the flags and vars that the map scripts of `map` read (MAP_SCRIPT_VALUES), as one text. It is empty for a map with none. */
  mapScriptKey(map: string): string {
    return (MAP_SCRIPT_VALUES[map] ?? []).map((v) => ("flag" in v ? Number(this.flag(v.flag)) : this.varGet(v.var))).join(" ");
  }

  /** Value of a script variable, as VarGet() returns it. Null for special variables. */
  private varGet(id: number): number | null {
    if (id < VARS_START) return id;
    if (id >= SPECIAL_VARS_START) return null;
    return this.saveBlock1.field("vars").at(id - VARS_START).int();
  }

  /** What moves or changes on the player's map: player, people, trainer sight, active triggers. */
  actors(grid: MapGrid): MapActors | null {
    if (this.context().mode !== "overworld") return null;
    return this.buildActors(grid, this.mem.global("gMapHeader"), true);
  }

  /** The obstacles of a map at their cells in the ROM: a frame after an edge crossing can have the live objects at old coordinates. */
  obstaclesOf(grid: MapGrid): Obstacle[] {
    return this.buildActors(grid, this.mapHeader(grid.group, grid.num), false).obstacles;
  }

  /** The same for any map, from the story state in the save: people at their start position. */
  actorsOf(grid: MapGrid): MapActors {
    const here = this.location();
    const isHere = this.context().mode === "overworld" && here.group === grid.group && here.num === grid.num;
    return this.buildActors(grid, this.mapHeader(grid.group, grid.num), isHere);
  }

  // A temporary flag belongs to the map of the player: another map uses the same flag ids, and the game clears them when the player arrives there.
  private hiddenBy(flag: number, onPlayerMap: boolean): boolean {
    return flag !== 0 && (!isTemporaryFlag(flag) || onPlayerMap) && this.flag(flag);
  }

  private buildActors(grid: MapGrid, header: Ref, readLive: boolean): MapActors {
    const objects = this.mem.global("gObjectEvents");
    const playerId = this.mem.global("gPlayerAvatar").field("objectEventId").int();
    const live = new Map<number, Ref>();
    const here = this.location();
    const onPlayerMap = here.group === grid.group && here.num === grid.num;
    let player: MapActors["player"] = null;
    for (let i = 0; i < (readLive ? objects.length : 0); i++) {
      const obj = objects.at(i);
      if (!obj.field("active").int()) continue;
      if (i === playerId) {
        const c = obj.field("currentCoords");
        player = { x: c.field("x").int() - MAP_OFFSET, y: c.field("y").int() - MAP_OFFSET, facing: obj.field("facingDirection").int() };
      } else {
        live.set(obj.field("localId").int(), obj);
      }
    }

    const kindAt = (x: number, y: number) => {
      const gx = x - grid.x0;
      const gy = y - grid.y0;
      return gx < 0 || gy < 0 || gx >= grid.width || gy >= grid.height ? "#" : grid.kinds[gy * grid.width + gx];
    };

    // The map lists every person; only those near the screen are loaded in gObjectEvents.
    const people: MapActors["people"] = [];
    const obstacles: Obstacle[] = [];
    for (const template of this.eventList(header, "objectEvents", "objectEventCount")) {
      if (template.field("kind").int() !== OBJ_KIND_NORMAL) continue;
      const localId = template.field("localId").int();
      const obj = live.get(localId);
      const hideFlag = template.field("flagId").int();
      if (!obj && this.hiddenBy(hideFlag, onPlayerMap)) continue;
      const normal = template.field("objUnion").field("normal");
      const x = obj ? obj.field("currentCoords").field("x").int() - MAP_OFFSET : template.field("x").int();
      const y = obj ? obj.field("currentCoords").field("y").int() - MAP_OFFSET : template.field("y").int();
      const facing = obj ? obj.field("facingDirection").int() : (FACING_OF_MOVEMENT[normal.field("movementType").int()] ?? 0);
      const rangeX = normal.field("movementRangeX").int();
      const rangeY = normal.field("movementRangeY").int();
      const graphicsId = (obj ?? template).field("graphicsId").int();
      const graphics = this.graphicsNames.get(graphicsId) ?? `#${graphicsId}`;
      const obstacle = OBSTACLES[graphics];
      if (obstacle) {
        obstacles.push({ localId, x, y, ...obstacle });
        continue;
      }
      const movement = normal.field("movementType").int();
      const stays = !WALKING_MOVEMENTS.some(([from, to]) => movement >= from && movement <= to);
      const person: MapActors["people"][number] = { localId, x, y, graphics, facing, loaded: obj !== undefined, stays };
      if (rangeX > 0 || rangeY > 0) {
        person.wander = { x: template.field("x").int() - rangeX, y: template.field("y").int() - rangeY, w: rangeX * 2 + 1, h: rangeY * 2 + 1 };
      }

      const trainerType = normal.field("trainerType").int();
      const script = template.field("script").pointer();
      // A trainer script starts with "trainerbattle" (0x5C); its trainer id is at byte 2.
      if (trainerType !== 0 && script !== 0 && this.mem.u8(script) === 0x5c) {
        const trainerId = this.mem.u8(script + 2) | (this.mem.u8(script + 3) << 8);
        const range = normal.field("trainerRange_berryTreeId").int();
        const defeated = this.flag(TRAINER_FLAGS_START + trainerId);
        const directions = trainerType === TRAINER_TYPE_NORMAL ? (facing ? [facing] : []) : [1, 2, 3, 4];
        const sight: [number, number][] = [];
        const onWater = kindAt(x, y) === KIND.water;
        const sees = (kind: string) => !isBlocked(kind) && (kind === KIND.water) === onWater;
        if (!defeated) {
          for (const dir of directions) {
            const [dx, dy] = DIRECTION_STEP[DIRECTION_OF_DIR[dir]];
            // The game stops the line at a cell the trainer cannot walk on.
            for (let i = 1; i <= range && sees(kindAt(x + dx * i, y + dy * i)); i++) sight.push([x + dx * i, y + dy * i]);
          }
        }
        person.trainer = { id: trainerId, defeated, range, allDirections: trainerType !== TRAINER_TYPE_NORMAL, sight };
      }
      people.push(person);
    }

    // As TryRunCoordEventScript: a trigger runs when its variable has its value (or always with variable 0).
    const triggers = grid.triggers.map((t) => {
      if (t.weather) return false;
      if (t.variable === 0) return true;
      const v = this.varGet(t.variable);
      return v === null ? null : (v & 0xff) === t.value;
    });
    const signs = this.eventList(header, "bgEvents", "bgEventCount").map((e) => {
      if (e.field("kind").int() !== BG_EVENT_HIDDEN_ITEM) return null;
      const raw = e.field("bgUnion").field("hiddenItem").int();
      return { found: this.flag(FLAG_HIDDEN_ITEMS_START + ((raw >>> 16) & 0xff)) };
    });
    return { player, people, obstacles, triggers, signs };
  }
}

function badgeFlag(badge: number): number {
  return FLAG_BADGE01_GET + badge - 1;
}

function warpHow(x: number, y: number, behavior: string): WarpHow {
  const push = PUSH_WARPS[behavior];
  if (push) return { how: "press", from: { x, y: push.from === "below" ? y + 1 : y }, direction: push.direction };
  if (behavior === "MB_CAVE_DOOR") return { how: "step", from: { x, y: y + 1 } };
  return STEP_WARPS.has(behavior) ? { how: "step" } : { how: "none" };
}
