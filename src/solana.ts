import { WAIT } from "./draw.ts";
import { rootInMemo } from "./tx.ts";
// The Worker uses this file, and the browser uses it for devnet: api.*.solana.com refuses Cloudflare addresses.
export type Net = "mainnet" | "devnet";
// Old locks need a node with full history. publicnode keeps about 2 days, so it serves only new data.
export const FULL: Record<Net, string[]> = { mainnet: ["https://api.mainnet-beta.solana.com"], devnet: ["https://api.devnet.solana.com"] };
const FAST: Record<Net, string[]> = { mainnet: ["https://solana-rpc.publicnode.com", ...FULL.mainnet], devnet: FULL.devnet };
/** Puts an own node with full history first. */
export function useNode(net: Net, url: string) { for (const l of [FULL, FAST]) if (l[net][0] !== url) l[net] = [url, ...l[net]]; }

export async function rpc<T>(urls: string[], method: string, params: unknown[]): Promise<T> {
	let last = "";
	for (let n = 0; n < Math.max(3, urls.length); n++) {
		if (n >= urls.length) await new Promise((r) => setTimeout(r, 1500 * n));
		try {
			const r = await fetch(urls[n % urls.length], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(6000) });
			const j = await r.json() as { result?: T; error?: { code: number; message: string } };
			if (r.ok && !j.error) return j.result as T;
			last = `${r.status} ${j.error?.message ?? ""}`;
		} catch (e) { last = String(e); }
	}
	console.error("solana", method, last); throw new Error("Solana did not answer. Try again.");
}
export const slot = (net: Net) => rpc<number>(FAST[net], "getSlot", [{ commitment: "finalized" }]);
export const blockhash = async (net: Net) => (await rpc<{ value: { blockhash: string } }>(FAST[net], "getLatestBlockhash", [{ commitment: "finalized" }])).value.blockhash;

type Row = { signature: string; slot: number; err: unknown; memo: string | null };
export type Lock = { state: "none" } | { state: "waiting"; signature: string; slot: number; root: string } | { state: "ready"; signature: string; slot: number; root: string; signer: string; draw: { slot: number; blockhash: string } };
/** The first valid lock for this reference counts. Later locks cannot replace it, so nobody can lock again to get a better sample. */
export async function lock(net: Net, ref: string): Promise<Lock> {
	const rows = await rpc<Row[]>(FULL[net], "getSignaturesForAddress", [ref, { limit: 1000, commitment: "finalized" }]);
	if (rows.length === 1000) throw new Error("This batch has too many locks. Do not use it.");
	const first = rows.reverse().find((r) => !r.err && rootInMemo(r.memo)); if (!first) return { state: "none" };
	const base = { signature: first.signature, slot: first.slot, root: rootInMemo(first.memo)! };
	const [at] = await rpc<number[]>(FULL[net], "getBlocksWithLimit", [first.slot + WAIT, 1, { commitment: "finalized" }]); if (!at) return { state: "waiting", ...base };
	const [block, tx] = await Promise.all([
		rpc<{ blockhash: string } | null>([...FULL[net], ...FAST[net]], "getBlock", [at, { commitment: "finalized", transactionDetails: "none", rewards: false, maxSupportedTransactionVersion: 0 }]),
		rpc<{ transaction: { message: { accountKeys: string[] } } } | null>([...FULL[net], ...FAST[net]], "getTransaction", [first.signature, { commitment: "finalized", encoding: "json", maxSupportedTransactionVersion: 0 }]),
	]);
	if (!block || !tx) return { state: "waiting", ...base };
	return { state: "ready", ...base, signer: tx.transaction.message.accountKeys[0], draw: { slot: at, blockhash: block.blockhash } };
}
