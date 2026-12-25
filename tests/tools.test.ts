import assert from "node:assert/strict";
import { test } from "node:test";
import * as core from "../src/index.ts";

test("the odds of a sample", () => {
	assert.ok(Math.abs(core.missChance(25, 5, 10) - 0.0565) < 1e-4);
	assert.equal(core.missChance(25, 0, 10), 1); assert.equal(core.missChance(25, 5, 21), 0); assert.equal(core.missChance(25, 5, 0), 1);
	assert.throws(() => core.missChance(25, 26, 1)); assert.throws(() => core.missChance(0, 0, 0)); assert.throws(() => core.missChance(25, 1.5, 1));
});
