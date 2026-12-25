export type Bytes = Uint8Array<ArrayBuffer>;
export const utf8 = (s: string) => new TextEncoder().encode(s) as Bytes;
export const text = (b: BufferSource) => new TextDecoder().decode(b);
export const hex = (b: Bytes) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
export const b64 = (b: Bytes) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, ""); };
export const unb64 = (s: string): Bytes => { if (!/^[\w-]*$/.test(s)) throw new Error("This text is not valid."); return Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)); };
export const sha256 = async (b: BufferSource): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest("SHA-256", b));
export const sha256hex = async (v: string | BufferSource) => hex(await sha256(typeof v === "string" ? utf8(v) : v));
export const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
export const isHash = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);

const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function base58(b: Bytes) {
	let n = 0n, out = ""; for (const x of b) n = n * 256n + BigInt(x);
	for (; n > 0n; n /= 58n) out = A[Number(n % 58n)] + out;
	for (const x of b) { if (x) break; out = "1" + out; } return out;
}
export function unbase58(s: string): Bytes {
	let n = 0n; for (const c of s) { const i = A.indexOf(c); if (i < 0) throw new Error("This address is not valid."); n = n * 58n + BigInt(i); }
	const out: number[] = []; for (; n > 0n; n /= 256n) out.unshift(Number(n % 256n));
	for (const c of s) { if (c !== "1") break; out.unshift(0); } return Uint8Array.from(out);
}
