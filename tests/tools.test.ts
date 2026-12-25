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
const about = { copy: core.b64(new Uint8Array(16)), batch: 1, cluster: "devnet" as const };
const make = () => core.lockFiles(["one", "two", "three"].map((s) => new File([s], `${s}.csv`)), about);
test("a key file for the sample has no other key", async () => {
	const l = await make(), k = core.readKeys(core.pickKeys(l.root, l.keys, [0, 2]), l.root);
	assert.deepEqual(k.keys, { 0: l.keys[0], 2: l.keys[2] }); assert.throws(() => core.pickKeys(l.root, l.keys, [3]), /file 4/);
});
test("a key file opens its own files only", async () => {
	const l = await make(), b = await core.readBatch(l.file), got: string[] = [];
	for await (const { index, file } of core.openFiles(b, core.pickKeys(l.root, l.keys, [2, 0]))) got.push(`${index} ${file.name} ${await file.text()}`);
	assert.deepEqual(got, ["0 one.csv one", "2 three.csv three"]);
	await assert.rejects(core.openFiles(b, { ...core.pickKeys(l.root, l.keys, []), keys: { 0: l.keys[1] } }).next(), /key does not match/);
	await assert.rejects(core.openFiles(b, core.pickKeys("0".repeat(64), l.keys, [0])).next(), /different batch/);
});
const rules = { min: 10, max: 60, gap: 200, joints: true, frames: true, copies: true }, terms = { consent: true, exclusive: true, resale: false };
const brief: core.Brief = { task: "Fold a shirt", taskRules: [], rules, batchSize: 3, sampleSize: 2, price: "4.5", days: 7, reviewer: "", terms };
test("a batch must agree with its brief", async () => {
	const { manifest: m } = await make(), c: core.Copy = { claspero: "brief", v: 1, ...about, buyer: "", part: "", ...brief };
	assert.equal(core.batchError(m, c), null); assert.match(core.batchError(m, { ...c, copy: "x" })!, /order copy/);
	assert.match(core.batchError(m, { ...c, cluster: "mainnet" })!, /network/); assert.match(core.batchError(m, { ...c, batchSize: 25 })!, /3 files.*25/);
});
test("the amount due and the amount paid", () => {
	assert.equal(core.amountDue("4.5", 25), 112500000n); assert.equal(core.amountDue("free", 25), null); assert.throws(() => core.amountDue("4", 1.5));
	const p = { signature: "", from: "" }; assert.equal(core.finalTotal([{ ...p, amount: 5n, final: true }, { ...p, amount: 7n, final: false }]), 5n);
});
const wallet = async () => { const k = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]) as CryptoKeyPair, address = core.base58(new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey))); return async (s: string) => core.makeSig(address, new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, k.privateKey, core.utf8(s)))); };
const receipt = async (): Promise<core.Receipt> => ({ claspero: "receipt", v: 1, ...about, root: await core.sha256hex("r"), lock: "sig", date: "2026-12-25", decision: "accepted", sample: [0], failed: [], terms, files: [{ name: "one.csv", hash: await core.sha256hex("one") }] });
test("a receipt shows who signed it", async () => {
	const r = await receipt(), t = await core.receiptText(r), [a, b] = await Promise.all([wallet(), wallet()]), buyer = await a(t), operator = await b(t);
	assert.deepEqual(await core.signedBy(r), { buyer: false, operator: false, both: false });
	assert.deepEqual(await core.signedBy({ ...r, buyer, operator }), { buyer: true, operator: true, both: true });
	assert.deepEqual(await core.signedBy({ ...r, buyer, operator, decision: "rejected" }), { buyer: false, operator: false, both: false });
	assert.equal((await core.signedBy({ ...r, buyer, operator: buyer })).both, false);
});
test("a receipt finds an exact copy of a sold file", async () => {
	const r = await receipt(); assert.equal(await core.soldAs(r, new Blob(["one"])), "one.csv"); assert.equal(await core.soldAs(r, new Blob(["one "])), null);
});
test("a copy number shows which operator got the brief", async () => {
	const [a, b] = await Promise.all([core.newKeys(), core.newKeys()]);
	const { order: o } = await core.sealOrder(brief, "devnet", a.pub, [{ name: "A", key: a.pub, part: "" }, { name: "B", key: b.pub, part: "" }]);
	assert.equal(core.copyOwner(o, `{"copy":"${o.copies[1].copy}"}`)?.name, "B"); assert.equal(core.copyOwner(o, "no number"), null);
});
test("the payment list has a limit that you can raise", async (t) => {
	const to = core.base58(new Uint8Array(32).fill(3)), root = await core.sha256hex("r"), memo = core.payMemo(root), bal = (amount: string) => [{ mint: core.USDC, owner: to, uiTokenAmount: { amount } }];
	t.mock.method(globalThis, "fetch", async (_: string, init: RequestInit) => {
		const list = JSON.parse(init.body as string).method === "getSignaturesForAddress";
		return Response.json({ result: list ? Array.from({ length: 12 }, (_, i) => ({ signature: `s${i}`, err: null, memo: `[80] ${memo}`, confirmationStatus: "finalized" })) : { transaction: { message: { accountKeys: [{ pubkey: "buyer" }], instructions: [{ programId: core.MEMO, parsed: memo }] } }, meta: { err: null, preTokenBalances: [], postTokenBalances: bal("2") } } });
	});
	assert.equal((await core.payments(about, to, root)).length, 10); const all = await core.payments(about, to, root, 100);
	assert.equal(all.length, 12); assert.equal(core.finalTotal(all), 24n); assert.equal(all[0].signature, "s11");
});
