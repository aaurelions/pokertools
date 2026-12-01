/**
 * React hooks for PokerTools SDK
 *
 * Provides React-friendly hooks for managing poker game state,
 * WebSocket connections, and authentication.
 */

import {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  createContext,
  useContext,
} from "react";
import type { ReactNode } from "react";
import type {
  PublicWireState,
  TournamentDetails,
  TournamentListItem,
  LegalActionFamily,
  SeatObservation,
} from "@pokertools/types";
import { PokerClient } from "../client";
import { PokerSocket } from "../socket";
import type { PokerSDKConfig, ConnectionState, UserProfile, UserBalances } from "../types";

// ============================================================================
// Context
// ============================================================================

interface PokerContextValue {
  client: PokerClient;
  socket: PokerSocket | null;
  isAuthenticated: boolean;
  connectionState: ConnectionState;
  connect: () => Promise<void>;
  disconnect: () => void;
}

const PokerContext = createContext<PokerContextValue | null>(null);

/**
 * Props for PokerProvider
 */
export interface PokerProviderProps {
  /** SDK configuration */
  config: PokerSDKConfig;
  /** Children to render */
  children: ReactNode;
  /** Auto-connect WebSocket when authenticated (default: true) */
  autoConnect?: boolean;
}

/**
 * PokerProvider - Context provider for PokerTools SDK
 *
 * @example
 * ```tsx
 * import { PokerProvider } from "@pokertools/sdk/react";
 *
 * function App() {
 *   return (
 *     <PokerProvider config={{ baseUrl: "https://api.poker.example.com", token }}>
 *       <Game />
 *     </PokerProvider>
 *   );
 * }
 * ```
 */
export function PokerProvider({ config, children, autoConnect = true }: PokerProviderProps) {
  const [connectionState, setConnectionState] = useState<ConnectionState>("disconnected");
  const clientRef = useRef<PokerClient | null>(null);
  const socketRef = useRef<PokerSocket | null>(null);
  const configRef = useRef(config);
  const connectPromiseRef = useRef<Promise<void> | null>(null);

  // Initialize client
  clientRef.current ??= new PokerClient(config);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  // Update token when config changes
  useEffect(() => {
    if (clientRef.current) {
      clientRef.current.setToken(config.token ?? null);
    }
  }, [config.token]);

  const ensureSocket = useCallback(() => {
    if (!socketRef.current) {
      socketRef.current = PokerSocket.fromConfig(configRef.current);
      socketRef.current.on("connect", () => setConnectionState("connected"));
      socketRef.current.on("disconnect", () => setConnectionState("disconnected"));
      socketRef.current.on("reconnect", () => setConnectionState("reconnecting"));
    }
    return socketRef.current;
  }, []);

  const connect = useCallback(async () => {
    if (!configRef.current.token) {
      throw new Error("Token required to connect");
    }
    if (connectPromiseRef.current) return connectPromiseRef.current;
    const socket = ensureSocket();
    setConnectionState("connecting");
    const pending = socket.connect().finally(() => {
      if (connectPromiseRef.current === pending) connectPromiseRef.current = null;
    });
    connectPromiseRef.current = pending;
    await pending;
  }, [ensureSocket]);

  // A socket authenticates once at construction. Replacing the token must
  // replace the socket too, including its cached private table state.
  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
      socketRef.current = null;
      connectPromiseRef.current = null;
    };
  }, [config.token]);

  // Auto-connect when a token is present, without recreating sockets for inline
  // config object identity changes.
  useEffect(() => {
    if (config.token && autoConnect) {
      void connect().catch(console.error);
    } else if (!config.token && socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
  }, [config.token, autoConnect, connect]);

  const disconnect = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.disconnect();
    }
  }, []);

  const value = useMemo(
    () => ({
      client: clientRef.current!,
      socket: socketRef.current,
      isAuthenticated: !!config.token,
      connectionState,
      connect,
      disconnect,
    }),
    [config.token, connectionState, connect, disconnect]
  );

  return <PokerContext.Provider value={value}>{children}</PokerContext.Provider>;
}

/**
 * Hook to access PokerTools context
 */
export function usePoker(): PokerContextValue {
  const context = useContext(PokerContext);
  if (!context) {
    throw new Error("usePoker must be used within a PokerProvider");
  }
  return context;
}

/**
 * Hook to get the PokerClient instance
 */
export function usePokerClient(): PokerClient {
  return usePoker().client;
}

/**
 * Hook to get the PokerSocket instance
 */
export function usePokerSocket(): PokerSocket | null {
  return usePoker().socket;
}

// ============================================================================
// Table Hook
// ============================================================================

// Number of mounted useTable consumers per (socket, tableId). The socket
// subscription is shared, so only the last consumer may leave the table.
const tableConsumers = new WeakMap<PokerSocket, Map<string, number>>();

function acquireTable(socket: PokerSocket, tableId: string): void {
  let counts = tableConsumers.get(socket);
  if (!counts) {
    counts = new Map();
    tableConsumers.set(socket, counts);
  }
  counts.set(tableId, (counts.get(tableId) ?? 0) + 1);
}

