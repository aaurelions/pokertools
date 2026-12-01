import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup, act } from "@testing-library/react";

const mocks = vi.hoisted(() => {
  const state = { connected: false, observations: [] as Array<(v: number) => void> };
  const joinMock = vi.fn(() => Promise.resolve(undefined));
  const leaveMock = vi.fn();
  const connectMock = vi.fn(() => Promise.resolve(undefined));
  const sockets: MockPokerSocket[] = [];
  const getObservationMock = vi.fn();

  class MockPokerSocket {
    listeners = new Map<string, Set<(...args: unknown[]) => void>>();
    static fromConfig = vi.fn(() => {
      const socket = new MockPokerSocket();
      sockets.push(socket);
      return socket;
    });
    on(event: string, listener: (...args: unknown[]) => void) {
      if (!this.listeners.has(event)) this.listeners.set(event, new Set());
      this.listeners.get(event)!.add(listener);
      return () => this.off(event, listener);
    }
    off(event: string, listener: (...args: unknown[]) => void) {
      this.listeners.get(event)?.delete(listener);
    }
    async connect() {
      await connectMock();
    }
    disconnect() {
      this.emit("disconnect", "Client disconnect");
    }
    isConnected() {
      return state.connected;
    }
    join = joinMock;
    leave = leaveMock;
    ping = vi.fn();
    emit(event: string, ...args: unknown[]) {
      for (const listener of [...(this.listeners.get(event) ?? [])]) listener(...args);
    }
  }

  class MockPokerClient {
    setToken = vi.fn();
    getObservation = getObservationMock;
    stand = vi.fn();
  }

  return {
    state,
    joinMock,
    leaveMock,
    connectMock,
    sockets,
    getObservationMock,
    MockPokerSocket,
    MockPokerClient,
  };
});

vi.mock("../src/socket", () => ({ PokerSocket: mocks.MockPokerSocket }));
vi.mock("../src/client", () => ({ PokerClient: mocks.MockPokerClient }));

import { PokerProvider, useConnection, useTable } from "../src/react";

const obs = (version: number) => ({
  tableId: "table-1",
  handId: "h1",
  turnId: "t1",
  version,
  eventSeq: version,
  state: { version, handId: "h1" },
  legalActions: [],
});

function Table({ id = "table-1", testId = "v" }: { id?: string; testId?: string }) {
  const { state } = useTable(id);
  return <div data-testid={testId}>{String((state as { version?: number } | null)?.version)}</div>;
}

const wrap = (children: React.ReactNode) => (
  <PokerProvider config={{ baseUrl: "http://api.test", token: "tok" }}>{children}</PokerProvider>
);

describe("React SDK regressions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.sockets.length = 0;
    mocks.state.connected = false;
    mocks.getObservationMock.mockImplementation(() => Promise.resolve(obs(1)));
  });
  afterEach(() => cleanup());

  it("joins when the socket connects after the hook has mounted", async () => {
    render(wrap(<Table />));
    await waitFor(() => expect(mocks.connectMock).toHaveBeenCalled());
    expect(mocks.joinMock).not.toHaveBeenCalled();

    mocks.state.connected = true;
    act(() => mocks.sockets[0].emit("connect"));
    expect(mocks.joinMock).toHaveBeenCalledWith("table-1");
  });

  it("removes its connect listener on unmount", async () => {
    const { unmount } = render(wrap(<Table />));
    await waitFor(() => expect(mocks.connectMock).toHaveBeenCalled());
    const socket = mocks.sockets[0];
    // The provider owns one "connect" listener; the hook adds a second.
    await waitFor(() => expect(socket.listeners.get("connect")?.size).toBe(2));
    unmount();
    expect(socket.listeners.get("connect")?.size).toBe(1);
  });

  it("ignores a slower REST response older than the applied WebSocket state", async () => {
    let resolveSlow: (v: unknown) => void = () => undefined;
    mocks.getObservationMock.mockImplementation(
      () => new Promise((resolve) => (resolveSlow = resolve))
    );
    render(wrap(<Table />));
    await waitFor(() => expect(mocks.sockets.length).toBe(1));
    await waitFor(() => expect(mocks.sockets[0].listeners.get("observation")?.size).toBe(1));

    act(() => mocks.sockets[0].emit("observation", "table-1", obs(5)));
    expect(screen.getByTestId("v").textContent).toBe("5");

    await act(async () => {
      resolveSlow(obs(3));
      await Promise.resolve();
    });
    expect(screen.getByTestId("v").textContent).toBe("5");
  });

  it("leaves a shared table only when the last consumer unmounts", async () => {
    mocks.state.connected = true;
    function Two({ showSecond }: { showSecond: boolean }) {
      return (
        <>
          <Table testId="a" />
          {showSecond && <Table testId="b" />}
        </>
      );
    }
    const { rerender, unmount } = render(wrap(<Two showSecond />));
    await waitFor(() => expect(mocks.joinMock).toHaveBeenCalled());

    rerender(wrap(<Two showSecond={false} />));
    expect(mocks.leaveMock).not.toHaveBeenCalled();

    unmount();
    expect(mocks.leaveMock).toHaveBeenCalledTimes(1);
    expect(mocks.leaveMock).toHaveBeenCalledWith("table-1");
  });

  it("leaves the reconnecting state when reconnect attempts are exhausted", async () => {
    function Status() {
      const { state } = useConnection();
      return <div data-testid="s">{state}</div>;
    }
    render(wrap(<Status />));
    await waitFor(() => expect(mocks.sockets.length).toBe(1));
    act(() => mocks.sockets[0].emit("reconnect", 1));
    await waitFor(() => expect(screen.getByTestId("s").textContent).toBe("reconnecting"));
    act(() => mocks.sockets[0].emit("disconnect", "Reconnect attempts exhausted"));
    expect(screen.getByTestId("s").textContent).toBe("disconnected");
  });
});
