import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SeatObservation } from "@pokertools/types";
import { PokerSocket } from "../src/socket";
import { PokerSDKError } from "../src/types";
import { PokerHttpTransport } from "../src/transport";

// Mock WebSocket
class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;

  url: string;
  protocols?: string | string[];
  readyState: number = MockWebSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;

  send = vi.fn();
  close = vi.fn((code = 1000, reason = "") => {
    this.readyState = MockWebSocket.CLOSED;
    if (this.onclose) {
      this.onclose({ code, reason });
    }
  });

  constructor(url: string, protocols?: string | string[]) {
    this.url = url;
    this.protocols = protocols;

    // Simulate connection based on URL
    setTimeout(() => {
      if (this.url.includes("fail")) {
        this.readyState = MockWebSocket.CLOSED;
        if (this.onerror) {
          this.onerror(new Event("error"));
        }
        if (this.onclose) {
          this.onclose({ code: 1006, reason: "Connection failed" });
        }
      } else {
        this.readyState = MockWebSocket.OPEN;
        if (this.onopen) this.onopen();
      }
    }, 0);
  }
}

function makeWireState(version = 1, handId = "hand-1") {
  return {
    config: { smallBlind: 5, bigBlind: 10, maxPlayers: 2 },
    players: [null, null],
    maxPlayers: 2,
    handNumber: 1,
    buttonSeat: null,
    bigBlindSeat: null,
    deck: [],
    board: [],
    street: "PREFLOP",
    pots: [],
    currentBets: {},
    minRaise: 10,
    lastRaiseAmount: 0,
    actionTo: null,
    lastAggressorSeat: null,
    activePlayers: [],
    winners: null,
    rakeThisHand: 0,
    smallBlind: 5,
    bigBlind: 10,
    ante: 0,
    blindLevel: 0,
    timeBanks: {},
    timeBankActiveSeat: null,
    actionHistory: [],
    timestamp: 1700000000000,
    handId,
    viewingPlayerId: null,
    version,
  };
}

function makeObservation(overrides: Partial<SeatObservation> = {}): SeatObservation {
  const { state, ...rest } = overrides;
  const observation = {
    tableId: "table-1",
    handId: "hand-1",
    turnId: "turn-1",
    version: 1,
    eventSeq: 1,
    legalActions: [],
    ...rest,
  };
  // The seat observation schema requires the state projection to carry the
  // same hand identity and version as the observation envelope. Derive the
  // state from the resolved observation args so fixtures stay consistent.
  return {
    ...observation,
    state: state ?? makeWireState(observation.version, observation.handId),
  } as SeatObservation;
}

function observationFrame(observation: SeatObservation, requestId?: string) {
  return JSON.stringify({
    type: "OBSERVATION",
    tableId: observation.tableId,
    observation,
    timestamp: Date.now(),
    ...(requestId ? { requestId } : {}),
  });
}

interface SocketInternals {
  ws: MockWebSocket | null;
}
const wsOf = (s: PokerSocket) => (s as unknown as SocketInternals).ws!;
const lastJoinRequestId = (ws: MockWebSocket): string => {
  const joins = ws.send.mock.calls
    .map((c) => JSON.parse(c[0] as string) as { type: string; requestId?: string })
    .filter((m) => m.type === "JOIN");
  return joins[joins.length - 1].requestId!;
};
const errorFrame = (requestId: string, code: string, message: string) =>
  JSON.stringify({ type: "ERROR", code, message, requestId });