function releaseTable(socket: PokerSocket, tableId: string): boolean {
  const counts = tableConsumers.get(socket);
  const next = (counts?.get(tableId) ?? 0) - 1;
  if (next > 0) {
    counts?.set(tableId, next);
    return false;
  }
  counts?.delete(tableId);
  return true;
}

interface UseTableOptions {
  /** Polling interval for state updates (ms, default: disabled) */
  pollInterval?: number;
  /** Auto-join via WebSocket (default: true) */
  autoJoin?: boolean;
}

interface UseTableResult {
  /** Current canonical wire state (from the latest full observation) */
  state: PublicWireState | null;
  /** Authoritative observation for the acting seat, when available */
  observation: SeatObservation | null;
  /** Loading state */
  isLoading: boolean;
  /** Error if any */
  error: Error | null;
  /** Refresh the observation from server */
  refresh: () => Promise<void>;
  /** Fetch the authoritative legal-action observation */
  observe: () => Promise<SeatObservation>;
  /** Submit a server-issued legal action family */
  action: (family: LegalActionFamily, amount?: number) => Promise<void>;
  /** Leave the table */
  leave: () => Promise<void>;
}

/**
 * Hook to manage a poker table
 *
 * @example
 * ```tsx
 * function Table({ tableId }: { tableId: string }) {
 *   const { state, isLoading, error, action } = useTable(tableId);
 *
 *   if (isLoading) return <div>Loading...</div>;
 *   if (error) return <div>Error: {error.message}</div>;
 *   if (!state) return <div>Table not found</div>;
 *
 *   return (
 *     <div>
 *       <div>Pot: {state.pot}</div>
 *       <button onClick={() => action("FOLD")}>Fold</button>
 *       <button onClick={() => action("CALL")}>Call</button>
 *     </div>
 *   );
 * }
 * ```
 */
export function useTable(tableId: string, options: UseTableOptions = {}): UseTableResult {
  const { pollInterval, autoJoin = true } = options;
  const { client, socket } = usePoker();

  const [state, setState] = useState<PublicWireState | null>(null);
  const [observation, setObservation] = useState<SeatObservation | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const versionRef = useRef<number>(0);

  // Apply an observation unless a newer version was already applied, so a slow
  // REST/poll response cannot overwrite fresher WebSocket state.
  const applyObservation = useCallback((next: SeatObservation): boolean => {
    if (next.version < versionRef.current) return false;
    versionRef.current = next.version;
    setObservation(next);
    setState(next.state);
    return true;
  }, []);

  // A different table has an unrelated version sequence.
  useEffect(() => {
    versionRef.current = 0;
  }, [tableId]);

  // Fetch the latest canonical observation
  const refresh = useCallback(async () => {
    try {
      setIsLoading(true);
      const next = await client.getObservation(tableId);
      applyObservation(next);
      setError(null);
    } catch (err) {
      setError(err as Error);
    } finally {
      setIsLoading(false);
    }
  }, [client, tableId, applyObservation]);

  // Initial load
  useEffect(() => {
    void refresh();
  }, [refresh]);

  // WebSocket subscription: full observations only, never version-only stubs.
  useEffect(() => {
    if (!socket || !autoJoin) return;

    const handleObservation = (id: string, next: SeatObservation) => {
      if (id === tableId) {
        applyObservation(next);
        setIsLoading(false);
      }
    };

    const join = () => {
      void socket.join(tableId).catch(console.error);
    };

    socket.on("observation", handleObservation);
    // The socket may still be connecting when the hook mounts; join as soon as
    // it connects (and again after any reconnect).
    socket.on("connect", join);
    acquireTable(socket, tableId);

    if (socket.isConnected()) {
      join();
    }

    return () => {
      socket.off("observation", handleObservation);
      socket.off("connect", join);
      if (releaseTable(socket, tableId)) {
        socket.leave(tableId);
      }
    };
  }, [socket, tableId, autoJoin, applyObservation]);

  // Polling (if configured)
  useEffect(() => {
    if (!pollInterval) return;

    const interval = setInterval(() => {
      void client
        .getObservation(tableId)
        .then((next) => {
          applyObservation(next);
        })
        .catch(() => undefined);
    }, pollInterval);

    return () => clearInterval(interval);
  }, [client, tableId, pollInterval, applyObservation]);

  // Fetch the authoritative decision boundary for the acting seat
  const observe = useCallback(async () => {
    const next = await client.getObservation(tableId);
    applyObservation(next);
    return next;
  }, [client, tableId, applyObservation]);

  // Action helper: fetch a fresh observation and submit the matching
  // server-issued legal action. Never derives legality locally.
  const action = useCallback(
    async (family: LegalActionFamily, amount?: number) => {
      switch (family) {
        case "FOLD":
          await client.fold(tableId);
          break;
        case "CHECK":
          await client.check(tableId);
          break;
        case "CALL":
          await client.call(tableId);
          break;
        case "BET":
          await client.bet(tableId, amount);
          break;
        case "RAISE":
          await client.raise(tableId, amount);
          break;
        case "DEAL":
          await client.deal(tableId);
          break;
        case "SHOW":
          await client.show(tableId);
          break;
        case "MUCK":
          await client.muck(tableId);
          break;
        case "TIME_BANK":
          await client.timeBank(tableId);
          break;
        case "STAND":
          await client.stand(tableId);
          break;
        case "SIT_IN":
          await client.sitIn(tableId);
          break;
        default:
          throw new Error(`Unsupported action family: ${family as string}`);
      }
      await refresh();
    },
    [client, tableId, refresh]
  );

  // Leave table
  const leave = useCallback(async () => {
    await client.stand(tableId);
    if (socket) {
      socket.leave(tableId);
    }
  }, [client, socket, tableId]);

  return { state, observation, isLoading, error, refresh, observe, action, leave };
}

