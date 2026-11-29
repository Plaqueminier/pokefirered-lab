import type { ServerWebSocket } from "bun";
import type { ReplayView } from "./harness/pool";
import { BinaryKind, type GridSize, SCREEN_HEADER, GRID_SCREEN_INTERVAL_MS, SCREEN_INTERVAL_MS } from "./protocol";

export type ScreenSocket = Pick<ServerWebSocket<unknown>, "send" | "getBufferedAmount">;

/** `shown`: the page shows the shown Run (its Lab tab). */
type Follower = { runIds: Set<number>; size: GridSize; shown: boolean; sent: Map<number, { frame: number; at: number }> };

// About 4 screens. A page that reads slower than the screens come gets no new screen until it reads the old ones.
// Else its socket keeps minutes of old messages: each status comes late, and the Grid shows old cells.
export const MAX_BACKLOG_BYTES = 600_000;

export class ScreenFanout {
  readonly #followers = new Map<ScreenSocket, Follower>();
  #message: Uint8Array | null = null;

  add(ws: ScreenSocket): void {
    this.#followers.set(ws, { runIds: new Set(), size: 4, shown: true, sent: new Map() });
  }

  delete(ws: ScreenSocket): void {
    this.#followers.delete(ws);
  }

  follow(ws: ScreenSocket, runIds: readonly number[], size: GridSize, shown: boolean): void {
    const follower = this.#followers.get(ws);
    if (!follower) return;
    follower.runIds = new Set(runIds);
    follower.size = size;
    follower.shown = shown;
  }

  forget(id: number): void {
    for (const { sent } of this.#followers.values()) sent.delete(id);
  }

  send(now: number, shownId: number, screenOf: (id: number) => ReplayView | undefined): boolean {
    let shownSent = false;
    for (const [ws, { runIds, size, shown, sent }] of this.#followers) {
      const wanted = new Set(shown ? [shownId, ...runIds] : runIds);
      for (const id of sent.keys()) if (!wanted.has(id)) sent.delete(id);
      if (ws.getBufferedAmount() > MAX_BACKLOG_BYTES) continue;
      for (const id of wanted) {
        const source = screenOf(id);
        const last = sent.get(id);
        const interval = runIds.has(id) ? GRID_SCREEN_INTERVAL_MS[size] : SCREEN_INTERVAL_MS;
        if (!source?.screen || (last && (last.frame === source.frame || now - last.at < interval))) continue;
        sent.set(id, { frame: source.frame, at: now });
        ws.send(this.#pack(id, source.screen));
        if (id === shownId) shownSent = true;
      }
    }
    return shownSent;
  }

  // One buffer for all the sends: a send copies it.
  #pack(id: number, screen: Uint8Array): Uint8Array {
    this.#message ??= new Uint8Array(SCREEN_HEADER + screen.length);
    this.#message[0] = BinaryKind.Screen;
    new DataView(this.#message.buffer).setUint32(1, id, true);
    this.#message.set(screen, SCREEN_HEADER);
    return this.#message;
  }
}
