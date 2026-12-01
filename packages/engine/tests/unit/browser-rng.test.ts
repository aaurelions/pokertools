import { getBrowserRNG } from "../../src/browser";

describe("getBrowserRNG", () => {
  const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, "crypto");

  afterEach(() => {
    if (originalCrypto) Object.defineProperty(globalThis, "crypto", originalCrypto);
  });

  it("returns values in [0, 1) backed by Web Crypto", () => {
    const rng = getBrowserRNG();
    for (let i = 0; i < 1000; i++) {
      const value = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("fails closed instead of falling back to Math.random", () => {
    Object.defineProperty(globalThis, "crypto", { value: undefined, configurable: true });
    expect(() => getBrowserRNG()).toThrow(/randomProvider/);
  });
});