describe("PokerSocket regressions", () => {
  let socket: PokerSocket;

  beforeEach(() => {
    socket = new PokerSocket({
      url: "ws://test.com",
      token: "test-token",
      WebSocket: MockWebSocket as unknown as typeof WebSocket,
      reconnectAttempts: 1,
      reconnectDelay: 10,
      heartbeatInterval: 50,
    });
  });

  afterEach(() => {
    socket.disconnect();
    vi.useRealTimers();
  });

  it("rejects a join with the server error code and forgets the table", async () => {
    await socket.connect();
    const ws = wsOf(socket);
    const join = socket.join("table-1");
    ws.onmessage?.({
      data: errorFrame(lastJoinRequestId(ws), "JOIN_NOT_AUTHORIZED", "Not allowed"),
    });
    await expect(join).rejects.toMatchObject({
      code: "JOIN_NOT_AUTHORIZED",
      message: "Not allowed",
    });
    expect(socket.getJoinedTables()).toEqual([]);
  });

  it("resolves all concurrent joins for a table with one observation", async () => {
    await socket.connect();
    const ws = wsOf(socket);
    const first = socket.join("table-1");
    const second = socket.join("table-1");
    const observation = makeObservation();
    ws.onmessage?.({ data: observationFrame(observation) });
    await expect(first).resolves.toEqual(observation);
    await expect(second).resolves.toEqual(observation);
  });

  it("rejects only the failing concurrent join", async () => {
    await socket.connect();
    const ws = wsOf(socket);
    const first = socket.join("table-1");
    const firstId = lastJoinRequestId(ws);
    const second = socket.join("table-1");
    ws.onmessage?.({ data: errorFrame(firstId, "TABLE_NOT_FOUND", "nope") });
    await expect(first).rejects.toMatchObject({ code: "TABLE_NOT_FOUND" });
    const observation = makeObservation();
    ws.onmessage?.({ data: observationFrame(observation) });
    await expect(second).resolves.toEqual(observation);
  });

  it("closes the socket and reconnects when a heartbeat ping fails", async () => {
    vi.useFakeTimers();
    const onDisconnect = vi.fn();
    const onReconnect = vi.fn();
    socket.on("disconnect", onDisconnect);
    socket.on("reconnect", onReconnect);
    const connecting = socket.connect();
    await vi.advanceTimersByTimeAsync(1);
    await connecting;
    const ws = wsOf(socket);

    // Heartbeat ping goes unanswered: ping timeout is 5s
    await vi.advanceTimersByTimeAsync(50);
    await vi.advanceTimersByTimeAsync(5000);

    expect(ws.close).toHaveBeenCalledWith(4000, "heartbeat timeout");
    expect(onDisconnect).toHaveBeenCalledWith("heartbeat timeout");
    expect(onReconnect).toHaveBeenCalledWith(1);
  });

  it("emits a terminal disconnect when reconnect attempts are exhausted", async () => {
    vi.useFakeTimers();
    const failing = new PokerSocket({
      url: "ws://fail.com",
      token: "t",
      WebSocket: MockWebSocket as unknown as typeof WebSocket,
      reconnectAttempts: 1,
      reconnectDelay: 10,
    });
    const onDisconnect = vi.fn();
    const onReconnect = vi.fn();
    failing.on("disconnect", onDisconnect);
    failing.on("reconnect", onReconnect);

    const first = failing.connect().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(1);
    await first;
    await vi.advanceTimersByTimeAsync(100);

    expect(onReconnect).toHaveBeenCalledTimes(1);
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    expect(onDisconnect).toHaveBeenCalledWith("Reconnect attempts exhausted");
    failing.disconnect();
  });

  it("leave() while disconnected removes the table so it is not re-joined", async () => {
    await socket.connect();
    const join = socket.join("table-1");
    wsOf(socket).onmessage?.({ data: observationFrame(makeObservation()) });
    await join;
    expect(socket.getJoinedTables()).toEqual(["table-1"]);

    wsOf(socket).close(1006, "lost");
    expect(socket.isConnected()).toBe(false);
    socket.leave("table-1");

    expect(socket.getJoinedTables()).toEqual([]);
    expect(socket.getCachedObservation("table-1")).toBeUndefined();
  });
});

describe("PokerHttpTransport error normalization", () => {
  const make = (fetchFn: typeof fetch) =>
    new PokerHttpTransport({
      baseUrl: "https://example.com",
      fetch: fetchFn,
      retry: { count: 2, delay: 1 },
      timeout: 100,
    } as ConstructorParameters<typeof PokerHttpTransport>[0]);

  it("wraps network TypeError as REQUEST_FAILED, preserves cause, and still retries", async () => {
    const cause = new TypeError("fetch failed");
    const fetchFn = vi.fn().mockRejectedValue(cause);
    const err = await make(fetchFn as unknown as typeof fetch)
      .request("GET", "/x")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PokerSDKError);
    expect((err as PokerSDKError).code).toBe("REQUEST_FAILED");
    expect((err as PokerSDKError).cause).toBe(cause);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("wraps malformed JSON SyntaxError as REQUEST_FAILED", async () => {
    const fetchFn = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.reject(new SyntaxError("Unexpected token")),
    });
    const err = await make(fetchFn as unknown as typeof fetch)
      .request("GET", "/x")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PokerSDKError);
    expect((err as PokerSDKError).code).toBe("REQUEST_FAILED");
    expect((err as PokerSDKError).cause).toBeInstanceOf(SyntaxError);
  });
});
