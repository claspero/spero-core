import { b64, random, sha256hex, text, unb64, utf8, type Bytes } from "./bytes.ts";
// Sealed file: X25519 (new sender key each time) + HKDF-SHA256 + AES-256-GCM.
export type Keys = { pub: string; priv: string };
export type Sealed = { claspero: "sealed"; v: 1; to: string; from: string; data: string };
const PREFIX = "clasp1", ALG = { name: "X25519" } as const, IV = new Uint8Array(12); // each AES key is used once
const need = () => { throw new Error("This browser cannot make X25519 keys. Update the browser."); };

export async function newKeys(): Promise<Keys> {
	const k = await (crypto.subtle.generateKey(ALG, true, ["deriveBits"]) as Promise<CryptoKeyPair>).catch(need);
	const j = await crypto.subtle.exportKey("jwk", k.privateKey);
	return { pub: PREFIX + j.x, priv: j.d! };
}
export const isPub = (s: string) => s.startsWith(PREFIX) && /^[\w-]{43}$/.test(s.slice(PREFIX.length));
export const shortKey = async (pub: string) => (await sha256hex(pub)).slice(0, 8);
async function aes(priv: CryptoKey, pub: string, from: string, to: string, use: KeyUsage) {
	const peer = await crypto.subtle.importKey("raw", unb64(pub.slice(PREFIX.length)), ALG, false, []);
	const bits = await crypto.subtle.deriveBits({ name: "X25519", public: peer }, priv, 256);
	const ikm = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
	return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: utf8(from + to), info: utf8("claspero sealed v1") }, ikm, { name: "AES-GCM", length: 256 }, false, [use]);
}
const load = (k: Keys) => crypto.subtle.importKey("jwk", { kty: "OKP", crv: "X25519", x: k.pub.slice(PREFIX.length), d: k.priv }, ALG, false, ["deriveBits"]);

export async function seal(to: string, value: unknown): Promise<Sealed> {
	if (!isPub(to)) throw new Error("This Claspero key is not valid.");
	const e = await newKeys(), key = await aes(await load(e), to, e.pub, to, "encrypt");
	const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv: IV }, key, utf8(JSON.stringify(value)));
	return { claspero: "sealed", v: 1, to, from: e.pub, data: b64(new Uint8Array(c)) };
}
export async function open(keys: Keys, s: Sealed): Promise<unknown> {
	if (s?.claspero !== "sealed" || s.v !== 1 || !isPub(s.from)) throw new Error("This is not a sealed Claspero file.");
	if (s.to !== keys.pub) throw new Error("This file is sealed for a different key.");
	const key = await aes(await load(keys), s.from, s.from, s.to, "decrypt");
	const p = await crypto.subtle.decrypt({ name: "AES-GCM", iv: IV }, key, unb64(s.data)).catch(() => { throw new Error("The sealed file is damaged."); });
	return JSON.parse(text(p));
}
export async function encryptFile(plain: BufferSource) {
	const raw = random(32), k = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
	return { key: raw, data: new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: IV }, k, plain)) as Bytes };
}
export async function decryptFile(raw: Bytes, data: BufferSource) {
	const k = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
	return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: IV }, k, data)) as Bytes;
}
