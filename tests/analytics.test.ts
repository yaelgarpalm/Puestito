import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeProps } from "../src/lib/analytics.ts";

test("la analítica descarta texto libre (posibles datos personales)", () => {
  const out = sanitizeProps({ method: "CODI", seconds: 7, offline: true, email: "ana@example.com", name: "Ana", step: "stallName", phone: "5512345678" });
  assert.deepEqual(out, { method: "CODI", seconds: 7, offline: true, step: "stallName" });
});

test("descarta números no finitos y claves raras", () => {
  assert.deepEqual(sanitizeProps({ a: Number.NaN, "x-y": 1, ok: 2 }), { ok: 2 });
});
