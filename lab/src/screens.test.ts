import { describe, expect, test } from "bun:test";
import { fake } from "./harness/fakes";
import { MAX_BACKLOG_BYTES, ScreenFanout, type ScreenSocket } from "./screens";

const SHOWN = 0;

function page(backlog: { bytes: number }): { ws: ScreenSocket; ids: number[] } {
  const ids: number[] = [];
  const ws = fake<ScreenSocket>({
    send: (message: Uint8Array) => {
      ids.push(new DataView(message.buffer).getUint32(1, true));
      return message.length;
    },
    getBufferedAmount: () => backlog.bytes,
  });
  return { ws, ids };
}

const screenOf = (frame: number) => () => ({ frame, screen: new Uint8Array(4) });

describe("the screens that a page gets", () => {
  test("a page with old messages in its socket gets no new screen until it reads them", () => {
    const fanout = new ScreenFanout();
    const backlog = { bytes: MAX_BACKLOG_BYTES + 1 };
    const { ws, ids } = page(backlog);
    fanout.add(ws);
    fanout.follow(ws, [1, 2], 4, true);
    fanout.send(0, SHOWN, screenOf(1));
    expect(ids).toEqual([]);
    backlog.bytes = 0;
    fanout.send(100, SHOWN, screenOf(2));
    expect(ids).toEqual([SHOWN, 1, 2]);
  });

  test("a Grid cell gets fewer screens than the Lab tab", () => {
    const fanout = new ScreenFanout();
    const { ws, ids } = page({ bytes: 0 });
    fanout.add(ws);
    fanout.follow(ws, [1], 4, true);
    fanout.send(0, SHOWN, screenOf(1));
    fanout.send(20, SHOWN, screenOf(2));
    expect(ids).toEqual([SHOWN, 1, SHOWN]);
    fanout.send(50, SHOWN, screenOf(3));
    expect(ids).toEqual([SHOWN, 1, SHOWN, SHOWN, 1]);
  });

  test("a page that does not show its Lab tab gets the screens of its Grid cells only", () => {
    const fanout = new ScreenFanout();
    const { ws, ids } = page({ bytes: 0 });
    fanout.add(ws);
    fanout.follow(ws, [1, 2], 4, false);
    fanout.send(0, SHOWN, screenOf(1));
    expect(ids).toEqual([1, 2]);
  });
});
