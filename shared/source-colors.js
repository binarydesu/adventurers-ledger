// The colors of the books on a 5etools site. They come from its style sheet, so the app has no list of its own. Each color
// keeps its hue and gets the lightness that the abbreviation of a book needs on the grounds of the app (rule R17).
import {hueOf} from "./crest.js";
import {lc} from "./util.js";

/** At this luminance, a text has at least 4.5 to 1 on each ground: dark by day, light at night. See contrast.test.js. */
const DAY_MAX = 0.13;
const NIGHT_MIN = 0.37;

/** The names that a small style sheet has in place of a number. */
const NAMED = {
	__proto__: null, black: "#000000", silver: "#c0c0c0", gray: "#808080", grey: "#808080", white: "#ffffff", maroon: "#800000", red: "#ff0000",
	purple: "#800080", fuchsia: "#ff00ff", magenta: "#ff00ff", green: "#008000", lime: "#00ff00", olive: "#808000", yellow: "#ffff00", navy: "#000080",
	blue: "#0000ff", teal: "#008080", aqua: "#00ffff", cyan: "#00ffff", orange: "#ffa500", brown: "#a52a2a", tan: "#d2b48c",
};
const MAX_RULES = 2000;
/** One rule such as ".ve-night-mode .ve-source__PHB{color:#4a6898". Older versions write ".sourcePHB". */
const RULE_RE = /([^{}]{1,2000})\{\s*color:\s*(#[0-9a-f]{3,6}|[a-z]{3,10})\b/gi;
const CLASS_RE = /(-?night-mode\s+)?\.(?:ve-)?source(?:__)?([a-z0-9_-]{1,80})/gi;

/** "#rrggbb" for "#abc", "aabbcc" and "purple", else null. */
function hexOf (value) {
	const text = lc(value);
	if (NAMED[text]) return NAMED[text];
	const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text)?.[1];
	if (!hex) return null;
	return `#${hex.length === 3 ? [...hex].map(c => c + c).join("") : hex}`;
}

const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const toHex = rgb => `#${rgb.map(v => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** The relative luminance of WCAG 2.2. */
function luminance (rgb) {
	const [r, g, b] = rgb.map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Mixes a color with black or white in small steps until its luminance fits. A color that fits stays as it is. */
function mixUntil (hex, target, fits) {
	const rgb = channels(hex);
	for (let part = 0; part < 1; part += 0.02) {
		const mixed = rgb.map(v => v + (target - v) * part);
		if (fits(luminance(mixed.map(Math.round)))) return toHex(mixed);
	}
	return toHex([target, target, target]);
}

const forDay = hex => mixUntil(hex, 0, l => l <= DAY_MAX);
const forNight = hex => mixUntil(hex, 255, l => l >= NIGHT_MIN);

/** A color of its own for a book that the style sheet does not name. */
function colorOfHue (hue) {
	const channel = n => {
		const k = (n + hue / 30) % 12;
		return 255 * (0.4 - 0.26 * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
	};
	return toHex([channel(0), channel(8), channel(4)]);
}

/** The name of the class of a source on a 5etools site. */
const classOf = id => lc(String(id).replace(/[^A-Za-z0-9-_]/g, "_"));

/** What a style sheet says about the sources: the class of a source -> {day, night}. The text is untrusted. */
export function readSourceColors (css) {
	const colors = new Map();
	if (typeof css !== "string") return colors;
	for (const [, selector, value] of css.matchAll(RULE_RE)) {
		const hex = hexOf(value);
		if (!hex) continue;
		for (const [, night, name] of selector.matchAll(CLASS_RE)) {
			const key = lc(name);
			if (colors.size >= MAX_RULES && !colors.has(key)) return colors;
			colors.set(key, {...colors.get(key), [night ? "night" : "day"]: hex});
		}
	}
	return colors;
}

/**
 * The colors {day, night} of a source for the pages. `own` has the colors that a homebrew file gives itself. Homebrew and
 * playtest material without a color have null, because all of it has one color in the app.
 */
export function colorsOfSource ({id, group}, known, own = null) {
	const given = own ? {day: hexOf(own.day), night: hexOf(own.night)} : known.get(classOf(id)) || {};
	const day = given.day || given.night || (["homebrew", "ua"].includes(group) ? null : colorOfHue(hueOf(id)));
	return day ? {day: forDay(day), night: forNight(given.night || day)} : null;
}
