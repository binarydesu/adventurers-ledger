// SHA-256 and HMAC in plain JavaScript. The browser has crypto.subtle only on HTTPS and localhost, and a 5etools site
// in a home network often has neither. The tests compare both functions with the ones of Node.
const K = new Uint32Array(64);
const START = new Uint32Array(8);
{
	// The constants are the fractions of the roots of the first primes.
	const fraction = x => ((x - Math.floor(x)) * 2 ** 32) | 0;
	let n = 0;
	for (let p = 2; n < 64; ++p) {
		let prime = true;
		for (let d = 2; d * d <= p; ++d) if (p % d === 0) prime = false;
		if (!prime) continue;
		if (n < 8) START[n] = fraction(Math.sqrt(p));
		K[n++] = fraction(Math.cbrt(p));
	}
}
const rotate = (x, n) => (x >>> n) | (x << (32 - n));
const bytesOf = v => (typeof v === "string" ? new TextEncoder().encode(v) : v);

/** The hash of a text or of bytes, as 32 bytes. */
export function sha256Bytes (message) {
	const data = bytesOf(message);
	const padded = new Uint8Array(((data.length + 72) >> 6) << 6);
	padded.set(data);
	padded[data.length] = 0x80;
	const view = new DataView(padded.buffer);
	view.setUint32(padded.length - 8, Math.floor(data.length / 2 ** 29));
	view.setUint32(padded.length - 4, data.length << 3);
	const state = new Uint32Array(START);
	const w = new Uint32Array(64);
	for (let at = 0; at < padded.length; at += 64) {
		for (let i = 0; i < 64; ++i) {
			if (i < 16) w[i] = view.getUint32(at + i * 4);
			else {
				const a = w[i - 15];
				const b = w[i - 2];
				w[i] = w[i - 16] + w[i - 7] + (rotate(a, 7) ^ rotate(a, 18) ^ (a >>> 3)) + (rotate(b, 17) ^ rotate(b, 19) ^ (b >>> 10));
			}
		}
		let [a, b, c, d, e, f, g, h] = state;
		for (let i = 0; i < 64; ++i) {
			const t1 = (h + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
			const t2 = ((rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
			[h, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0];
		}
		[a, b, c, d, e, f, g, h].forEach((v, i) => (state[i] += v));
	}
	const out = new Uint8Array(32);
	state.forEach((v, i) => new DataView(out.buffer).setUint32(i * 4, v));
	return out;
}

const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");

export const sha256 = message => hex(sha256Bytes(message));

/** HMAC-SHA-256 of a text, as hexadecimal text. */
export function hmac (key, message) {
	let k = bytesOf(key);
	if (k.length > 64) k = sha256Bytes(k);
	const pad = byte => Uint8Array.from({length: 64}, (_, i) => (k[i] || 0) ^ byte);
	const join = (a, b) => {
		const out = new Uint8Array(a.length + b.length);
		out.set(a);
		out.set(b, a.length);
		return out;
	};
	return hex(sha256Bytes(join(pad(0x5c), sha256Bytes(join(pad(0x36), bytesOf(message))))));
}

/** Compares two texts without a hint about the place of the first difference. */
export function sameText (a, b) {
	if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; ++i) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}
