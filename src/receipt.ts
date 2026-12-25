import type { Cluster, Terms } from "./brief.ts";
import { b64, isHash, sha256hex, unb64, unbase58, utf8, type Bytes } from "./bytes.ts";
export type Sig = { address: string; sig: string };
export type Receipt = { claspero: "receipt"; v: 1; cluster: Cluster; copy: string; batch: number; root: string; lock: string; date: string; decision: "accepted" | "rejected"; sample: number[]; failed: number[]; terms: Terms; files: { name: string; hash: string }[]; buyer?: Sig; operator?: Sig };

/** The text that both wallets sign. It must not change between versions. */
export async function receiptText(r: Receipt) {
	const yes = (b: boolean) => b ? "yes" : "no", list = (a: number[]) => a.map((i) => i + 1).join(", ") || "none";
	return ["Claspero receipt v1", "This signature does not move money.", "", `Network: Solana ${r.cluster}`, `Order copy: ${r.copy}`, `Batch: ${r.batch}`, `Batch hash: ${r.root}`, `Lock transaction: ${r.lock}`, `Date: ${r.date}`, `Decision: ${r.decision}`, `Files: ${r.files.length}`, `File list hash: ${await sha256hex(r.files.map((f) => `${f.hash} ${JSON.stringify(f.name)}`).join("\n"))}`, `Sample: ${list(r.sample)}`, `Failed: ${list(r.failed)}`, `Consent of people recorded: ${yes(r.terms.consent)}`, `Exclusive to the buyer: ${yes(r.terms.exclusive)}`, `Buyer can resell: ${yes(r.terms.resale)}`].join("\n");
}
export async function validSig(s: Sig, message: string) {
	try { const k = await crypto.subtle.importKey("raw", unbase58(s.address), { name: "Ed25519" }, false, ["verify"]); return await crypto.subtle.verify({ name: "Ed25519" }, k, unb64(s.sig), utf8(message)); } catch { return false; }
}
export const makeSig = (address: string, sig: Bytes): Sig => ({ address, sig: b64(sig) });
export function readReceipt(v: unknown): Receipt {
	const r = v as Receipt, idx = (a: unknown) => Array.isArray(a) && a.every((i) => Number.isInteger(i) && i >= 0 && i < r.files.length), sig = (s: unknown) => s === undefined || (typeof (s as Sig)?.address === "string" && typeof (s as Sig).sig === "string");
	if (r?.claspero !== "receipt" || r.v !== 1 || !["mainnet", "devnet"].includes(r.cluster) || !isHash(r.root) || typeof r.copy !== "string" || !Number.isInteger(r.batch) || typeof r.lock !== "string" || typeof r.date !== "string" || !["accepted", "rejected"].includes(r.decision) || !r.terms || !Array.isArray(r.files) || !r.files.every((f) => isHash(f?.hash) && typeof f.name === "string") || !idx(r.sample) || !idx(r.failed) || !sig(r.buyer) || !sig(r.operator)) throw new Error("This is not a valid Claspero receipt.");
	return r;
}
/** Which of the two signatures are correct for this exact receipt. The same wallet cannot sign for both sides. */
export async function signedBy(r: Receipt): Promise<{ buyer: boolean; operator: boolean; both: boolean }> {
	const t = await receiptText(r), [buyer, operator] = await Promise.all([r.buyer, r.operator].map((s) => s ? validSig(s, t) : false));
	return { buyer, operator, both: buyer && operator && r.buyer!.address !== r.operator!.address };
}
/** The name that this recording has in the receipt, or null. It finds exact copies only. */
export async function soldAs(r: Receipt, file: Blob): Promise<string | null> {
	const h = await sha256hex(await file.arrayBuffer()); return r.files.find((f) => f.hash === h)?.name ?? null;
}
