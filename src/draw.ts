import { sha256, utf8 } from "./bytes.ts";
/** The draw uses the first block at or after this many slots past the lock. */
export const WAIT = 32;
/** Picks `n` file positions from a block hash that did not exist when the batch was locked. */
export async function draw(blockhash: string, root: string, files: number, n: number): Promise<number[]> {
	const all = Array.from({ length: files }, (_, i) => i), k = Math.min(n, files);
	for (let i = 0; i < k; i++) {
		const h = await sha256(utf8(`claspero draw v1 ${blockhash} ${root} ${i}`)); let v = 0; for (let b = 0; b < 6; b++) v = v * 256 + h[b];
		const j = i + (v % (files - i)); [all[i], all[j]] = [all[j], all[i]]; // 48 bits: the bias is below 1 in 10^11
	}
	return all.slice(0, k).sort((a, b) => a - b);
}
