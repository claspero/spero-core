import { decryptFile, encryptFile } from "./box.ts";
import { base58, b64, isHash, sha256, sha256hex, text, unb64, utf8, type Bytes } from "./bytes.ts";
import type { Cluster, Copy } from "./brief.ts";
export type Entry = { name: string; size: number; plain: string; cipher: string; key: string };
export type Manifest = { claspero: "batch"; v: 1; copy: string; batch: number; cluster: Cluster; files: Entry[] };
export type KeyFile = { claspero: "keys"; v: 1; root: string; keys: Record<string, string> };
const MAGIC = utf8("CLSP1\n"), MAX_HEAD = 4 * 1024 * 1024;

/** One hash for the whole batch: the order copy, the batch number, and each file, encrypted file, and key. */
export const rootOf = (m: Manifest) => sha256hex(["claspero batch v1", m.cluster, m.copy, m.batch, ...m.files.map((f, i) => `${i} ${f.size} ${f.plain} ${f.cipher} ${f.key} ${JSON.stringify(f.name)}`)].join("\n"));
/** A Solana address that only the two sides can calculate. Every lock of this batch must use it, so the first lock is easy to find. */
export const refOf = async (m: { copy: string; batch: number; cluster: Cluster }) => base58(await sha256(utf8(`claspero ref v1 ${m.cluster} ${m.copy} ${m.batch}`)));

export async function lockFiles(files: File[], about: { copy: string; batch: number; cluster: Cluster }, progress?: (n: number) => void) {
	if (!files.length) throw new Error("Add one file.");
	const entries: Entry[] = [], keys: Record<string, string> = {}, parts: Blob[] = [];
	for (const [i, f] of files.entries()) {
		const plain = await f.arrayBuffer(), { key, data } = await encryptFile(plain);
		entries.push({ name: f.name, size: data.length, plain: await sha256hex(plain), cipher: await sha256hex(data), key: await sha256hex(key) });
		keys[i] = b64(key); parts.push(new Blob([data])); progress?.(i + 1);
	}
	const manifest: Manifest = { claspero: "batch", v: 1, copy: about.copy, batch: about.batch, cluster: about.cluster, files: entries };
	const head = utf8(JSON.stringify(manifest)), len = new DataView(new ArrayBuffer(4)); len.setUint32(0, head.length, true);
	if (head.length > MAX_HEAD) throw new Error("The batch has too many files.");
	return { manifest, keys, root: await rootOf(manifest), file: new Blob([MAGIC, len.buffer, head, ...parts]) };
}
export async function readBatch(file: Blob): Promise<{ manifest: Manifest; root: string; data: (i: number) => Blob }> {
	const bad = () => new Error("This is not a valid Claspero batch file."), start = MAGIC.length + 4;
	const h = await file.slice(0, start).arrayBuffer(); if (h.byteLength < start || text(h.slice(0, MAGIC.length)) !== text(MAGIC)) throw bad();
	const n = new DataView(h).getUint32(MAGIC.length, true); if (n > MAX_HEAD) throw bad();
	let m: Manifest; try { m = JSON.parse(await file.slice(start, start + n).text()); } catch { throw bad(); }
	if (m?.claspero !== "batch" || m.v !== 1 || !["mainnet", "devnet"].includes(m.cluster) || !/^[\w-]{22}$/.test(m.copy) || !Number.isInteger(m.batch) || m.batch < 1 || !Array.isArray(m.files) || !m.files.length) throw bad();
	const at: number[] = []; let p = start + n;
	for (const f of m.files) { if (typeof f?.name !== "string" || !Number.isSafeInteger(f.size) || f.size < 16 || !isHash(f.plain) || !isHash(f.cipher) || !isHash(f.key)) throw bad(); at.push(p); p += f.size; }
	if (p !== file.size) throw bad();
	return { manifest: m, root: await rootOf(m), data: (i) => file.slice(at[i], at[i] + m.files[i].size) };
}
export function readKeys(v: unknown, root: string): KeyFile {
	const k = v as KeyFile;
	if (k?.claspero !== "keys" || k.v !== 1 || !k.keys || typeof k.keys !== "object") throw new Error("This is not a valid key file.");
	if (k.root !== root) throw new Error("This key file is for a different batch.");
	return k;
}
/** A key file with only the keys at `positions`, for example the sample. */
export function pickKeys(root: string, keys: Record<string, string>, positions: number[]): KeyFile {
	const out: Record<string, string> = {};
	for (const i of positions) { if (!Object.hasOwn(keys, i)) throw new Error(`There is no key for file ${i + 1}.`); out[i] = keys[i]; }
	return { claspero: "keys", v: 1, root, keys: out };
}
/** Opens one file. It fails if the key, the encrypted file, or the recording does not match its locked hash. */
export async function openEntry(e: Entry, data: Blob, key: string): Promise<File> {
	const raw = unb64(key); if (raw.length !== 32 || (await sha256hex(raw)) !== e.key) throw new Error("The key does not match its locked hash.");
	const c = await data.arrayBuffer(); if ((await sha256hex(c)) !== e.cipher) throw new Error("The encrypted file does not match its locked hash.");
	const p: Bytes = await decryptFile(raw, c).catch(() => { throw new Error("The key does not open this file."); });
	if ((await sha256hex(p)) !== e.plain) throw new Error("The recording does not match its locked hash.");
	return new File([p], e.name);
}
/** Opens each file that the key file has a key for. One file at a time, so a large batch does not fill the memory. */
export async function* openFiles(batch: Awaited<ReturnType<typeof readBatch>>, keyFile: unknown): AsyncGenerator<{ index: number; file: File }> {
	const { keys } = readKeys(keyFile, batch.root);
	for (const [index, e] of batch.manifest.files.entries()) if (Object.hasOwn(keys, index)) yield { index, file: await openEntry(e, batch.data(index), keys[index]) };
}
/** Compares a batch with the brief that it answers. Null: the order copy, the network and the number of files agree. */
export function batchError(m: Manifest, c: Copy): string | null {
	if (m.copy !== c.copy) return "This batch is for a different order copy.";
	if (m.cluster !== c.cluster) return "This batch is on a different Solana network.";
	if (m.files.length !== c.batchSize) return `This batch has ${m.files.length} files. The order asks for ${c.batchSize}.`;
	return null;
}
