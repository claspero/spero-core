import { isPub, seal, type Sealed } from "./box.ts";
import { b64, random } from "./bytes.ts";
export type Cluster = "mainnet" | "devnet";
/** The machine rules. spero-check runs them. */
export type Rules = { min: number; max: number; gap: number; joints: boolean; frames: boolean; copies: boolean };
export type Terms = { consent: boolean; exclusive: boolean; resale: boolean };
export type Brief = { task: string; taskRules: string[]; rules: Rules; batchSize: number; sampleSize: number; price: string; days: number; reviewer: string; terms: Terms };
/** What one operator gets. `copy` is different for each operator. */
export type Copy = Brief & { claspero: "brief"; v: 1; copy: string; cluster: Cluster; buyer: string; part: string };
export type Order = { id: string; made: string; cluster: Cluster; buyer: string; brief: Brief; copies: { copy: string; name: string; key: string; part: string }[] };

const int = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
export function briefError(b: Brief): string | null {
	if (!b.task.trim()) return "Write the task.";
	if (!int(b.batchSize, 1, 500)) return "Set a batch size from 1 to 500.";
	if (!int(b.sampleSize, 1, b.batchSize)) return "Set a sample size from 1 to the batch size.";
	if (!int(b.days, 1, 365)) return "Set a deadline from 1 to 365 days.";
	if (!(b.rules.min >= 0 && b.rules.max > b.rules.min)) return "Set a maximum length above the minimum length.";
	if (!(b.rules.gap > 0)) return "Set a time gap above 0.";
	return null;
}
export async function sealOrder(brief: Brief, cluster: Cluster, buyer: string, to: { name: string; key: string; part: string }[]): Promise<{ order: Order; files: { name: string; sealed: Sealed }[] }> {
	const e = briefError(brief); if (e) throw new Error(e);
	if (!to.length) throw new Error("Add one operator.");
	for (const o of to) if (!isPub(o.key)) throw new Error(`The key of ${o.name || "one operator"} is not valid.`);
	const copies = to.map((o) => ({ ...o, copy: b64(random(16)) }));
	const files = await Promise.all(copies.map(async (o) => ({ name: o.name, sealed: await seal(o.key, { claspero: "brief", v: 1, copy: o.copy, cluster, buyer, part: o.part, ...brief } satisfies Copy) })));
	return { order: { id: b64(random(9)), made: new Date().toISOString(), cluster, buyer, brief, copies }, files };
}
export function readCopy(v: unknown): Copy {
	const c = v as Copy;
	if (c?.claspero !== "brief" || c.v !== 1 || !/^[\w-]{22}$/.test(c.copy) || !isPub(c.buyer) || !["mainnet", "devnet"].includes(c.cluster) || typeof c.task !== "string" || typeof c.part !== "string" || !Array.isArray(c.taskRules) || !c.rules || !c.terms || briefError(c)) throw new Error("This is not a valid Claspero brief.");
	return c;
}
/** The operator that got this copy number. Use it when you find a brief in a wrong place. */
export const copyOwner = (o: Order, text: string) => o.copies.find((c) => text.includes(c.copy)) ?? null;
