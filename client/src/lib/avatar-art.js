// The drawings of the character picture: 48 × 48 pixels, built from layers. shared/avatar.js picks the parts.
//
// Each layer is a mask, a list of pixels that belong to one thing. `paint` gives the mask its colors: light from the
// top left, shade at the bottom right, and a dark line around it. So a new part needs only its shape.
// All drawings are made for this app.

export const SIZE = 48;
const MID = 24; // The middle line runs between the columns 23 and 24.

export const SKIN = {
	porcelain: "#f6dfd0", fair: "#efc7a6", peach: "#e3a982", tan: "#cd9062", olive: "#ad8052", brown: "#8c5a38", umber: "#6b4229", ebony: "#4b2e22",
	ash: "#a9adb5", slate: "#6f7c90", green: "#6f9d4f", moss: "#57743f", red: "#b8433b", violet: "#8a64ad", blue: "#4d7fb8", teal: "#3f978f",
	bronze: "#a8713a", gold: "#d0a03c", silver: "#c2c9d4", black: "#3d3b47", white: "#e9e6e0", orange: "#d47b36",
};
export const HAIR = {
	black: "#2f2b36", brown: "#5b3a25", chestnut: "#7d4a2a", auburn: "#8f3d24", ginger: "#cf6a2b", blond: "#dcb25a", ash: "#9a9ca4", white: "#e9e8ec",
	blue: "#3f6fc0", green: "#4d8f55", violet: "#7e4fae", red: "#b52f35",
};
export const EYE = {brown: "#7a4a23", green: "#3f8f4a", blue: "#3578c4", gray: "#75808f", gold: "#e0a526", red: "#cf2f2f", violet: "#8b4fc4", white: "#dfe6ee"};
export const CLOTH = {
	crimson: "#a92c33", wine: "#6d2239", orange: "#c9682a", gold: "#d3a033", olive: "#737a35", green: "#2f7046", teal: "#1f7c82", sky: "#5b9bcd", blue: "#2c4f94",
	violet: "#653a8c", rose: "#bd5f82", brown: "#74502f", slate: "#56637a", black: "#37353f", white: "#dcd8ce",
};
/** The colors of a part, for the buttons of the editor. */
export const AVATAR_PALETTE = {skin: SKIN, eyeColor: EYE, hairColor: HAIR, color1: CLOTH, color2: CLOTH, sceneColor: CLOTH};
const STEEL = "#a7b0bf";
const BRASS = "#d1a13a";
const LEATHER = "#7b4f2c";
const WOOD = "#80562f";
const BONE = "#ddd0b0";
const INK = "#1d1a24";

