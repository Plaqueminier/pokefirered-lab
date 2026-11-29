import { useEffect, useState } from "preact/hooks";
import type { LightEvent } from "../src/harness/record";
import type { PromptSource, ServerMessage, ShownEvent, ShownRun } from "../src/protocol";
import { runKey } from "./runs";

export type Span = { from: number; to: number };

/** The response of a GET, or an error with the text that the server gave. */
export async function fetched(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${await response.text()}`);
  return response;
}

// The call is the Model call picked by a click. Calls can share one frame, so the frame alone does not tell which one.
export type Cursor = { frame: number; call: number | null };

export type Moment = { cursor: Cursor | null; range: Span | null };

export type Readable<T> = { readonly value: T; subscribe(listener: (value: T) => void): () => void };

export class Store<T> implements Readable<T> {
  readonly #listeners = new Set<(value: T) => void>();
  #held = false;
  #missed = false;

  constructor(private current: T) {}

  get value(): T {
    return this.current;
  }

  set(next: T): void {
    if (next === this.current) return;
    this.current = next;
    if (this.#held) this.#missed = true;
    else for (const listener of this.#listeners) listener(next);
  }

  /** A hidden tab holds its Store: the value changes, but the tab draws only once when it shows again. */
  hold(held: boolean): void {
    this.#held = held;
    if (held || !this.#missed) return;
    this.#missed = false;
    for (const listener of this.#listeners) listener(this.current);
  }

  subscribe(listener: (value: T) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}

type Rgba = Uint8Array;

// Each Run and each replay has a new id: keep the last screens of a few, enough for a Grid of 9 and the shown Run.
const KEPT_SCREENS = 16;

export class ScreenFeed {
  readonly #latest = new Map<number, Rgba>();
  readonly #listeners = new Map<number, Set<(screen: Rgba) => void>>();

  put(runId: number, screen: Rgba): void {
    this.#latest.delete(runId);
    this.#latest.set(runId, screen);
    for (const old of this.#latest.keys()) {
      if (this.#latest.size <= KEPT_SCREENS) break;
      this.#latest.delete(old);
    }
    for (const listener of this.#listeners.get(runId) ?? []) listener(screen);
  }

  subscribe(runId: number, listener: (screen: Rgba) => void): () => void {
    const listeners = this.#listeners.get(runId) ?? new Set();
    this.#listeners.set(runId, listeners);
    listeners.add(listener);
    const last = this.#latest.get(runId);
    if (last) listener(last);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.#listeners.delete(runId);
    };
  }
}

/** Draws the component again at each change of the store. */
export function useStore<T>(store: Readable<T>): T {
  const [, setChanges] = useState(0);
  useEffect(() => store.subscribe(() => setChanges((n) => n + 1)), [store]);
  return store.value;
}

/** Draws the component again each `ms`: for a part that reads a value with no Store, as the clock of a Race. */
export function useRefresh(ms: number): void {
  const [, setTicks] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTicks((ticks) => ticks + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

function continues(before: readonly LightEvent[], after: readonly LightEvent[]): boolean {
  if (after.length < before.length) return false;
  const last = before.at(-1);
  if (!last) return true;
  const same = after[before.length - 1];
  return same.frame === last.frame && same.type === last.type && after[0].frame === before[0].frame;
}

// The one owner of the cursor, of the selected range and of the question "is this still the same Run?".
export class SharedCursor implements Readable<Moment> {
  readonly #moment = new Store<Moment>({ cursor: null, range: null });
  #run = "";
  #events: readonly LightEvent[] | null = null;

  get value(): Moment {
    return this.#moment.value;
  }

  subscribe(listener: (value: Moment) => void): () => void {
    return this.#moment.subscribe(listener);
  }

  pickCall(index: number, frame: number): void {
    this.#moment.set({ ...this.value, cursor: { frame, call: index } });
  }

  pickFrame(frame: number): void {
    this.#moment.set({ ...this.value, cursor: { frame, call: null } });
  }

  selectRange(range: Span): void {
    this.#moment.set({ ...this.value, range });
  }

  // Back to now, with the whole Run.
  clear(): void {
    if (this.value.cursor || this.value.range) this.#moment.set({ cursor: null, range: null });
  }

  // True when the shown Run is another one. The events and the cursor of the old Run are dropped.
  onStatus(shown: ShownRun): boolean {
    const key = runKey(shown);
    if (key === this.#run) return false;
    this.#run = key;
    this.#events = null;
    this.clear();
    return true;
  }

  // The events that came after the last call, or null when the events restarted: another Run, or a replay that starts again.
  onEvents(events: readonly LightEvent[]): readonly LightEvent[] | null {
    const before = this.#events;
    this.#events = events;
    if (before && continues(before, events)) return events.slice(before.length);
    this.clear();
    return null;
  }
}

export type EventsLoading = { received: number; total: number };

export type EventList = { prompts: PromptSource; events: readonly ShownEvent[] };

type Chunks = { kind: "loading"; loading: EventsLoading; prompts: PromptSource } | { kind: "done"; list: EventList; quiet: boolean };

/** Puts together the chunks of a list of events: the panels get a list only when all its chunks are here, so they never show a Run cut in two. */
export class EventChunks {
  #list: EventList = { prompts: null, events: [] };
  #quiet = false;

  receive(message: Extract<ServerMessage, { type: "events" | "events-added" }>): Chunks {
    if (message.type === "events") {
      this.#list = { prompts: message.prompts, events: message.events };
    } else {
      this.#list = { ...this.#list, events: [...this.#list.events.slice(0, message.from), ...message.events] };
    }
    this.#quiet ||= message.quiet ?? false;
    const received = this.#list.events.length;
    if (received < message.total) return { kind: "loading", loading: { received, total: message.total }, prompts: this.#list.prompts };
    const quiet = this.#quiet;
    this.#quiet = false;
    return { kind: "done", list: this.#list, quiet };
  }
}

export function callAt(calls: readonly { frame: number }[], cursor: Cursor | null): number | null {
  if (!cursor) return calls.length > 0 ? calls.length - 1 : null;
  if (cursor.call !== null) return cursor.call;
  const index = calls.findLastIndex((call) => call.frame <= cursor.frame);
  return index >= 0 ? index : null;
}
