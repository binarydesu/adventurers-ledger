// The chance of the monkey. The same number always gives the same choices.
import {seededRand} from "../helpers/helpers.mjs";

export function chanceOf (seed) {
	const rand = seededRand(seed);
	const one = list => list[rand(list.length) - 1];
	/** One entry of [[weight, entry], ...]. A weight is a whole number. */
	const weighted = pairs => {
		let at = rand(pairs.reduce((sum, [weight]) => sum + weight, 0));
		return pairs.find(([weight]) => (at -= weight) <= 0)[1];
	};
	return {rand, one, weighted, often: percent => rand(100) <= percent};
}

/**
 * Runs in the page before the app. The dice and the ids of the app then come from the seed too. Each load of the page goes on
 * with other numbers, because an id must not come twice.
 */
export function seedPage (seed) {
	const load = Number(sessionStorage.getItem("monkey-load") || 0) + 1;
	sessionStorage.setItem("monkey-load", load);
	let a = (seed + load * 7919) >>> 0;
	const next = () => {
		a = (a + 0x6D2B79F5) >>> 0;
		let t = Math.imul(a ^ (a >>> 15), a | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	Math.random = next;
	crypto.getRandomValues = list => {
		const bytes = new Uint8Array(list.buffer, list.byteOffset, list.byteLength);
		for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(next() * 256);
		return list;
	};
	crypto.randomUUID = () => {
		const hex = Array.from({length: 32}, () => Math.floor(next() * 16).toString(16)).join("");
		return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20)}`;
	};
	// A dialog of the browser would stop the page, and no script can answer it.
	window.print = () => {};
	window.showDirectoryPicker = async () => {
		throw new DOMException("The user stopped it", "AbortError");
	};
}