// ============================================================================
// User Hooks
// ============================================================================

interface UseUserResult {
  /** User profile */
  profile: UserProfile | null;
  /** User balances */
  balances: UserBalances | null;
  /** Loading state */
  isLoading: boolean;
  /** Error if any */
  error: Error | null;
  /** Refresh profile */
  refresh: () => Promise<void>;
}

/**
 * Hook to get current user profile and balances
 */
export function useUser(): UseUserResult {
  const { client, isAuthenticated } = usePoker();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setIsLoading(true);
      const data = await client.getProfile();
      setProfile(data);
      setError(null);
    } catch (err) {
      setError(err as Error);
    } finally {
      setIsLoading(false);
    }
  }, [client, isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated) {
      void refresh();
    } else {
      setProfile(null);
    }
  }, [isAuthenticated, refresh]);

  return {
    profile,
    balances: profile?.chipBalances ?? null,
    isLoading,
    error,
    refresh,
  };
}

// ============================================================================
// Tables List Hook
// ============================================================================

interface UseTablesResult {
  /** List of tables */
  tables: Awaited<ReturnType<PokerClient["getTables"]>>;
  /** Loading state */
  isLoading: boolean;
  /** Error if any */
  error: Error | null;
  /** Refresh tables list */
  refresh: () => Promise<void>;
}

/**
 * Hook to get list of active tables
 */
export function useTables(): UseTablesResult {
  const { client } = usePoker();
  const [tables, setTables] = useState<Awaited<ReturnType<PokerClient["getTables"]>>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await client.getTables();
      setTables(data);
      setError(null);
    } catch (err) {
      setError(err as Error);
    } finally {
      setIsLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { tables, isLoading, error, refresh };
}

// ============================================================================
// Tournament Hooks
// ============================================================================

interface UseTournamentsResult {
  /** Active and registering tournament lobbies */
  tournaments: TournamentListItem[];
  /** Loading state */
  isLoading: boolean;
  /** Error if any */
  error: Error | null;
  /** Refresh tournament list */
  refresh: () => Promise<void>;
}

/**
 * Hook to get active and registering tournaments.
 */
export function useTournaments(): UseTournamentsResult {
  const { client } = usePoker();
  const [tournaments, setTournaments] = useState<TournamentListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await client.getTournaments();
      setTournaments(data);
      setError(null);
    } catch (err) {
      setError(err as Error);
    } finally {
      setIsLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { tournaments, isLoading, error, refresh };
}

interface UseTournamentResult {
  /** Tournament lobby details */
  tournament: TournamentDetails | null;
  /** Loading state */
  isLoading: boolean;
  /** Error if any */
  error: Error | null;
  /** Refresh tournament details */
  refresh: () => Promise<void>;
}

/**
 * Hook to get a tournament lobby and its entries/tables.
 */
export function useTournament(tournamentId: string | null): UseTournamentResult {
  const { client } = usePoker();
  const [tournament, setTournament] = useState<TournamentDetails | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(tournamentId));
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async () => {
    if (!tournamentId) {
      setTournament(null);
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      const data = await client.getTournament(tournamentId);
      setTournament(data);
      setError(null);
    } catch (err) {
      setError(err as Error);
    } finally {
      setIsLoading(false);
    }
  }, [client, tournamentId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { tournament, isLoading, error, refresh };
}

// ============================================================================
// Connection Hook
// ============================================================================

/**
 * Hook to manage WebSocket connection
 */
export function useConnection() {
  const { socket, connectionState, connect, disconnect } = usePoker();

  const [latency, setLatency] = useState<number | null>(null);

  // Ping for latency measurement
  const ping = useCallback(async () => {
    if (!socket?.isConnected()) return null;
    try {
      const ms = await socket.ping();
      setLatency(ms);
      return ms;
    } catch {
      return null;
    }
  }, [socket]);

  return {
    state: connectionState,
    isConnected: connectionState === "connected",
    isConnecting: connectionState === "connecting",
    isReconnecting: connectionState === "reconnecting",
    latency,
    connect,
    disconnect,
    ping,
  };
}

// ============================================================================
// Export Types
// ============================================================================

export type {
  UseTableOptions,
  UseTableResult,
  UseUserResult,
  UseTablesResult,
  UseTournamentsResult,
  UseTournamentResult,
  PokerContextValue,
};
