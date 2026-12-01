import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createPrismaClient } from "../../src/utils/prisma-client.js";
import {
  IdempotencyConflictError,
  IdempotencyInProgressError,
  IdempotencyManager,
} from "../../src/services/idempotency-manager.js";

const prisma = createPrismaClient();
const manager = new IdempotencyManager(prisma);
let userId: string;
const scope = `idem_test_${randomUUID()}`;

beforeAll(async () => {
  const suffix = randomUUID();
  const user = await prisma.user.create({
    data: {
      username: `idem_${suffix}`,
      address: `0x${suffix.replace(/-/g, "").padEnd(40, "0").slice(0, 40)}`,
    },
  });
  userId = user.id;
});

afterAll(async () => {
  await prisma.idempotencyRecord.deleteMany({ where: { scope } });
  await prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
  await prisma.$disconnect();
});

describe("IdempotencyManager", () => {
  const requestHash = manager.hash({ amount: 100 });

  it("lets a retry with the same key run again after a failed attempt", async () => {
    const key = randomUUID();
    await expect(
      manager.run({
        key,
        scope,
        userId,
        requestHash,
        handler: async () => {
          throw new Error("transient");
        },
      })
    ).rejects.toThrow("transient");

    let calls = 0;
    const retried = await manager.run({
      key,
      scope,
      userId,
      requestHash,
      handler: async () => {
        calls++;
        return { ok: true };
      },
    });
    expect(retried).toEqual({ replayed: false, response: { ok: true } });
    expect(calls).toBe(1);

    // Once completed, the stored response is replayed without re-running.
    const replay = await manager.run({
      key,
      scope,
      userId,
      requestHash,
      handler: async () => {
        calls++;
        return { ok: false };
      },
    });
    expect(replay).toEqual({ replayed: true, response: { ok: true } });
    expect(calls).toBe(1);
  });

  it("still rejects a failed key reused for a different request", async () => {
    const key = randomUUID();
    await expect(
      manager.run({
        key,
        scope,
        userId,
        requestHash,
        handler: async () => {
          throw new Error("boom");
        },
      })
    ).rejects.toThrow("boom");
    await expect(
      manager.run({
        key,
        scope,
        userId,
        requestHash: manager.hash({ amount: 999 }),
        handler: async () => ({ ok: true }),
      })
    ).rejects.toBeInstanceOf(IdempotencyConflictError);
  });

  it("allows exactly one concurrent retry to reclaim a failed key", async () => {
    const key = randomUUID();
    await expect(
      manager.run({
        key,
        scope,
        userId,
        requestHash,
        handler: async () => {
          throw new Error("first");
        },
      })
    ).rejects.toThrow("first");

    let calls = 0;
    const attempt = () =>
      manager.run({
        key,
        scope,
        userId,
        requestHash,
        handler: async () => {
          calls++;
          await new Promise((resolve) => setTimeout(resolve, 50));
          return { ok: true };
        },
      });
    const results = await Promise.allSettled([attempt(), attempt(), attempt()]);
    expect(calls).toBe(1);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const rejected of results.filter((r) => r.status === "rejected")) {
      expect((rejected as PromiseRejectedResult).reason).toBeInstanceOf(IdempotencyInProgressError);
    }
  });

  it("keeps a live PROCESSING record in progress but reclaims an expired one", async () => {
    const key = randomUUID();
    await prisma.idempotencyRecord.create({
      data: { key, scope, userId, requestHash, expiresAt: new Date(Date.now() + 60_000) },
    });
    await expect(
      manager.run({ key, scope, userId, requestHash, handler: async () => ({ ok: true }) })
    ).rejects.toBeInstanceOf(IdempotencyInProgressError);

    await prisma.idempotencyRecord.update({
      where: { scope_key: { scope, key } },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });
    await expect(
      manager.run({ key, scope, userId, requestHash, handler: async () => ({ ok: true }) })
    ).resolves.toEqual({ replayed: false, response: { ok: true } });
  });
});
