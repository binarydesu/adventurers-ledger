// Stands in for the modules of Node when code of the server runs in the browser. It has only what that code uses there:
// random numbers, a hash, and names that the modules read when they load. The rest belongs to routes that nobody can
// reach in the static edition, such as the ones for accounts, files and the data source.
import {sha256} from "./sha256.js";

const random = n => globalThis.crypto.getRandomValues(new Uint8Array(n));

const shims = {
	// The data build compresses its answers for HTTP. Nobody reads them here.
	gzipSync: () => new Uint8Array(),
	createHash: () => {
		let text = "";
		return {
			update (part) {
				text += typeof part === "string" ? part : "";
				return this;
			},
			digest: () => sha256(text),
		};
	},
	randomUUID: () => Array.from(random(16), b => b.toString(16).padStart(2, "0")).join(""),
	/** A number from 0 to max - 1. It drops the last values of the range, so that each number is equally likely. */
	randomInt: max => {
		const end = Math.floor(2 ** 32 / max) * max;
		for (;;) {
			const n = new DataView(random(4).buffer).getUint32(0);
			if (n < end) return n % max;
		}
	},
	join: (...parts) => parts.join("/"),
};
export default shims;

const none = () => {
	throw new Error("Not available in the browser");
};
export const promisify = () => none;
export const fork = none;
export const fileURLToPath = none;
export const pipeline = none;
