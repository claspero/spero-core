import { refOf } from "./batch.ts";
import type { Cluster } from "./brief.ts";
import { base58, sha256, unbase58, utf8, type Bytes } from "./bytes.ts";
import { FULL, rpc } from "./solana.ts";
import { buildTx, MEMO, memoIx, SYSTEM } from "./tx.ts";
/** Circle's USDC on devnet: https://developers.circle.com/stablecoins/usdc-contract-addresses */
export const USDC = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", ATOKEN = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL", U64 = 2n ** 64n;
type Batch = { copy: string; batch: number; cluster: Cluster };

/** "4.5" becomes 4500000n. USDC has 6 decimals. */
export function units(s: string): bigint | null { const m = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(s.trim()); return m ? BigInt(m[1]) * 1000000n + BigInt((m[2] ?? "").padEnd(6, "0")) : null; }
export const usdc = (n: bigint) => `${n / 1000000n}${n % 1000000n ? `.${String(n % 1000000n).padStart(6, "0").replace(/0+$/, "")}` : ""}`;
export const payMemo = (root: string) => `claspero:pay:1:${root}`;
export const payRef = async (m: Batch) => base58(await sha256(utf8(`claspero pay ref v1 ${await refOf(m)}`)));

const P = 2n ** 255n - 19n, mod = (n: bigint) => ((n % P) + P) % P;
const pow = (b: bigint, e: bigint) => { let r = 1n; for (b = mod(b); e > 0n; e >>= 1n) { if (e & 1n) r = (r * b) % P; b = (b * b) % P; } return r; };
const D = mod(-121665n * pow(121666n, P - 2n));
/** A program address must not be a point on the ed25519 curve. */
export function onCurve(b: Bytes) {
	let y = 0n; for (let i = 31; i >= 0; i--) y = y * 256n + BigInt(i === 31 ? b[i] & 127 : b[i]);
	const x2 = mod((y * y - 1n) * pow(D * y * y + 1n, P - 2n)); return x2 === 0n || pow(x2, (P - 1n) / 2n) === 1n;
}
/** The standard USDC account of a wallet. */
export async function usdcAccount(owner: string) {
	const seeds = [owner, TOKEN, USDC].flatMap((k) => [...unbase58(k)]);
	for (let bump = 255; bump >= 0; bump--) { const h = await sha256(Uint8Array.from([...seeds, bump, ...unbase58(ATOKEN), ...utf8("ProgramDerivedAddress")])); if (!onCurve(h)) return base58(h); }
	throw new Error("This address has no USDC account.");
}
export async function payTx(o: { from: string; to: string; amount: bigint; ref: string; root: string; blockhash: string }): Promise<Bytes> {
	if (o.amount <= 0n || o.amount >= U64) throw new Error("Set an amount above 0."); if (o.from === o.to) throw new Error("You cannot pay your own wallet. Connect the buyer wallet.");
	const [a, b] = await Promise.all([usdcAccount(o.from), usdcAccount(o.to)]), le = Array.from({ length: 8 }, (_, i) => Number((o.amount >> BigInt(8 * i)) & 255n));
	return buildTx(o.from, o.blockhash, [
		{ program: ATOKEN, keys: [{ key: o.from, signer: true, write: true }, { key: b, write: true }, { key: o.to }, { key: USDC }, { key: SYSTEM }, { key: TOKEN }], data: [1] }, // CreateIdempotent
		{ program: TOKEN, keys: [{ key: a, write: true }, { key: USDC }, { key: b, write: true }, { key: o.from, signer: true }, { key: o.ref }], data: [12, ...le, 6] }, // TransferChecked
		memoIx(payMemo(o.root)),
	]);
}
type Bal = { mint: string; owner?: string; uiTokenAmount: { amount: string } };
export type ParsedTx = { transaction: { message: { accountKeys: { pubkey: string }[]; instructions: { programId: string; parsed?: unknown }[] } }; meta: { err: unknown; preTokenBalances: Bal[]; postTokenBalances: Bal[] } };
/** USDC that this transaction gave to `to` for this batch. One transaction can pay only one batch, so it needs exactly one memo. */
export function paidIn(t: ParsedTx, to: string, root: string): bigint {
	const memos = t.transaction.message.instructions.filter((i) => i.programId === MEMO); if (t.meta.err || memos.length !== 1 || memos[0].parsed !== payMemo(root)) return 0n;
	const sum = (l: Bal[]) => l.reduce((n, b) => b.mint === USDC && b.owner === to ? n + BigInt(b.uiTokenAmount.amount) : n, 0n), d = sum(t.meta.postTokenBalances) - sum(t.meta.preTokenBalances); return d > 0n ? d : 0n;
}
export type Payment = { signature: string; from: string; amount: bigint; final: boolean };
export async function payments(m: Batch, to: string, root: string, max = 10): Promise<Payment[]> {
	if (m.cluster !== "devnet") return [];
	const rows = await rpc<{ signature: string; err: unknown; memo: string | null; confirmationStatus: string }[]>(FULL.devnet, "getSignaturesForAddress", [await payRef(m), { limit: 1000, commitment: "confirmed" }]), out: Payment[] = [];
	// shortcut: reads the first `max` payments of a batch, one request for each. Raise it if one batch needs more
	for (const r of rows.reverse().filter((r) => !r.err && r.memo?.includes(payMemo(root))).slice(0, max)) {
		const t = await rpc<ParsedTx | null>(FULL.devnet, "getTransaction", [r.signature, { commitment: "confirmed", encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }]); if (!t) continue;
		const amount = paidIn(t, to, root); if (amount) out.push({ signature: r.signature, from: t.transaction.message.accountKeys[0].pubkey, amount, final: r.confirmationStatus === "finalized" });
	}
	return out;
}
export async function balances(owner: string): Promise<{ sol: number; usdc: bigint }> {
	const r = await rpc<{ value: [{ lamports: number } | null, { data: { parsed?: { info: { tokenAmount: { amount: string } } } } } | null] }>(FULL.devnet, "getMultipleAccounts", [[owner, await usdcAccount(owner)], { encoding: "jsonParsed", commitment: "confirmed" }]);
	return { sol: (r.value[0]?.lamports ?? 0) / 1e9, usdc: BigInt(r.value[1]?.data.parsed?.info.tokenAmount.amount ?? 0) };
}
/** USDC units for `files` files at the price of the brief. Null: the price is not a USDC amount. */
export function amountDue(price: string, files: number): bigint | null {
	if (!Number.isSafeInteger(files) || files < 0) throw new Error("Set a whole number of files.");
	const one = units(price); return one === null ? null : one * BigInt(files);
}
/** Adds the final payments. A payment that is not final can still disappear. */
export const finalTotal = (list: Payment[]) => list.reduce((n, p) => p.final ? n + p.amount : n, 0n);
