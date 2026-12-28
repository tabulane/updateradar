import { strict as assert } from "node:assert";
import { test } from "node:test";
import { LicenseManager, type SecretStore } from "../license";

class MemoryStore implements SecretStore {
  private map = new Map<string, string>();
  async get(key: string): Promise<string | undefined> {
    return this.map.get(key);
  }
  async store(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.map.delete(key);
  }
}

function fakeFetch(status: number, payload: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;
}

test("successful verification grants Pro and stores state", async () => {
  const store = new MemoryStore();
  const manager = new LicenseManager(store, () => "product-123", fakeFetch(200, { success: true, uses: 1, purchase: {} }));
  const outcome = await manager.verify("KEY-1", true);
  assert.equal(outcome.ok, true);
  assert.equal(await manager.isPro(), true);
  assert.equal(await store.get("updateradar.licenseKey"), "KEY-1");
});

test("refunded purchase does not grant Pro even though success is true", async () => {
  const store = new MemoryStore();
  const manager = new LicenseManager(
    store,
    () => "product-123",
    fakeFetch(200, { success: true, purchase: { refunded: true } })
  );
  const outcome = await manager.verify("KEY-1", true);
  assert.equal(outcome.ok, false);
  assert.equal(await manager.isPro(), false);
});

test("invalid key returns the Gumroad message", async () => {
  const store = new MemoryStore();
  const manager = new LicenseManager(
    store,
    () => "product-123",
    fakeFetch(404, { success: false, message: "That license does not exist for the provided product." })
  );
  const outcome = await manager.verify("BAD", true);
  assert.equal(outcome.ok, false);
  if (!outcome.ok) assert.match(outcome.reason, /does not exist/);
});

test("missing product_id fails before any network call", async () => {
  const store = new MemoryStore();
  let called = false;
  const manager = new LicenseManager(store, () => "", (async () => {
    called = true;
    throw new Error("should not be called");
  }) as typeof fetch);
  const outcome = await manager.verify("KEY-1", true);
  assert.equal(outcome.ok, false);
  assert.equal(called, false);
});

test("all-access product id also grants Pro", async () => {
  const store = new MemoryStore();
  const manager = new LicenseManager(
    store,
    () => "",
    fakeFetch(200, { success: true, uses: 1, purchase: {} }),
    () => "all-access-id"
  );
  const outcome = await manager.verify("KEY-ALT", true);
  assert.equal(outcome.ok, true);
  assert.equal(await manager.isPro(), true);
});
