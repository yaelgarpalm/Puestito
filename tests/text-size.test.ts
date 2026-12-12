import { test } from "node:test";
import assert from "node:assert/strict";
import { isTextSize, TEXT_SIZE_BOOT_SCRIPT, TEXT_SIZE_KEY } from "../src/lib/text-size.ts";

test("solo se aceptan los tamaños conocidos", () => {
  assert.ok(isTextSize("normal") && isTextSize("large") && isTextSize("xl"));
  assert.equal(isTextSize("huge"), false);
  assert.equal(isTextSize(null), false);
});

test("el script de arranque solo aplica valores válidos y no truena sin localStorage", () => {
  assert.match(TEXT_SIZE_BOOT_SCRIPT, new RegExp(TEXT_SIZE_KEY));
  assert.match(TEXT_SIZE_BOOT_SCRIPT, /^try\{/);
  assert.doesNotMatch(TEXT_SIZE_BOOT_SCRIPT, /innerHTML|eval/);
});