// --- Colors ------------------------------------------------------------------------------------------------

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hex = c => `#${c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
export const mix = (a, b, part) => {
	const x = rgb(a);
	const y = rgb(b);
	return hex(x.map((v, i) => v + (y[i] - v) * part));
};
const ramps = new Map();
/** Five tones of a color. The shade turns to blue and the light to yellow, as in most pixel art. */
function ramp (color) {
	if (!ramps.has(color)) ramps.set(color, {line: mix(color, "#120f22", 0.68), dark: mix(color, "#231a45", 0.38), shade: mix(color, "#2c2250", 0.2), base: color, light: mix(color, "#fff3cf", 0.3), shine: mix(color, "#fffbe8", 0.58)});
	return ramps.get(color);
}

// --- Masks -------------------------------------------------------------------------------------------------

/** The same input gives the same mask, and nobody changes a mask, so each one is made only once. */
function once (make) {
	const known = new Map();
	return (...args) => {
		const key = JSON.stringify(args);
		if (!known.has(key)) known.set(key, make(...args));
		return known.get(key);
	};
}
const onceFor = make => {
	const known = new WeakMap();
	return m => {
		if (!known.has(m)) known.set(m, make(m));
		return known.get(m);
	};
};
const inside = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE;
/** All pixels for which `test` holds. */
function mask (test) {
	const m = new Uint8Array(SIZE * SIZE);
	for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (test(x, y)) m[y * SIZE + x] = 1;
	return m;
}
const has = (m, x, y) => inside(x, y) && m[y * SIZE + x] === 1;
const join = (...list) => mask((x, y) => list.some(m => has(m, x, y)));
const without = (a, b) => mask((x, y) => has(a, x, y) && !has(b, x, y));
const cut = (a, test) => mask((x, y) => has(a, x, y) && test(x, y));
const mirror = onceFor(m => mask((x, y) => has(m, SIZE - 1 - x, y)));
const both = onceFor(m => join(m, mirror(m)));
/** The same distance from the middle line on both sides, one number for each row. */
const rows = once((top, widths) => mask((x, y) => {
	const w = widths[y - top];
	return w > 0 && x >= MID - w && x < MID + w;
}));
const box = once((x1, y1, x2, y2) => mask((x, y) => x >= x1 && x <= x2 && y >= y1 && y <= y2));
const disc = once((cx, cy, rx, ry = rx) => mask((x, y) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1));
/** A polygon, tested in the middle of each pixel. */
const poly = once(points => mask((px, py) => {
	const x = px + 0.5;
	const y = py + 0.5;
	let inner = false;
	for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
		const [xi, yi] = points[i];
		const [xj, yj] = points[j];
		if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inner = !inner;
	}
	return inner;
}));
/** A line with a width, through all points. */
const stroke = once((points, width) => mask((px, py) => {
	const x = px + 0.5;
	const y = py + 0.5;
	for (let i = 1; i < points.length; i++) {
		const [ax, ay] = points[i - 1];
		const [bx, by] = points[i];
		const len = (bx - ax) ** 2 + (by - ay) ** 2;
		const s = len ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / len)) : 0;
		if ((x - ax - s * (bx - ax)) ** 2 + (y - ay - s * (by - ay)) ** 2 <= (width / 2) ** 2) return true;
	}
	return false;
}));
/** Grow by `n` pixels to all sides. `up` pixels more at the top. */
const grow = (m, n, up = 0) => mask((x, y) => {
	for (let dy = -n; dy <= n + up; dy++) for (let dx = -n; dx <= n; dx++) if (Math.abs(dx) + Math.max(0, Math.abs(dy) - up) <= n + 0.5 && has(m, x + dx, y + dy)) return true;
	return false;
});

// --- The canvas ---------------------------------------------------------------------------------------------

class Picture {
	constructor () {
		this.px = new Array(SIZE * SIZE).fill(null);
	}

	dot (x, y, color) {
		if (inside(x, y)) this.px[y * SIZE + x] = color;
	}

	/** Pixels at both sides of the middle line. */
	pair (list, color) {
		for (const [x, y] of list) {
			this.dot(x, y, color);
			this.dot(SIZE - 1 - x, y, color);
		}
	}

	dots (list, color) {
		for (const [x, y] of list) this.dot(x, y, color);
	}

	fill (m, color) {
		for (let i = 0; i < m.length; i++) if (m[i]) this.px[i] = color;
	}

	/** Fill a mask with light and shade. `line` draws the dark line around it, `depth` is the width of the shade. */
	paint (m, color, {line = true, depth = 2, flat = false} = {}) {
		const c = ramp(color);
		if (line) {
			for (let y = 0; y < SIZE; y++) {
				for (let x = 0; x < SIZE; x++) if (!has(m, x, y) && (has(m, x - 1, y) || has(m, x + 1, y) || has(m, x, y - 1) || has(m, x, y + 1))) this.dot(x, y, c.line);
			}
		}
		for (let y = 0; y < SIZE; y++) {
			for (let x = 0; x < SIZE; x++) {
				if (!has(m, x, y)) continue;
				let tone = c.base;
				if (!flat) {
					// Outside of the picture nothing ends, so its border gives no shade.
					const open = (dx, dy) => inside(x + dx, y + dy) && !has(m, x + dx, y + dy);
					if (open(1, 0) || open(0, 1) || open(1, 1)) tone = c.dark;
					else if (depth > 1 && (open(depth, 0) || open(0, depth) || open(depth, depth))) tone = c.shade;
					else if (open(-1, 0) || open(0, -1) || open(-1, -1)) tone = c.light;
				}
				this.dot(x, y, tone);
			}
		}
	}
}

// --- Heads --------------------------------------------------------------------------------------------------

const TOP = 11;
const HEADS = {
	oval: rows(TOP, [5, 7, 8, 9, 9, 10, 10, 10, 10, 10, 10, 10, 10, 9, 9, 9, 8, 8, 7, 6, 5, 4, 2]),
	square: rows(TOP, [6, 8, 9, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 9, 9, 9, 8, 8, 7, 5]),
	narrow: rows(TOP, [4, 6, 7, 8, 8, 9, 9, 9, 9, 9, 9, 9, 9, 8, 8, 8, 7, 6, 6, 5, 4, 3, 2]),
	round: rows(TOP, [5, 8, 9, 10, 10, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11, 10, 10, 9, 9, 8, 7, 5]),
	dragon: rows(TOP - 1, [3, 6, 8, 9, 10, 11, 11, 11, 11, 11, 11, 11, 10, 9, 8, 7, 7, 7, 7, 7, 7, 6, 5, 3]),
	cat: rows(TOP, [6, 8, 9, 10, 11, 11, 12, 12, 12, 12, 12, 12, 12, 12, 11, 11, 10, 9, 8, 7, 5]),
	bird: rows(TOP - 1, [4, 6, 8, 9, 10, 10, 11, 11, 11, 11, 11, 11, 11, 11, 11, 10, 10, 9, 9, 8, 7, 6, 5]),
	metal: rows(TOP, [7, 9, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 9, 9, 8, 8, 8, 8, 7]),
	skull: rows(TOP, [6, 8, 9, 10, 10, 11, 11, 11, 11, 11, 11, 11, 10, 10, 9, 8, 7, 7, 7, 7, 7, 6, 5]),
};
const FACE = new Set(["oval", "square", "narrow", "round"]);

const EARS = {
	round: both(disc(13.6, 23.5, 2, 3)),
	pointed: both(poly([[15.5, 20], [15.5, 27], [12.5, 26], [9, 18.5]])),
	long: both(poly([[15.5, 20], [15.5, 27], [12, 26], [3.5, 17], [10, 19]])),
	fins: both(poly([[15.5, 18], [15.5, 28], [11, 29], [12, 26], [7.5, 25], [11, 22.5], [7, 18], [12, 18.5]])),
	cat: both(poly([[12.5, 17], [12, 5], [20.5, 11.5]])),
};

const HORNS = {
	small: both(poly([[17, 13], [16.2, 7.2], [20.5, 11.5]])),
	straight: both(poly([[16, 14], [11, 1], [20.5, 11]])),
	curved: both(stroke([[16.5, 12.5], [12, 11], [9, 7.5], [9.3, 3]], 3.2)),
	ram: both(stroke([[17, 12], [12, 10.6], [8.4, 14], [8.4, 19], [12, 21]], 4)),
	antlers: both(join(stroke([[18, 11], [15, 6.5], [10, 4], [8.6, 0]], 1.9), stroke([[15, 6.5], [15.6, 1]], 1.6), stroke([[11, 4.4], [5.6, 5.6]], 1.6))),
};

function drawHead (pic, p) {
	const skin = p.head === "skull" && p.skin === "white" ? BONE : SKIN[p.skin];
	const c = ramp(skin);
	if (FACE.has(p.head) && EARS[p.ears]) {
		pic.paint(EARS[p.ears], skin, {depth: 1});
		pic.pair(p.ears === "round" ? [[13, 23], [13, 24]] : [[13, 23], [14, 24], [12, 22]], c.dark);
	}
	if (p.head === "cat") {
		pic.paint(EARS.cat, skin);
		pic.pair([[14, 10], [14, 11], [15, 11], [15, 12], [14, 12]], "#c98a86");
	}
	if (p.head === "dragon") {
		pic.paint(both(join(poly([[15, 13], [5, 6.5], [13, 19]]), poly([[14, 17], [3.5, 15], [13.5, 22.5]]), poly([[14, 21], [6, 23.5], [16, 27]]))), mix(skin, "#231a45", 0.28), {depth: 1});
		pic.paint(join(poly([[21, 12], [24, 4], [27, 12]])), mix(skin, "#231a45", 0.28), {depth: 1});
	}
	if (p.head === "bird") pic.paint(join(poly([[20, 12], [17, 3], [23, 10]]), poly([[22, 11], [24, 1], [27, 11]]), poly([[25, 11], [31, 4], [29, 13]])), skin, {depth: 1});
	pic.paint(HEADS[p.head], skin);
	if (p.head === "dragon") {
		// The snout with nostrils, the mouth line, a lighter jaw and scales on the forehead.
		pic.paint(rows(23, [3, 4, 6, 6, 6, 5]), mix(skin, "#fff3cf", 0.12), {line: false, depth: 1});
		pic.pair([[20, 25], [21, 25], [20, 26]], c.line);
		pic.pair([[17, 28], [17, 29], [18, 30], [19, 30], [20, 30], [21, 30], [22, 30], [23, 30]], c.line);
		pic.pair([[18, 31], [18, 32], [21, 31]], "#f4f1e6");
		pic.pair([[15, 18], [16, 18], [17, 19], [18, 19], [19, 19], [20, 20], [21, 20]], c.line);
		pic.pair([[15, 17], [16, 17], [17, 18], [18, 18], [19, 18], [20, 19], [21, 19]], c.light);
		pic.pair([[23, 11], [22, 13], [23, 15], [20, 12], [19, 14], [21, 16], [23, 18], [14, 24], [15, 26]], c.dark);
		pic.pair([[23, 21], [23, 22], [22, 23]], c.light);
	}
	if (p.head === "cat") {
		pic.fill(rows(25, [4, 5, 5, 4, 3]), mix(skin, "#fffaf0", 0.62));
		pic.dots([[22, 25], [23, 25], [24, 25], [25, 25], [23, 26], [24, 26]], "#b8646a");
		pic.pair([[23, 27], [22, 28], [21, 28], [20, 27]], c.line);
		pic.pair([[17, 27], [15, 26], [13, 26], [17, 29], [15, 29], [13, 30]], mix(skin, "#ffffff", 0.75));
		pic.pair([[23, 13], [23, 14], [20, 13], [20, 14], [13, 22], [14, 22], [13, 25]], c.dark);
	}
	if (p.head === "bird") {
		pic.fill(both(disc(18.6, 21.6, 4.2, 4)), c.light);
		const beak = join(rows(23, [2, 3, 4, 4, 4, 3, 3, 2, 1]));
		pic.paint(beak, "#e0a033", {depth: 1});
		pic.pair([[21, 27], [22, 28], [23, 28]], "#8a5414");
		pic.pair([[22, 25]], "#8a5414");
		pic.pair([[16, 29], [18, 30], [15, 27], [22, 14], [20, 15]], c.dark);
	}
	if (p.head === "metal") {
		pic.pair([[23, 11], [23, 12], [23, 13], [23, 14], [23, 15], [23, 16]], c.dark);
		pic.fill(box(15, 17, 32, 17), c.line);
		pic.fill(box(16, 19, 31, 24), mix(skin, "#120f22", 0.62));
		pic.fill(box(18, 28, 29, 31), c.dark);
		for (const x of [19, 21, 23, 25, 27]) pic.fill(box(x, 28, x, 31), c.line);
		pic.pair([[16, 14], [15, 27], [16, 30]], c.shine);
	}
	if (p.head === "skull") {
		pic.pair([[23, 25], [23, 26], [22, 26]], INK);
		pic.fill(box(18, 29, 29, 31), mix(skin, "#ffffff", 0.35));
		for (const x of [19, 21, 23, 25, 27, 29]) pic.fill(box(x, 29, x, 31), c.line);
		pic.pair([[17, 28], [18, 28]], c.dark);
	}
}

const skinOf = p => (p.head === "skull" && p.skin === "white" ? BONE : SKIN[p.skin]);

function drawFace (pic, p) {
	const human = FACE.has(p.head);
	drawMarkUnder(pic, p);
	drawEyes(pic, p);
	if (human) {
		const c = ramp(skinOf(p));
		pic.dots([[24, 24], [25, 25], [25, 26], [22, 26], [23, 27], [24, 27]], c.shade);
		pic.dots([[23, 24], [23, 25], [24, 25]], c.light);
		pic.dots([[25, 26]], c.dark);
		drawMouth(pic, p.mouth, c);
	}
	drawScar(pic, p);
}

/** The marks that lie on the skin, under the eyes. */
function drawMarkUnder (pic, p) {
	const c = ramp(skinOf(p));
	const human = FACE.has(p.head);
	if (p.head === "skull") pic.fill(both(disc(18.8, 22, 3.6, 3.4)), INK);
	if (human && p.mark === "blush") pic.pair([[16, 26], [17, 26], [18, 26], [17, 27]], mix(c.base, "#d2433f", 0.42));
	if (human && p.mark === "freckles") pic.pair([[16, 25], [18, 26], [20, 25], [17, 27]], c.dark);
	if (p.mark === "paint") pic.fill(cut(HEADS[p.head], (x, row) => (row >= 23 && row <= 24 && Math.abs(x - 23.5) > 3) || (row >= 12 && row <= 18 && Math.abs(x - 23.5) < 1)), mix(CLOTH[p.color2], "#ffffff", 0.12));
	if (p.mark === "rune") pic.dots([[29, 25], [29, 26], [29, 27], [28, 26], [30, 27], [30, 25], [29, 28], [23, 14], [24, 14], [22, 15], [25, 15], [23, 16], [24, 16]], mix(CLOTH[p.color2], "#ffffff", 0.35));
}

function drawEyes (pic, p) {
	const c = ramp(skinOf(p));
	const human = FACE.has(p.head);
	const eye = EYE[p.eyeColor];
	const y = 21;
	if (p.eyes === "glow" || p.head === "metal" || p.head === "skull") {
		if (p.eyes !== "closed" || !human) {
			pic.pair([[17, y], [18, y], [19, y], [20, y], [17, y + 1], [20, y + 1]], mix(eye, "#ffffff", 0.25));
			pic.pair([[18, y + 1], [19, y + 1]], "#ffffff");
			if (human) pic.pair([[16, y], [21, y], [18, y - 1], [19, y - 1], [18, y + 2], [19, y + 2]], mix(c.base, eye, 0.5));
		}
	} else if (p.eyes === "closed") pic.pair([[17, y], [18, y + 1], [19, y + 1], [20, y]], c.line);
	else {
		const tall = p.eyes === "wide";
		const top = tall ? y - 1 : y;
		pic.pair([[17, top - 1], [18, top - 1], [19, top - 1], [20, top - 1], [16, top]], c.line);
		for (let row = top; row <= y + 1; row++) pic.pair([[17, row], [20, row]], "#f7f4ee");
		for (let row = top; row <= y + 1; row++) pic.dots([[18, row], [19, row], [28, row], [29, row]], eye);
		pic.dots([[19, y], [19, y + 1], [28, y], [28, y + 1]], INK);
		pic.dots([[18, top], [29, top]], mix(eye, "#ffffff", 0.7));
		if (p.eyes === "sly") pic.pair([[17, y], [18, y], [19, y], [20, y]], c.dark);
		if (p.eyes === "stern") pic.pair([[19, y], [20, y]], c.line);
		pic.pair([[18, y + 2], [19, y + 2]], c.shade);
	}
	if (human) {
		const brow = p.hair === "none" ? c.line : ramp(HAIR[p.hairColor]).dark;
		pic.pair(p.eyes === "stern" ? [[16, 17], [17, 17], [18, 18], [19, 18], [20, 19], [21, 19]] : p.eyes === "sly" ? [[16, 18], [17, 17], [18, 17], [19, 18], [20, 18]] : p.eyes === "wide" ? [[16, 18], [17, 17], [18, 17], [19, 17], [20, 17]] : [[16, 19], [17, 18], [18, 18], [19, 18], [20, 18]], brow);
	}
}

function drawScar (pic, p) {
	const c = ramp(skinOf(p));
	if (p.mark === "scar") {
		pic.dots([[29, 16], [29, 17], [28, 18], [28, 19], [28, 24], [27, 25], [27, 26]], mix(c.base, "#e8b0a4", 0.75));
		pic.dots([[30, 17], [29, 19], [29, 24], [28, 26]], c.dark);
	}
}

function drawMouth (pic, kind, c) {
	const lip = mix(c.dark, "#7a1f2a", 0.45);
	if (kind === "calm") pic.dots([[21, 29], [22, 29], [23, 29], [24, 29], [25, 29], [26, 29]], lip);
	if (kind === "serious") pic.dots([[20, 30], [21, 29], [22, 29], [23, 29], [24, 29], [25, 29], [26, 29], [27, 30]], lip);
	if (kind === "smile") pic.dots([[20, 28], [21, 29], [22, 30], [23, 30], [24, 30], [25, 30], [26, 29], [27, 28]], lip);
	if (kind === "grin") {
		pic.fill(box(21, 28, 26, 29), "#f7f3ea");
		pic.dots([[20, 27], [20, 28], [21, 30], [22, 30], [23, 30], [24, 30], [25, 30], [26, 30], [27, 28], [27, 27], [21, 27], [22, 27], [23, 27], [24, 27], [25, 27], [26, 27]], lip);
	}
	if (kind === "tusks") {
		pic.dots([[20, 29], [21, 29], [22, 29], [23, 29], [24, 29], [25, 29], [26, 29], [27, 29]], lip);
		pic.pair([[20, 28], [20, 27], [21, 28]], "#f4eeda");
		pic.pair([[19, 28], [19, 27]], c.dark);
	}
	if (kind === "fangs") {
		pic.dots([[20, 28], [21, 28], [22, 28], [23, 28], [24, 28], [25, 28], [26, 28], [27, 28]], lip);
		pic.pair([[21, 29], [21, 30]], "#ffffff");
		pic.pair([[22, 29], [23, 29]], mix(lip, "#000000", 0.35));
	}
	pic.dots([[23, 31], [24, 31]], c.shade);
}

// --- Hair and beard -------------------------------------------------------------------------------------------

/** The hair on the head: the head, a little larger, above a line. The line goes through points from left to right. */
function cap (head, size, up, points) {
	const lineAt = x => {
		const i = points.findIndex(([px]) => px >= x);
		if (i <= 0) return points[i === 0 ? 0 : points.length - 1][1];
		const [ax, ay] = points[i - 1];
		const [bx, by] = points[i];
		return ay + ((by - ay) * (x - ax)) / (bx - ax || 1);
	};
	return cut(grow(HEADS[head], size, up), (x, y) => y <= lineAt(x));
}
const PARTING = [[10, 30], [14, 26], [15, 20], [18, 17], [23, 13], [24, 13], [29, 17], [32, 20], [33, 26], [37, 30]];
const FRINGE = [[10, 23], [14, 22], [15, 18], [17, 16], [18, 18], [20, 16], [22, 18], [24, 16], [26, 18], [28, 16], [30, 18], [32, 17], [33, 22], [37, 23]];
const CLOSE = [[10, 20], [14, 20], [15, 16], [18, 14], [29, 14], [32, 16], [33, 20], [37, 20]];
const SWEPT = [[10, 24], [14, 23], [15, 19], [17, 14], [22, 14], [28, 17], [32, 19], [33, 23], [37, 24]];

/** `front` stands before the head and `behind` stands behind it. */
const HAIRS = {
	crew: h => ({front: cap(h, 1, 0, CLOSE)}),
	short: h => ({front: cap(h, 1, 2, FRINGE)}),
	swept: h => ({front: join(cap(h, 1, 2, SWEPT), poly([[14, 13], [18, 6.5], [28, 5.5], [35, 11], [33, 15], [24, 11]]))}),
	curly: h => ({front: join(cap(h, 1, 1, FRINGE), ...[[13, 18], [13.4, 13], [17, 9], [22, 7], [27, 7.4], [31.4, 10], [34.6, 14], [35, 19]].map(([x, y]) => disc(x, y, 3.4)))}),
	wild: h => ({front: join(cap(h, 1, 2, FRINGE), ...[[13, 19, 6, 17], [13, 15, 6, 8], [17, 11, 13, 2], [22, 9, 22, 0], [27, 9, 31, 1], [32, 12, 40, 5], [34, 16, 42, 15]].map(([x, y, tx, ty]) => poly([[x - 3, y + 2], [tx, ty], [x + 4, y + 1], [x + 1, y + 5]]))), behind: poly([[10, 18], [8, 33], [14, 31], [34, 31], [40, 33], [38, 18]])}),
	bob: h => ({front: cap(h, 2, 1, PARTING), behind: join(cut(grow(HEADS[h], 3, 0), (x, y) => y < 32), box(11, 20, 36, 32))}),
	long: h => ({front: cap(h, 2, 1, PARTING), behind: poly([[11, 14], [37, 14], [39, 30], [41, 45], [33, 47], [15, 47], [7, 45], [9, 30]])}),
	braids: h => ({front: cap(h, 2, 0, PARTING), over: both(join(...[27, 30.6, 34.2, 37.8, 41].map((y, i) => disc(11.5 - i * 0.2, y, 2.7, 2.4)))), ties: both(box(10, 43, 12, 44))}),
	ponytail: h => ({front: cap(h, 1, 1, SWEPT), behind: poly([[29, 8], [38, 6], [43, 14], [42, 27], [38, 34], [38, 24], [35, 14]])}),
	bun: h => ({front: join(cap(h, 1, 1, CLOSE)), behind: disc(24, 6.4, 5.4, 4.6)}),
	mohawk: h => ({front: poly([[20.5, 16], [18.5, 7], [20, 1], [28, 1], [29.5, 7], [27.5, 16], [24, 14.5]]), shaved: cap(h, 0, 0, CLOSE)}),
	undercut: h => ({front: join(cap(h, 1, 2, [[10, 13], [17, 13], [20, 14], [27, 16], [31, 21], [33, 30], [37, 30]]), poly([[31, 14], [37, 17], [37, 30], [33, 31], [32, 22]])), shaved: cap(h, 0, 0, CLOSE)}),
};

const hairOf = once((kind, head) => HAIRS[kind]?.(head) || {});

const beardMask = once((head, kind) => {
	const h = HEADS[head];
	const jaw = cut(grow(h, 1), (x, y) => y >= 25 && (y >= 31 || Math.abs(x - 23.5) >= 4 + (31 - y) * 0.45 || y === 27));
	const whiskers = both(poly([[24, 27], [24, 29], [20, 30], [17, 29], [20, 27]]));
	if (kind === "moustache") return whiskers;
	if (kind === "goatee") return join(whiskers, rows(31, [3, 4, 4, 3, 2, 1]), both(box(20, 29, 20, 32)));
	if (kind === "short") return cut(jaw, (x, y) => y !== 27 || Math.abs(x - 23.5) < 5);
	if (kind === "full") return join(jaw, whiskers, rows(31, [9, 9, 9, 8, 8, 7, 6, 4, 2]));
	if (kind === "braided") return join(jaw, whiskers, rows(31, [9, 9, 8, 8, 7, 6]), both(join(disc(20.5, 38, 2.4), disc(20.8, 42, 2))));
	return null;
});

// --- Clothes ----------------------------------------------------------------------------------------------------

const NECK = box(20, 31, 27, 38);
const BODY = both(poly([[24, 35.5], [19.5, 36], [12, 38.5], [6.5, 41.5], [4, 48.5], [24, 48.5]]));
const WIDE = both(poly([[24, 35], [18, 35.5], [10, 37], [4, 40.5], [1.5, 48.5], [24, 48.5]]));
const OPENING = both(poly([[24, 41], [19.5, 35], [24, 34]]));

const OUTFITS = {
	tunic (pic, a, b) {
		pic.paint(without(BODY, OPENING), a);
		pic.paint(without(both(stroke([[24, 42], [18.6, 35.4]], 2.4)), OPENING), b, {line: false, depth: 1});
		pic.pair([[23, 44], [23, 46]], ramp(b).light);
	},
	leather (pic, a, b) {
		pic.paint(without(BODY, OPENING), LEATHER);
		pic.paint(cut(BODY, (x, y) => Math.abs(x - 23.5) > 13), a);
		pic.paint(stroke([[13, 37], [32, 49]], 2.6), mix(LEATHER, "#120f22", 0.35), {depth: 1});
		pic.dots([[22, 42], [23, 43]], BRASS);
		pic.paint(both(stroke([[23, 41], [18.6, 35.6]], 1.8)), b, {line: false, depth: 1});
	},
	chain (pic, a, b) {
		pic.paint(BODY, "#8a93a3");
		for (let y = 36; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (has(BODY, x, y) && (x + (y % 2) * 2) % 4 === 0) pic.dot(x, y, y % 2 ? "#5b6373" : "#c3cad6");
		pic.paint(cut(BODY, (x, y) => Math.abs(x - 23.5) < 7 && y > 38), a);
		pic.fill(cut(BODY, (x, y) => Math.abs(x - 23.5) < 1 && y > 39), ramp(b).base);
		pic.fill(box(20, 43, 27, 44), ramp(b).base);
	},
	plate (pic, a, b) {
		pic.paint(BODY, STEEL);
		pic.paint(both(disc(9.5, 43, 7, 5.6)), STEEL);
		pic.pair([[23, 38], [23, 39], [23, 40], [23, 41], [23, 42], [23, 43], [23, 44], [23, 45], [23, 46], [23, 47]], ramp(STEEL).dark);
		pic.paint(both(stroke([[24, 38.5], [17, 36.6]], 2.4)), a, {depth: 1});
		pic.pair([[8, 40], [6, 43], [11, 41]], BRASS);
		pic.fill(both(box(16, 45, 21, 45)), ramp(b).base);
	},
	robe (pic, a, b) {
		pic.paint(WIDE, a);
		pic.paint(both(poly([[24, 48.5], [24, 43], [18.5, 35], [15, 36], [20, 48.5]])), b, {depth: 1});
		pic.pair([[11, 41], [10, 44], [9, 47], [14, 43], [14, 46]], ramp(a).dark);
	},
	fur (pic, a, b) {
		pic.paint(BODY, b);
		const pelt = both(join(...[[20, 38], [16.5, 38.6], [13, 40], [9.6, 41.6], [6.5, 44], [19, 41], [14, 43], [10, 45]].map(([x, y]) => disc(x, y, 3.2, 3))));
		pic.paint(pelt, mix(a, "#80613f", 0.55));
		pic.pair([[18, 39], [15, 41], [11, 43], [8, 44], [16, 39], [12, 41]], ramp(mix(a, "#80613f", 0.55)).shine);
	},
	coat (pic, a, b) {
		pic.paint(BODY, b);
		pic.pair([[23, 42], [23, 45]], BRASS);
		pic.paint(both(poly([[18.5, 34], [20.5, 48.5], [3.5, 48.5], [6, 41], [12, 38]])), a);
		pic.paint(both(poly([[19, 33.5], [21.5, 43], [15, 41], [16, 36]])), mix(a, "#ffffff", 0.14), {depth: 1});
	},
	vest (pic, a, b) {
		pic.paint(BODY, "#e8e1cf");
		pic.paint(both(poly([[17.5, 36], [24, 45], [24, 48.5], [12, 48.5], [13, 38]])), a);
		pic.pair([[23, 46]], BRASS);
		pic.paint(both(poly([[24, 40], [18.4, 35], [17, 38], [22, 42]])), "#f3eedf", {depth: 1});
		pic.fill(both(box(13, 44, 16, 44)), ramp(b).base);
	},
	wrap (pic, a, b, skin) {
		pic.paint(BODY, skin);
		pic.paint(without(BODY, poly([[16, 34], [31.5, 34], [24, 46]])), a);
		pic.paint(stroke([[31, 35], [15, 49]], 3), b, {depth: 1});
	},
};

const HATS = {
	hood: {brim: 0, draw (pic, a) {
		const outer = join(poly([[24, 3], [15, 7], [10, 15], [9, 28], [12, 38], [36, 38], [39, 28], [38, 15], [33, 7]]));
		pic.paint(without(outer, join(disc(24, 24, 11, 13), box(15, 26, 32, 38))), a);
	}},
	wizard: {brim: 16, draw (pic, a, b) {
		pic.paint(poly([[14, 14], [19, 4], [29, 0], [37, 2.5], [30, 4.5], [34, 14]]), a);
		pic.paint(disc(24, 15, 17, 2.8), a);
		pic.fill(box(15, 11, 32, 12), ramp(b).base);
		pic.fill(box(22, 11, 25, 12), BRASS);
		pic.dots([[24, 6], [23, 7], [24, 7], [25, 7], [24, 8], [28, 9], [20, 9]], ramp(BRASS).light);
	}},
	helm: {brim: 17, draw (pic, a) {
		pic.paint(cut(disc(24, 18, 13, 13), (x, y) => y <= 17), STEEL);
		pic.paint(both(poly([[11, 17], [15.5, 17], [16, 30], [12.5, 28]])), STEEL, {depth: 1});
		pic.paint(box(22, 5, 25, 25), mix(STEEL, "#ffffff", 0.2), {depth: 1});
		pic.fill(box(12, 16, 35, 17), BRASS);
		pic.paint(poly([[20, 6], [22, 0], [28, 0], [30, 5], [27, 6]]), a, {depth: 1});
	}},
	horned: {brim: 17, draw (pic) {
		pic.paint(both(stroke([[14, 14], [8, 12], [5, 7], [6.4, 1.6]], 4)), BONE);
		pic.paint(cut(disc(24, 18, 12.6, 12), (x, y) => y <= 17), mix(LEATHER, STEEL, 0.45));
		pic.fill(box(12, 15, 35, 17), ramp(STEEL).shade);
		pic.pair([[14, 16], [18, 16], [22, 16]], ramp(STEEL).shine);
		pic.fill(box(23, 6, 24, 14), ramp(STEEL).light);
	}},
	crown: {draw (pic, a) {
		pic.paint(poly([[13.5, 14], [12.5, 4.5], [17.5, 9], [20.5, 3], [24, 8], [27.5, 3], [30.5, 9], [35.5, 4.5], [34.5, 14]]), BRASS);
		pic.pair([[17, 11], [18, 11], [17, 12], [18, 12], [23, 11], [23, 12]], ramp(a).light);
	}},
	circlet: {draw (pic, a) {
		pic.paint(cut(box(13, 15, 34, 16), (x, y) => (Math.abs(x - 23.5) > 7 ? y === 15 : y === 16)), BRASS, {flat: true});
		pic.paint(poly([[24, 13], [26.4, 16], [24, 19.4], [21.6, 16]]), mix(a, "#ffffff", 0.25), {depth: 1});
	}},
	bandana: {brim: 16, draw (pic, a, b) {
		pic.paint(poly([[34, 14], [41, 12], [40, 17], [43, 22], [36, 19]]), a, {depth: 1});
		pic.paint(cut(disc(24, 18, 11.6, 10), (x, y) => y <= 16), a);
		pic.dots([[17, 13], [21, 11], [25, 13], [29, 11], [31, 14], [20, 15], [27, 15]], ramp(b).light);
	}},
	feather: {brim: 14, draw (pic, a, b) {
		pic.paint(stroke([[31, 11], [37, 5], [43, 3.4]], 3.4), mix(b, "#ffffff", 0.3), {depth: 1});
		pic.paint(poly([[13, 14], [15, 6], [23, 4], [32, 6.5], [35, 14]]), a);
		pic.paint(poly([[8, 12], [20, 13.6], [38, 12.6], [39, 15], [24, 17], [10, 16]]), a);
		pic.fill(box(15, 11, 33, 12), ramp(LEATHER).dark);
	}},
	wreath: {draw (pic, a) {
		pic.paint(both(join(...[[13, 17], [14.6, 13.6], [17.6, 11.4], [21, 10.4]].map(([x, y]) => disc(x, y, 2.4, 1.9)))), "#4f8d45", {depth: 1});
		pic.pair([[15, 13], [15, 14], [16, 13], [22, 10], [22, 9]], mix(a, "#ffffff", 0.35));
	}},
};

const NECKS = {
	cloak (pic, a, b) {
		pic.paint(both(poly([[20, 34], [14, 35.5], [5, 39.5], [1.5, 48.5], [12, 48.5], [15, 41]])), b);
		pic.paint(disc(24, 38.6, 2.6), BRASS, {depth: 1});
		pic.pair([[21, 37], [20, 37], [19, 36]], BRASS);
	},
	scarf (pic, a, b) {
		pic.paint(poly([[27, 38], [32, 38], [35, 48.5], [28, 48.5]]), b);
		pic.paint(disc(24, 36, 9.4, 3.6), b);
		pic.dots([[18, 36], [21, 37], [25, 37], [28, 36], [30, 43], [31, 46]], ramp(b).dark);
	},
	amulet (pic, a, b) {
		pic.pair([[18, 37], [19, 39], [20, 40], [21, 41], [22, 42]], BRASS);
		pic.paint(disc(24, 44, 3), BRASS, {depth: 1});
		pic.pair([[23, 43], [23, 44]], mix(b, "#ffffff", 0.3));
	},
	pauldrons (pic, a) {
		const metal = mix(STEEL, a, 0.18);
		pic.paint(both(poly([[14, 38], [16, 45], [15, 48.5], [2, 48.5], [3, 44]])), mix(metal, "#120f22", 0.12));
		pic.paint(both(poly([[15.5, 36.5], [17, 43], [2.5, 45.5], [4, 40.5], [9, 37]])), metal);
		pic.fill(both(stroke([[16.4, 42.6], [3, 44.8]], 1)), BRASS);
		pic.pair([[7, 40], [8, 39], [9, 39]], ramp(metal).shine);
	},
	beads (pic, a, b) {
		pic.pair([[18, 37], [18, 39], [19, 41], [21, 43], [23, 44]], ramp(b).light);
		pic.pair([[17, 37], [17, 39], [18, 41], [20, 43], [23, 45]], ramp(b).dark);
		pic.pair([[18, 38], [19, 40], [20, 42], [22, 44]], BONE);
	},
};

/** The gear stands behind the shoulders. */
const GEARS = {
	sword (pic) {
		pic.paint(poly([[42.5, 0], [45, 4], [42.6, 31], [37.4, 31], [39.8, 4]]), STEEL, {depth: 1});
		pic.fill(stroke([[42.3, 5], [40.2, 29]], 1), ramp(STEEL).shade);
		pic.paint(stroke([[40, 33], [38.6, 44]], 3), LEATHER, {depth: 1});
		pic.paint(stroke([[34.4, 31.6], [46, 32.8]], 3), BRASS, {depth: 1});
	},
	swords (pic, a) {
		for (const flip of [false, true]) {
			const at = m => (flip ? mirror(m) : m);
			pic.paint(at(stroke([[33, 38], [40.6, 14]], 2.4)), LEATHER, {depth: 1});
			pic.paint(at(stroke([[35.6, 12], [45, 15]], 2.4)), BRASS, {depth: 1});
			pic.paint(at(stroke([[41, 12], [42.6, 6.4]], 2.4)), a, {depth: 1});
			pic.paint(at(disc(43.2, 5, 1.8)), BRASS, {depth: 1});
		}
	},
	axe (pic) {
		pic.paint(stroke([[37, 46], [41, 3]], 2.4), WOOD, {depth: 1});
		pic.paint(poly([[40, 6], [33, 3], [33.6, 17], [39.4, 14]]), STEEL);
		pic.paint(poly([[42, 6], [47.6, 5], [47, 15], [41, 14]]), STEEL);
	},
	hammer (pic, a) {
		pic.paint(stroke([[38, 46], [40.6, 6]], 2.6), WOOD, {depth: 1});
		pic.paint(box(34, 4, 46, 11), STEEL);
		pic.fill(box(39, 4, 41, 11), ramp(a).base);
	},
	spear (pic, a) {
		pic.paint(stroke([[39, 48], [41, 8]], 2), WOOD, {depth: 1});
		pic.paint(poly([[41.4, 0], [44.6, 7], [41.2, 12], [38, 7]]), STEEL, {depth: 1});
		pic.paint(poly([[40.4, 13], [46, 16], [40.4, 21]]), a, {depth: 1});
	},
	bow (pic) {
		pic.fill(stroke([[36.6, 3], [36.6, 44]], 1), "#f3eedd");
		pic.paint(stroke([[36, 2], [40.4, 5], [43.6, 13], [42.4, 22], [43.6, 31], [40.4, 41], [36, 45]], 3), "#a5703a", {depth: 1});
		pic.paint(box(41, 19, 43, 25), LEATHER, {depth: 1});
		for (const [x, y] of [[4, 11], [8, 8]]) {
			pic.paint(stroke([[x + 1, y], [x + 7, 40]], 1.4), WOOD, {depth: 1});
			pic.paint(poly([[x - 1, y - 5], [x + 2.6, y - 6], [x + 3.4, y + 2], [x, y + 2.6]]), "#e9e6e0", {depth: 1});
		}
	},
	staff (pic, a, b) {
		pic.paint(stroke([[39, 48], [40.4, 12]], 2.4), WOOD, {depth: 1});
		pic.paint(stroke([[40, 13], [36.6, 9], [37.6, 3.6], [42, 2], [45.6, 5.6]], 2), WOOD, {depth: 1});
		pic.paint(disc(41.4, 7.6, 2.8), mix(b, "#ffffff", 0.35), {depth: 1});
	},
	lute (pic, a) {
		pic.paint(stroke([[36, 34], [42.6, 7]], 3), mix(WOOD, "#120f22", 0.3), {depth: 1});
		pic.paint(poly([[40.4, 7], [41.4, 1], [46.4, 2], [45, 8.4]]), WOOD, {depth: 1});
		pic.fill(box(44, 3, 46, 3), BRASS);
		pic.paint(disc(37, 38, 8, 9), mix(WOOD, a, 0.25));
	},
	book (pic, a, b) {
		pic.paint(poly([[34, 21], [45, 19], [46.6, 34], [35.6, 36]]), b);
		pic.fill(poly([[36, 34.6], [46, 33], [46, 34.4], [36.4, 36]]), "#efe6cc");
		pic.dots([[40, 26], [41, 26], [39, 27], [42, 27], [40, 28], [41, 28]], BRASS);
		pic.dots([[32, 16], [38, 14], [44, 13], [47, 17]], mix(b, "#ffffff", 0.6));
	},
};

const BACKS = {
	feathers (pic) {
		const wing = join(poly([[18, 36], [10, 20], [3, 10], [0, 9], [0, 34], [8, 42]]), poly([[3, 10], [-1, 3], [-1, 20]]));
		pic.paint(both(wing), "#e6e3e0");
		for (const [x1, y1, x2, y2] of [[1, 16, 11, 32], [0, 23, 9, 36], [0, 30, 7, 39], [5, 14, 13, 30]]) pic.fill(both(stroke([[x1, y1], [x2, y2]], 1)), "#a9a6b8");
	},
	bat (pic, a) {
		const wing = poly([[18, 38], [12, 18], [4, 5], [-1, 12], [-1, 36], [4, 31], [8, 38], [12, 34]]);
		pic.paint(both(wing), mix(a, "#2a1f38", 0.6));
		pic.fill(both(join(stroke([[14, 30], [4, 6]], 1), stroke([[14, 31], [1, 20]], 1), stroke([[14, 33], [4, 31]], 1))), mix(a, "#120f22", 0.75));
	},
};

// --- What stands behind the character ------------------------------------------------------------------------------

function drawScene (pic, kind, color) {
	const c = ramp(color);
	const dither = (x, y, v) => (v * 4 + [0, 2, 3, 1][(x % 2) + (y % 2) * 2]) / 4;
	const bands = colors => {
		for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) pic.dot(x, y, colors[Math.max(0, Math.min(colors.length - 1, Math.floor(dither(x, y, (y / SIZE) * colors.length) - 0.4)))]);
	};
	const pale = mix(color, "#f4ead2", 0.55);
	if (kind === "plain") bands([mix(color, "#f4ead2", 0.42), pale, mix(color, "#f4ead2", 0.68)]);
	if (kind === "sunset") {
		bands([c.dark, c.base, mix(color, "#f0924a", 0.6), "#f5b75c", "#f9d98a"]);
		pic.fill(disc(11, 25, 6), "#fff0bd");
		pic.fill(both(poly([[-1, 49], [-1, 36], [8, 31], [16, 38], [24, 34], [24, 49]])), mix(color, "#120f22", 0.6));
	}
	if (kind === "night") {
		bands(["#12142e", "#1a1e42", mix(color, "#1a1e42", 0.72), mix(color, "#1a1e42", 0.5)]);
		pic.dots([[4, 6], [12, 3], [19, 8], [30, 4], [43, 14], [3, 20], [8, 13], [45, 25], [39, 20], [2, 31]], "#f5f1d8");
		pic.dots([[6, 27], [36, 2], [46, 7], [14, 17]], "#9fa8d8");
		pic.fill(without(disc(8, 9, 5), disc(10.4, 7.6, 4.6)), "#f7edc0");
	}
	if (kind === "forest") {
		bands([mix(color, "#dcebc6", 0.62), mix(color, "#b9d3a0", 0.6), mix(color, "#8fb27c", 0.6)]);
		for (const [x, y, s, tone] of [[2, 12, 9, "#5d8a58"], [44, 10, 10, "#5d8a58"], [11, 19, 7, "#3f6d45"], [36, 21, 7, "#3f6d45"]]) for (let i = 0; i < 3; i++) pic.fill(poly([[x, y + i * 7 - 6], [x - s * (0.6 + i * 0.25), y + i * 7 + 7], [x + s * (0.6 + i * 0.25), y + i * 7 + 7]]), tone);
		pic.fill(box(0, 38, 47, 47), "#365c3a");
	}
	if (kind === "peaks") {
		bands([mix(color, "#cfe2f3", 0.55), mix(color, "#e3edf6", 0.7), "#eef3f7"]);
		for (const [x, y, s] of [[8, 11, 15], [40, 7, 18], [25, 18, 14]]) {
			pic.fill(poly([[x, y], [x - s, 49], [x + s, 49]]), mix(color, "#6d7c93", 0.7));
			pic.fill(poly([[x, y], [x + s, 49], [x + 2, 49]]), mix(color, "#4a566c", 0.7));
			pic.fill(poly([[x, y], [x - 3, y + 7], [x - 1, y + 6], [x + 1, y + 8], [x + 3, y + 7]]), "#ffffff");
		}
	}
	if (kind === "cave") {
		pic.fill(box(0, 0, 47, 47), mix(color, "#2a2733", 0.75));
		for (let y = 0; y < SIZE; y += 6) {
			pic.fill(box(0, y, 47, y), mix(color, "#17151f", 0.8));
			for (let x = (y / 6) % 2 ? 4 : 0; x < SIZE; x += 9) pic.fill(box(x, y, x, y + 5), mix(color, "#17151f", 0.8));
		}
		pic.fill(disc(7, 13, 6, 7), mix(color, "#c0722c", 0.55));
		pic.fill(poly([[7, 7], [10, 13], [7, 17], [4, 13]]), "#f3a33a");
		pic.fill(poly([[7, 11], [8.6, 14], [7, 17], [5.4, 14]]), "#fff0a8");
		pic.fill(box(6, 17, 7, 22), WOOD);
	}
	if (kind === "flames") {
		bands(["#2c1420", "#4c1a22", "#7c2a22"]);
		for (const [w, tone] of [[1, "#b8391f"], [0.72, "#ea7c25"], [0.42, "#fbd25a"]]) for (const [x, y] of [[2, 13], [10, 22], [17, 10], [31, 12], [39, 20], [46, 9]]) pic.fill(poly([[x + 1, 49 - (49 - y) * w], [x - 6 * w, 36], [x - 5 * w, 49], [x + 6 * w, 49], [x + 5 * w, 34]]), tone);
	}
	if (kind === "arcane") {
		bands([mix(color, "#17122b", 0.72), mix(color, "#17122b", 0.55), mix(color, "#17122b", 0.72)]);
		const glow = mix(color, "#ffffff", 0.5);
		pic.fill(without(disc(24, 22, 22), disc(24, 22, 20.8)), glow);
		pic.fill(without(disc(24, 22, 18), disc(24, 22, 17.2)), mix(color, "#ffffff", 0.2));
		pic.pair([[6, 8], [5, 9], [7, 9], [6, 10], [2, 22], [3, 21], [3, 23], [4, 22], [8, 36], [9, 35], [7, 35], [8, 34]], "#ffffff");
	}
	if (kind === "sea") {
		bands([mix(color, "#bfe3ef", 0.6), mix(color, "#dff1f2", 0.72), mix(color, "#f7efd6", 0.75)]);
		pic.fill(box(0, 27, 47, 47), mix(color, "#1f6b8f", 0.75));
		for (let y = 28; y < SIZE; y += 4) for (let x = (y % 8) / 2; x < SIZE; x += 8) pic.fill(box(x, y, x + 3, y), "#a9dbe6");
		pic.fill(poly([[5, 26], [15, 26], [13, 29], [7, 29]]), WOOD);
		pic.fill(poly([[10, 14], [10, 25], [16, 25]]), "#f5f0e0");
		pic.fill(poly([[9, 16], [9, 25], [4, 25]]), "#ddd5c0");
	}
	if (kind === "rays") {
		for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) pic.dot(x, y, Math.floor(((Math.atan2(y - 24.3, x - 23.5) + Math.PI) / Math.PI) * 9) % 2 ? mix(color, "#fff0c4", 0.62) : mix(color, "#fff0c4", 0.36));
	}
}

// --- The whole picture ------------------------------------------------------------------------------------------

/** A hat covers the hair above its brim. A hood covers all of it but the part in front of the face. */
function underHat (m, hat) {
	const brim = HATS[hat]?.brim;
	return hat === "hood" ? cut(m, (x, y) => ((x - 23.5) / 11) ** 2 + ((y - 23.5) / 13) ** 2 <= 1) : brim ? cut(m, (x, y) => y >= brim - 2) : m;
}

/** The hair that hangs behind the head. */
function drawHairBehind (pic, p) {
	const {behind} = hairOf(p.hair, p.head);
	if (behind && p.hat !== "hood") pic.paint(underHat(behind, p.hat), mix(HAIR[p.hairColor], "#231a45", 0.2));
}

/** Hair that is cut to the skin, at the sides of the head. */
function drawShaved (pic, p) {
	const {shaved} = hairOf(p.hair, p.head);
	if (shaved) pic.fill(cut(shaved, (x, y) => has(HEADS[p.head], x, y) && (x + y) % 2 === 0), mix(skinOf(p), HAIR[p.hairColor], 0.6));
}

function drawHairFront (pic, p) {
	const hair = hairOf(p.hair, p.head);
	const hairColor = HAIR[p.hairColor];
	if (hair.front) {
		const front = underHat(hair.front, p.hat);
		pic.paint(front, hairColor);
		if (p.hat !== "hood") {
			// Some strands, so that the hair is no smooth cap.
			const c = ramp(hairColor);
			for (const [x, y] of [[17, 12], [18, 11], [19, 10], [20, 10], [21, 9], [16, 13], [22, 9]]) if (has(front, x, y)) pic.dot(x, y, c.shine);
			for (const [x, y] of [[27, 11], [28, 12], [29, 13], [30, 14], [24, 11], [25, 12]]) if (has(front, x, y)) pic.dot(x, y, c.shade);
		}
	}
	if (hair.over) {
		pic.paint(hair.over, hairColor, {depth: 1});
		pic.fill(hair.ties, BRASS);
	}
}

function drawBeard (pic, p) {
	const hairColor = HAIR[p.hairColor];
	if (p.beard === "stubble") pic.fill(cut(beardMask(p.head, "short"), (x, y) => (x + y) % 2 === 0 && has(HEADS[p.head], x, y)), mix(skinOf(p), hairColor, 0.5));
	const beard = beardMask(p.head, p.beard);
	if (!beard) return;
	pic.paint(beard, hairColor);
	// The mouth stays visible in a large beard.
	if (p.beard !== "moustache" && p.beard !== "goatee") pic.fill(box(22, 30, 25, 30), mix(hairColor, "#3a0f18", 0.7));
	if (p.beard === "braided") pic.pair([[19, 40], [20, 40], [21, 40]], BRASS);
	if (p.mouth === "tusks") pic.pair([[20, 28], [20, 27], [21, 28]], "#f4eeda");
}

/** The marks that a character wears over the hair. */
function drawWorn (pic, p) {
	if (p.mark === "patch") {
		pic.fill(cut(HEADS[p.head], (x, y) => Math.abs(y - (12 + (x - 14) * 0.55)) < 0.8), INK);
		pic.paint(disc(28.6, 21.6, 3.2, 3), "#33303b", {depth: 1});
	}
	if (p.mark === "glasses") {
		pic.pair([16, 17, 18, 19, 20, 21].flatMap(x => [[x, 19], [x, 24]]).concat([20, 21, 22, 23].flatMap(y => [[15, y], [22, y]])), BRASS);
		pic.pair([[23, 21], [14, 21]], BRASS);
		pic.dots([[17, 20], [16, 21], [28, 20], [27, 21]], "#ffffff");
	}
}

function drawHorns (pic, p) {
	const horns = HORNS[p.horns];
	if (!horns) return;
	pic.paint(horns, p.horns === "antlers" ? "#a88455" : mix(BONE, "#4b3b3b", p.horns === "small" ? 0.1 : 0.35));
	if (p.horns === "ram" || p.horns === "curved") pic.pair([[13, 11], [10, 9], [9, 12], [9, 15], [9, 18]].filter(([x, y]) => has(horns, x, y)), "#6b5a50");
}

/** The colors of all pixels, row by row, for a finished set of parts as `avatarFor` returns it. */
export function drawAvatar (p) {
	const pic = new Picture();
	const a = CLOTH[p.color1];
	const b = CLOTH[p.color2];
	const skin = skinOf(p);

	drawScene(pic, p.scene, CLOTH[p.sceneColor]);
	BACKS[p.back]?.(pic, a);
	GEARS[p.gear]?.(pic, a, b);
	drawHairBehind(pic, p);
	if (p.neck === "cloak") pic.paint(both(poly([[24, 32], [16, 32], [9, 38], [24, 42]])), mix(b, "#120f22", 0.35));
	pic.paint(NECK, skin);
	pic.fill(cut(NECK, (x, y) => y <= 35), ramp(skin).dark);
	OUTFITS[p.outfit](pic, a, b, skin);
	NECKS[p.neck]?.(pic, a, b);

	drawHead(pic, p);
	drawShaved(pic, p);
	drawFace(pic, p);
	if (FACE.has(p.head)) drawBeard(pic, p);
	drawHairFront(pic, p);
	drawWorn(pic, p);
	drawHorns(pic, p);
	HATS[p.hat]?.draw(pic, a, b);
	return pic.px;
}

// --- One part alone, for the buttons of the editor --------------------------------------------------------------

/** The head without a color of its own. It only shows where the part sits. */
export const GHOST = "rgba(128, 132, 145, 0.28)";

/** What a button shows of the picture, as [x, y, width, height]. The same for most values, so they compare well. */
const PART_VIEWS = {
	head: [8, 4, 32, 32], ears: [2, 9, 44, 26], horns: [3, 0, 42, 32], eyes: [14, 15, 20, 11], mouth: [16, 23, 16, 11], mark: [12, 10, 24, 23],
	hair: [3, 0, 42, 48], beard: [10, 17, 28, 30], hat: [2, 0, 44, 44], outfit: [2, 31, 44, 17], neck: [0, 30, 48, 18],
	gear: [0, 0, 48, 48], back: [0, 0, 48, 48], scene: [0, 0, 48, 48],
};
/** Values that are much larger or smaller than the others of their part. The shape of the view stays the same. */
const VALUE_VIEWS = {head: {dragon: [2, 0, 44, 44], bird: [6, 0, 36, 36]}, neck: {amulet: [8, 35, 32, 12], beads: [8, 35, 32, 12]}, gear: {book: [21, 11, 27, 27]}};
export const partView = (part, value) => VALUE_VIEWS[part]?.[value] || PART_VIEWS[part];

/** The pixels of one part alone, as `drawAvatar` paints it. A pixel without a color is null. */
export function drawPart (p, part) {
	const pic = new Picture();
	const a = CLOTH[p.color1];
	const b = CLOTH[p.color2];
	const head = HEADS[p.head];
	// Without a hat, so that the hat does not cover the hair.
	const bare = {...p, hat: "none", ears: "none", mark: "none", mouth: "none", beard: "none"};
	const ghost = () => pic.fill(head, GHOST);
	const draw = {
		scene: () => drawScene(pic, p.scene, CLOTH[p.sceneColor]),
		back: () => BACKS[p.back]?.(pic, a),
		gear: () => GEARS[p.gear]?.(pic, a, b),
		outfit: () => OUTFITS[p.outfit](pic, a, b, skinOf(p)),
		neck: () => NECKS[p.neck]?.(pic, a, b),
		head: () => {
			drawHead(pic, bare);
			drawFace(pic, {...bare, mouth: "calm"});
		},
		ears: () => {
			if (EARS[p.ears]) drawHead(pic, p);
			pic.fill(head, null);
			ghost();
		},
		eyes: () => {
			drawHead(pic, bare);
			drawEyes(pic, p);
		},
		mouth: () => {
			drawHead(pic, bare);
			drawMouth(pic, p.mouth, ramp(skinOf(p)));
		},
		mark: () => {
			drawHead(pic, bare);
			drawMarkUnder(pic, p);
			drawScar(pic, p);
			drawWorn(pic, p);
		},
		hair: () => {
			drawHairBehind(pic, bare);
			pic.fill(head, null);
			ghost();
			drawShaved(pic, p);
			drawHairFront(pic, bare);
		},
		beard: () => {
			ghost();
			drawBeard(pic, p);
		},
		horns: () => {
			ghost();
			drawHorns(pic, p);
		},
		hat: () => {
			ghost();
			HATS[p.hat]?.draw(pic, a, b);
		},
	};
	draw[part]?.();
	return pic.px;
}
