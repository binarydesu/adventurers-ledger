// The texts for speeds.

/** The speeds of a character: "walk 30 ft., fly 40 ft.". The walking speed always shows, also 0. Another speed of 0 is none. */
export function sheetSpeedText (speed) {
	return Object.entries(speed).filter(([k, v]) => v || k === "walk").map(([k, v]) => `${k} ${v} ft.`).join(", ");
}

const MODES = ["walk", "burrow", "climb", "fly", "swim"];

/** The speed of a species: a number, or {walk, fly...} with a number, `true` (as fast as walking) or {number, condition}. */
export function speedText (speed) {
	if (typeof speed === "number") return `${speed} ft.`;
	if (!speed) return "";
	const feet = v => {
		const n = v && typeof v === "object" ? v.number : v;
		return typeof n === "number" ? n : 0;
	};
	return Object.entries(speed).filter(([k]) => MODES.includes(k)).map(([k, v]) => [k, feet(v === true ? k !== "walk" && speed.walk : v)])
		.filter(([, n]) => n).map(([k, n]) => (k === "walk" ? `${n} ft.` : `${k} ${n} ft.`)).join(", ");
}
