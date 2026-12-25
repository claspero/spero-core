import assert from "node:assert/strict";
import { test } from "node:test";
import * as core from "../src/index.ts";

test("the odds of a sample", () => {
	assert.ok(Math.abs(core.missChance(25, 5, 10) - 0.0565) < 1e-4);
	assert.equal(core.missChance(25, 0, 10), 1); assert.equal(core.missChance(25, 5, 21), 0); assert.equal(core.missChance(25, 5, 0), 1);
	assert.throws(() => core.missChance(25, 26, 1)); assert.throws(() => core.missChance(0, 0, 0)); assert.throws(() => core.missChance(25, 1.5, 1));
});
test("the smallest sample for a chance", () => {
	const n = core.sampleFor(25, 5, 0.06); assert.equal(n, 10); assert.ok(core.missChance(25, 5, n - 1) > 0.06);
	assert.equal(core.sampleFor(25, 5, 0), 21); assert.equal(core.sampleFor(25, 5, 1), 0); assert.throws(() => core.sampleFor(25, 0, 0.1)); assert.throws(() => core.sampleFor(25, 5, NaN));
});
