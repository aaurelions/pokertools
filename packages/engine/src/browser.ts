/**
 * Browser-compatible entry point for PokerEngine
 *
 * This file provides a browser-safe RNG using Web Crypto API
 * and re-exports all engine functionality for use in web applications.
 */

import { PokerEngine } from "./engine/poker-engine";
import type { TableConfig } from "@pokertools/types";

/**
 * Browser-compatible RNG using the Web Crypto API.
 *
 * Fail-closed, like `getSecureRandom()`: shuffling with `Math.random()` would
 * make decks predictable, so an environment without Web Crypto must supply an
 * explicit `randomProvider` instead of silently getting an insecure one.
 */
export function getBrowserRNG(): () => number {
  const webCrypto = (globalThis as { crypto?: Crypto }).crypto;
  if (webCrypto?.getRandomValues) {
    return () => {
      const buffer = new Uint32Array(1);
      webCrypto.getRandomValues(buffer);
      return buffer[0] / 0x100000000;
    };
  }

  throw new Error(
    "[PokerEngine Browser] Web Crypto API (crypto.getRandomValues) is not available. " +
      "Provide a randomProvider () => number in the table config."
  );
}

/**
 * Create a PokerEngine instance with browser-compatible RNG
 */
export function createBrowserEngine(config: TableConfig): PokerEngine {
  return new PokerEngine({
    ...config,
    randomProvider: getBrowserRNG(),
  });
}

// Re-export everything from main engine
export * from "./engine/poker-engine";
export * from "./actions/betting";
export * from "./actions/dealing";
export * from "./actions/management";
export * from "./actions/showdown-actions";
export * from "./actions/special";
export * from "./utils/view-masking";
export * from "./utils/serialization";
export * from "./utils/card-utils";
export * from "./history/exporter";
