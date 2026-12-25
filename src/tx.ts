import { unbase58, utf8, type Bytes } from "./bytes.ts";
export const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr", SYSTEM = "11111111111111111111111111111111";
export const memoOf = (root: string) => `claspero:1:${root}`;
export const rootInMemo = (memo: unknown) => typeof memo === "string" ? /(?:^|\s)claspero:1:([0-9a-f]{64})$/.exec(memo)?.[1] ?? null : null;
export type Meta = { key: string; signer?: boolean; write?: boolean };
export type Ix = { program: string; keys: Meta[]; data: Iterable<number> };
/** An unsigned legacy transaction with one signer. The wallet fills the empty signature. */
export function buildTx(payer: string, blockhash: string, list: Ix[]): Bytes {
	const all: Meta[] = [{ key: payer, signer: true, write: true }];
	for (const k of list.flatMap((x) => [...x.keys, { key: x.program }])) { const had = all.find((a) => a.key === k.key); if (had) had.write ||= k.write; else all.push({ ...k }); }
	if (all.filter((k) => k.signer).length !== 1) throw new Error("This transaction needs one signer.");
	const rest = all.slice(1), keys = [all[0], ...rest.filter((k) => k.write), ...rest.filter((k) => !k.write)].map((k) => k.key), raw = keys.map(unbase58), hash = unbase58(blockhash);
	if ([...raw, hash].some((k) => k.length !== 32)) throw new Error("An address is not valid.");
	const body = list.flatMap((x) => { const d = [...x.data]; if (d.length > 127) throw new Error("The transaction is too large."); return [keys.indexOf(x.program), x.keys.length, ...x.keys.map((k) => keys.indexOf(k.key)), d.length, ...d]; });
	return Uint8Array.from([1, ...new Uint8Array(64), 1, 0, rest.filter((k) => !k.write).length, raw.length, ...raw.flatMap((k) => [...k]), ...hash, list.length, ...body]);
}
export const memoIx = (s: string): Ix => ({ program: MEMO, keys: [], data: utf8(s) });
/** One memo, and one transfer of 0 SOL to yourself that carries the reference address. */
export const lockTx = (payer: string, ref: string, blockhash: string, root: string) => buildTx(payer, blockhash, [
	{ program: SYSTEM, keys: [{ key: payer, signer: true, write: true }, { key: payer, write: true }, { key: ref }], data: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // SystemInstruction::Transfer, u64 lamports = 0
	{ ...memoIx(memoOf(root)), keys: [{ key: payer, signer: true }] },
]);
