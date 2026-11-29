import { describe, expect, it } from "vitest";

import { held } from "./held-promise";

/* Ported from the sibling app (CHAT_PARALLEL_LOADS). Its sameTurn / startedFor tests belong to CHAT_PARALLEL_REWRITE, which this app does not have. */
describe("held (CHAT_PARALLEL_LOADS)", () => {
  it("a rejection still reaches the later await", async () => {
    const started = held(Promise.reject(new Error("load failed")));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await expect(started).rejects.toThrow("load failed");
  });

  it("a value comes back unchanged", async () => {
    await expect(held(Promise.resolve("block"))).resolves.toBe("block");
  });

  it("a held read never awaited (a turn that stopped first) raises no unhandled rejection", async () => {
    held(Promise.reject(new Error("never awaited")));
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
});
