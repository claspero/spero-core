/** The chance, from 0 to 1, that a random sample of `sample` files has none of the `bad` files. */
export function missChance(files: number, bad: number, sample: number): number {
	if (![files, bad, sample].every(Number.isInteger) || files < 1 || bad < 0 || bad > files || sample < 0 || sample > files) throw new Error("Set whole numbers from 0 to the number of files.");
	let p = 1; for (let i = 0; i < sample; i++) p *= Math.max(0, files - bad - i) / (files - i);
	return p;
}
/** The smallest sample that misses all of the `bad` files with a chance of `chance` or less. */
export function sampleFor(files: number, bad: number, chance: number): number {
	if (!(chance >= 0 && chance <= 1) || bad < 1) throw new Error("Set one bad file or more, and a chance from 0 to 1.");
	let n = 0; while (missChance(files, bad, n) > chance) n++;
	return n;
}
