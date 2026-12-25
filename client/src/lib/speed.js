// The texts for speeds.

/** The speeds of a character: "walk 30 ft., fly 40 ft.". The walking speed always shows, also 0. Another speed of 0 is none. */
export function sheetSpeedText (speed) {
	return Object.entries(speed).filter(([k, v]) => v || k === "walk").map(([k, v]) => `${k} ${v} ft.`).join(", ");
}
