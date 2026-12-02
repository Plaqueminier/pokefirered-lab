import { describe, expect, test } from "bun:test";
import { withoutUnclonable } from "./worker";

describe("a post of the Run worker that Bun cannot clone", () => {
  test("a function or a symbol leaves the copy, and each path names the value and its kind", () => {
    const message = { type: "events", events: [{ type: "map", frame: 1, map: "Route23" }, { type: "odd", frame: 2, read: () => 1, inside: { mark: Symbol("s"), kept: 3 } }] };
    const { copy, dropped } = withoutUnclonable(message);
    expect(() => structuredClone(copy)).not.toThrow();
    expect(copy).toEqual({ type: "events", events: [{ type: "map", frame: 1, map: "Route23" }, { type: "odd", frame: 2, inside: { kept: 3 } }] });
    expect(dropped).toEqual(["message.events[1].read (function)", "message.events[1].inside.mark (symbol)"]);
  });

  test("an object with an arrow function as a property loses only this property, and a screen keeps its bytes", () => {
    const screen = new Uint8Array([1, 2, 3]);
    const view = new (class {
      frame = 4;
      read = () => 1;
    })();
    const { copy, dropped } = withoutUnclonable({ type: "screen", screen, view });
    expect(copy).toEqual({ type: "screen", screen, view: { frame: 4 } });
    expect(dropped).toEqual(["message.view.read (function)"]);
  });

  test("a value that fails the clone with no bad part, as a Promise, is named by its kind", () => {
    const { copy, dropped } = withoutUnclonable({ type: "state", party: [{ hp: 3 }], answer: Promise.resolve(1) });
    expect(() => structuredClone(copy)).not.toThrow();
    expect(copy).toEqual({ type: "state", party: [{ hp: 3 }], answer: undefined });
    expect(dropped).toEqual(["message.answer ([object Promise])"]);
  });

  test("a function in a list becomes undefined, a Map that holds a function leaves the copy, and a cycle stops", () => {
    const loop: { next?: unknown; read: () => number } = { read: () => 1 };
    loop.next = loop;
    const { copy, dropped } = withoutUnclonable({ steps: [1, () => 2], seen: new Map([["a", () => 3]]), loop });
    expect(() => structuredClone(copy)).not.toThrow();
    expect(copy).toEqual({ steps: [1, undefined], seen: undefined, loop: { next: undefined } });
    expect(dropped).toEqual(["message.steps[1] (function)", "message.seen ([object Map])", "message.loop.read (function)", "message.loop.next (cycle)"]);
  });

  test("the parts of a message that clone stay the same objects", () => {
    const party = [{ species: "LAPRAS", hp: 269 }];
    const { copy } = withoutUnclonable({ type: "state", party, read: () => 1 });
    expect((copy as { party: unknown }).party).toBe(party);
  });
});
