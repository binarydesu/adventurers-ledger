// The colors of the theme: text has a contrast of at least 4.5 to 1 on each ground, by day and by night (rule R17).
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const css = await fs.readFile(new URL("../../client/src/styles.css", import.meta.url), "utf8");

/** The colors of the first block of a selector: {name: "#rrggbb"}. */
function colorsOf (selector) {
	const start = css.indexOf(`${selector} {`);
	const block = css.slice(start, css.indexOf("}", start));
	const long = hex => (hex.length === 4 ? `#${[...hex.slice(1)].map(c => c + c).join("")}` : hex);
	return Object.fromEntries([...block.matchAll(/--c-([\w-]+): (#[0-9a-f]{3}(?:[0-9a-f]{3})?);/gi)].map(([, name, hex]) => [name, long(hex)]));
}

/** The relative luminance of WCAG 2.2. */
function luminance (hex) {
	const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast (a, b) {
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (light + 0.05) / (dark + 0.05);
}

const day = colorsOf(":root");
const THEMES = {day, night: {...day, ...colorsOf("html.night")}};
const TEXTS = ["text", "muted", "link", "danger-text", "warning-text", "ua", "brew"];
const GROUNDS = ["bg", "bg-body", "bg-alt", "select", "rules", "rules-inset"];

test("the contrast of two colors is the one of WCAG", () => {
	assert.equal(contrast("#000000", "#ffffff"), 21);
	assert.equal(contrast("#777777", "#ffffff").toFixed(2), "4.48");
});

for (const [name, colors] of Object.entries(THEMES)) test(`${name}: each color of a text can be read on each ground`, () => {
	const low = [];
	const check = (text, ground, a, b) => {
		assert.ok(a && b, `${text} and ${ground} have a color`);
		if (contrast(a, b) < 4.5) low.push(`${text} on ${ground}: ${contrast(a, b).toFixed(2)}`);
	};
	for (const text of TEXTS) for (const ground of GROUNDS) check(text, ground, colors[text], colors[ground]);
	for (const ground of ["primary", "danger"]) check("white", ground, "#ffffff", colors[ground]);
	assert.deepEqual(low, []);
});
