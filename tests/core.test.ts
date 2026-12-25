import assert from "node:assert/strict";
import { test } from "node:test";
import { lockFiles, openEntry, readBatch, readKeys, refOf } from "../src/batch.ts";
import { newKeys, open, seal } from "../src/box.ts";
import { readCopy, sealOrder, type Brief } from "../src/brief.ts";
import { base58, b64, sha256hex, unb64, unbase58, utf8 } from "../src/bytes.ts";
import { draw } from "../src/draw.ts";
import { onCurve, paidIn, payMemo, payTx, units, USDC, usdc, usdcAccount, type ParsedTx } from "../src/pay.ts";
import { makeSig, readReceipt, receiptText, validSig, type Receipt } from "../src/receipt.ts";
import { lockTx, MEMO, memoOf, rootInMemo } from "../src/tx.ts";

const rules = { min: 10, max: 60, gap: 200, joints: true, frames: true, copies: true };
const brief: Brief = { task: "Fold a shirt", taskRules: ["The shirt is folded."], rules, batchSize: 25, sampleSize: 10, price: "4", days: 7, reviewer: "", terms: { consent: true, exclusive: true, resale: false } };
const about = { copy: b64(new Uint8Array(16)), batch: 1, cluster: "devnet" as const };

test("a sealed brief opens only with the key of its operator", async () => {
	const [buyer, a, b] = await Promise.all([newKeys(), newKeys(), newKeys()]);
	const { order, files } = await sealOrder(brief, "devnet", buyer.pub, [{ name: "A", key: a.pub, part: "Sleeves" }, { name: "B", key: b.pub, part: "Body" }]);
	const got = readCopy(await open(a, files[0].sealed));
	assert.equal(got.part, "Sleeves"); assert.equal(got.copy, order.copies[0].copy); assert.notEqual(order.copies[0].copy, order.copies[1].copy);
	await assert.rejects(open(b, files[0].sealed), /different key/);
	await assert.rejects(open(b, { ...files[0].sealed, to: b.pub }), /damaged/);
	await assert.rejects(sealOrder({ ...brief, sampleSize: 26 }, "devnet", buyer.pub, [{ name: "A", key: a.pub, part: "" }]), /sample size/);
	await assert.rejects(sealOrder(brief, "devnet", buyer.pub, [{ name: "A", key: "clasp1x", part: "" }]), /not valid/);
});
test("a batch opens with its keys and shows each change", async () => {
	const l = await lockFiles([new File(["one"], "a.csv"), new File(["two"], "b.csv")], about), r = await readBatch(l.file);
	assert.equal(r.root, l.root);
	assert.equal(await (await openEntry(r.manifest.files[1], r.data(1), l.keys[1])).text(), "two");
	await assert.rejects(openEntry(r.manifest.files[1], r.data(1), l.keys[0]), /key does not match/);
	await assert.rejects(openEntry(r.manifest.files[1], r.data(0), l.keys[1]), /encrypted file does not match/);
	const b = new Uint8Array(await l.file.arrayBuffer()), at = b.length - 1; b[at] ^= 1; const x = await readBatch(new Blob([b]));
	await assert.rejects(openEntry(x.manifest.files[1], x.data(1), l.keys[1]), /encrypted file does not match/);
	await assert.rejects(readBatch(l.file.slice(0, at)), /not a valid/); await assert.rejects(readBatch(new Blob(["hello, this is not a batch"])), /not a valid/);
	assert.throws(() => readKeys({ claspero: "keys", v: 1, root: "0", keys: {} }, l.root), /different batch/);
	assert.notEqual(await refOf(about), await refOf({ ...about, batch: 2 }));
});
test("the draw is repeatable, has no repeats, and gives each file the same chance", async () => {
	const root = await sha256hex("x"), a = await draw("hash", root, 25, 10);
	assert.deepEqual(a, await draw("hash", root, 25, 10)); assert.equal(new Set(a).size, 10); assert.ok(a.every((i) => i >= 0 && i < 25));
	assert.equal((await draw("hash", root, 3, 10)).length, 3);
	const seen = new Array(25).fill(0); for (let i = 0; i < 4000; i++) for (const k of await draw(`h${i}`, root, 25, 10)) seen[k]++;
	assert.ok(seen.every((n) => Math.abs(n - 1600) < 160), seen.join());
});
test("a receipt needs the correct signature", async () => {
	const k = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]) as CryptoKeyPair, address = base58(new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey)));
	const r: Receipt = { claspero: "receipt", v: 1, cluster: "devnet", copy: about.copy, batch: 1, root: await sha256hex("r"), lock: "sig", date: "2026-12-25", decision: "accepted", sample: [0], failed: [], terms: brief.terms, files: [{ name: "a", hash: await sha256hex("a") }] };
	const s = makeSig(address, new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, k.privateKey, utf8(await receiptText(r)))));
	assert.equal(await validSig(s, await receiptText(readReceipt(r))), true);
	assert.equal(await validSig(s, await receiptText({ ...r, decision: "rejected" })), false);
	assert.equal(await validSig(s, await receiptText({ ...r, files: [{ name: "b", hash: r.files[0].hash }] })), false);
	assert.throws(() => readReceipt({ ...r, sample: [5] }), /not a valid/);
});
test("base58, base64 and the lock transaction", async () => {
	assert.equal(base58(new Uint8Array(32)), "1".repeat(32)); const m = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"; assert.equal(base58(unbase58(m)), m); assert.deepEqual(unb64(b64(utf8("a?>"))), utf8("a?>"));
	const root = await sha256hex("r"), t = lockTx(base58(new Uint8Array(32).fill(9)), await refOf(about), "1".repeat(32), root); assert.equal(t.length, 65 + 3 + 1 + 128 + 32 + 1 + 18 + 4 + 75);
	assert.equal(rootInMemo(`[75] ${memoOf(root)}`), root); assert.equal(rootInMemo("hello"), null);
});
test("a USDC payment counts only for its own batch and wallet", async () => {
	assert.equal(units("4.5"), 4500000n); assert.equal(units("0.0000001"), null); assert.equal(units("."), null); assert.equal(usdc(4500000n), "4.5"); assert.equal(usdc(60000000n), "60");
	const root = await sha256hex("r"), other = await sha256hex("o"), to = base58(new Uint8Array(32).fill(3)), from = base58(new Uint8Array(32).fill(4)), bal = (owner: string, amount: string, mint = USDC) => ({ mint, owner, uiTokenAmount: { amount } });
	const tx = (memos: string[], post = [bal(to, "7000000")], err: unknown = null): ParsedTx => ({ transaction: { message: { accountKeys: [{ pubkey: from }], instructions: memos.map((parsed) => ({ programId: MEMO, parsed })) } }, meta: { err, preTokenBalances: [bal(to, "1000000")], postTokenBalances: post } });
	assert.equal(paidIn(tx([payMemo(root)]), to, root), 6000000n);
	assert.equal(paidIn(tx([payMemo(root), payMemo(other)]), to, root), 0n); assert.equal(paidIn(tx([payMemo(other)]), to, root), 0n);
	assert.equal(paidIn(tx([payMemo(root)], [bal(from, "7000000")]), to, root), 0n); assert.equal(paidIn(tx([payMemo(root)], [bal(to, "7000000", MEMO)]), to, root), 0n); assert.equal(paidIn(tx([payMemo(root)], undefined, {}), to, root), 0n);
	await assert.rejects(payTx({ from, to: from, amount: 1n, ref: to, root, blockhash: from }), /own wallet/); await assert.rejects(payTx({ from, to, amount: 0n, ref: to, root, blockhash: from }), /above 0/);
});
