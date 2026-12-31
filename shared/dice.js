// Dice expression parser and roller.
// Grammar (whitespace ignored): term (("+"|"-") term)*
//   term := [count] "d" faces [("kh"|"kl") keep] | integer
// The terms at the start can stand in brackets with "*2" behind them: "(1d8+4)*2+1d8". Their total counts twice.
// Hard limits keep the parser safe against abuse (it also runs on the server).

export const DICE_LIMITS = Object.freeze({maxLength: 80, maxTerms: 12, maxCount: 100, maxFaces: 1000, maxConstant: 1000});

/** Its groups are the terms that count twice, and the rest. */
const DOUBLED_RE = /^\(([^()]+)\)\*2([+-].+)?$/;
const TERM_RE = /^(\d*)d(\d+)(?:(kh|kl)(\d+))?$/i;

export class DiceError extends Error {}

/** Parse an expression into terms. Throws DiceError on invalid input. */
export function parseDice (expression) {
	if (typeof expression !== "string") throw new DiceError("Missing expression");
	const expr = expression.replace(/\s+/g, "").replace(/−/g, "-").toLowerCase();
	if (!expr.length || expr.length > DICE_LIMITS.maxLength) throw new DiceError("Invalid expression");
	const [, twice, rest = ""] = DOUBLED_RE.exec(expr) || [];
	const terms = twice ? [...parseTerms(twice).map(term => ({...term, times: 2})), ...(rest ? parseTerms(rest) : [])] : parseTerms(expr);
	if (terms.length > DICE_LIMITS.maxTerms) throw new DiceError("Too many terms");
	return terms;
}

function parseTerms (text) {
	if (!/^[0-9dklh+-]+$/.test(text)) throw new DiceError("Expression contains invalid characters");
	const tokens = text.match(/[+-]?[^+-]+/g) || [];
	if (!tokens.length) throw new DiceError("Invalid expression");
	return tokens.slice(0, DICE_LIMITS.maxTerms + 1).map(tok => {
		const sign = tok.startsWith("-") ? -1 : 1;
		const body = tok.replace(/^[+-]/, "");
		if (/^\d+$/.test(body)) {
			const value = Number(body);
			if (value > DICE_LIMITS.maxConstant) throw new DiceError("Number too large");
			return {type: "const", sign, value};
		}
		const m = TERM_RE.exec(body);
		if (!m) throw new DiceError(`Unknown term: ${body}`);
		const count = m[1] ? Number(m[1]) : 1;
		const faces = Number(m[2]);
		if (count < 1 || count > DICE_LIMITS.maxCount) throw new DiceError("Too many dice");
		if (faces < 2 || faces > DICE_LIMITS.maxFaces) throw new DiceError("Invalid number of faces");
		let keep = null;
		if (m[3]) {
			const n = Number(m[4]);
			if (n < 1 || n > count) throw new DiceError("Invalid keep modifier");
			keep = {mode: m[3], n};
		}
		return {type: "dice", sign, count, faces, keep};
	});
}

/** Default RNG: uniform integer in [1, max] using Web Crypto (browser) or node:crypto (via globalThis.crypto). */
export function cryptoRandInt (max) {
	const c = globalThis.crypto;
	if (!c?.getRandomValues) throw new Error("No secure random number generator available");
	// Rejection sampling to avoid modulo bias.
	const limit = Math.floor(0x100000000 / max) * max;
	const buf = new Uint32Array(1);
	for (;;) {
		c.getRandomValues(buf);
		if (buf[0] < limit) return (buf[0] % max) + 1;
	}
}

/**
 * Roll an expression.
 * @param {string} expression e.g. "1d20+5", "2d6+3", "4d6kh3"
 * @param {{mode?: "normal"|"advantage"|"disadvantage", rand?: (max:number)=>number}} [opts]
 *   mode applies to the first d20 term (single d20 -> 2d20kh1 / 2d20kl1).
 */
export function rollDice (expression, opts = {}) {
	const rand = opts.rand || cryptoRandInt;
	const terms = parseDice(expression);
	const mode = opts.mode || "normal";
	let usedMode = false;

	let total = 0;
	const parts = terms.map(t => {
		const {times = 1} = t;
		const twice = times > 1 ? {times} : {};
		if (t.type === "const") {
			total += t.sign * t.value * times;
			return {type: "const", sign: t.sign, value: t.value, ...twice};
		}
		let {count, keep} = t;
		if (!usedMode && mode !== "normal" && t.faces === 20 && count === 1 && !keep) {
			count = 2;
			keep = {mode: mode === "advantage" ? "kh" : "kl", n: 1};
			usedMode = true;
		}
		const rolls = Array.from({length: count}, () => rand(t.faces));
		let kept = rolls.map((_, i) => i);
		if (keep) {
			const order = rolls.map((v, i) => ({v, i})).sort((a, b) => keep.mode === "kh" ? b.v - a.v : a.v - b.v);
			kept = order.slice(0, keep.n).map(o => o.i).sort((a, b) => a - b);
		}
		const subtotal = kept.reduce((acc, i) => acc + rolls[i], 0);
		total += t.sign * subtotal * times;
		return {type: "dice", sign: t.sign, count, faces: t.faces, rolls, kept, subtotal, ...twice};
	});

	const natural = (() => {
		const d20 = parts.find(p => p.type === "dice" && p.faces === 20);
		if (!d20 || d20.kept.length !== 1) return null;
		return d20.rolls[d20.kept[0]];
	})();

	return {expression: normaliseExpression(expression), mode: usedMode ? mode : "normal", total, parts, natural};
}

/** The other rules for the damage of a critical hit that a table can play. The rule of the books has no name here. */
export const CRITICAL_RULES = ["perkins", "double"];
/** So much longer can the expression of a critical hit get, in characters. */
export const CRITICAL_ROOM = 12;

/** The highest number of each term with dice, added up: 8 for "1d8+4". */
const highest = terms => terms.reduce((sum, {type, sign, count, faces, keep}) => (type === "dice" ? sum + sign * (keep?.n ?? count) * faces : sum), 0);

/**
 * The expression of a critical hit. For "1d8+4", the rule of the books gives "2d8+4", "perkins" gives "8+1d8+4", and "double"
 * gives "(1d8+4)*2". `more` are dice that only a critical hit has, such as "+1d8". They roll once under each rule.
 */
export function criticalDice (expression, {rule = null, more = ""} = {}) {
	const text = normaliseExpression(expression);
	if (rule === "double") return `(${text})*2${more}`;
	if (rule !== "perkins") return `${twiceTheDice(text)}${more}`;
	const most = highest(parseDice(text));
	return `${most ? `${most}${/^[+-]/.test(text) ? "" : "+"}` : ""}${text}${more}`;
}

/** Each number of dice doubles, and the other numbers stay. */
function twiceTheDice (expression) {
	return parseDice(expression).map((t, i) => {
		const sign = t.sign < 0 ? "-" : i ? "+" : "";
		if (t.type === "const") return `${sign}${t.value}`;
		const count = Math.min(DICE_LIMITS.maxCount, 2 * t.count);
		return `${sign}${count}d${t.faces}${t.keep ? `${t.keep.mode}${t.keep.n}` : ""}`;
	}).join("");
}

export function normaliseExpression (expression) {
	return String(expression).replace(/\s+/g, "").replace(/−/g, "-").toLowerCase();
}

/** Build "1d20+5" style expression from a modifier. A modifier with dice is a text such as "+3+1d4". */
export function d20Expr (mod) {
	if (typeof mod === "string") return `1d20${mod}`;
	const m = Number(mod) || 0;
	return m === 0 ? "1d20" : `1d20${m > 0 ? "+" : "-"}${Math.abs(m)}`;
}

/** Human readable summary like "[14, 3] + 5 = 19". */
export function describeRoll (result) {
	const lastTwice = result.parts.filter(p => p.times > 1).length - 1; // they stand at the start
	const segs = result.parts.map((p, i) => {
		const sign = i === 0 ? (p.sign < 0 ? "−" : "") : (p.sign < 0 ? " − " : " + ");
		const [open, close] = [lastTwice >= 0 && i === 0 ? "(" : "", i === lastTwice ? ") × 2" : ""];
		if (p.type === "const") return `${open}${sign}${p.value}${close}`;
		const shown = p.rolls.map((r, idx) => p.kept.includes(idx) ? String(r) : `~${r}~`).join(", ");
		return `${open}${sign}[${shown}]${close}`;
	});
	return `${segs.join("")} = ${result.total}`;
}

const isObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const whole = (v, min, max) => (Number.isSafeInteger(v) && v >= min && v <= max ? v : null);
const MODES = ["advantage", "disadvantage"];

function readPart (p) {
	const sign = p.sign < 0 ? -1 : 1;
	const twice = p.times === 2 ? {times: 2} : {};
	if (p.type === "const") return {type: "const", sign, value: whole(p.value, 0, 1e6) ?? 0, ...twice};
	const numbers = list => (Array.isArray(list) ? list : []).filter(n => Number.isSafeInteger(n)).slice(0, 200);
	return {
		type: "dice",
		sign,
		count: whole(p.count, 0, 200) ?? 0,
		faces: whole(p.faces, 0, DICE_LIMITS.maxFaces) ?? 0,
		rolls: numbers(p.rolls),
		kept: numbers(p.kept),
		subtotal: whole(p.subtotal, -1e6, 1e6) ?? 0,
		...twice,
	};
}

/** The result of `rollDice` from a file or from another browser, built again from its known fields. Null when it is none. */
export function readRollResult (result) {
	const total = whole(result?.total, -1e9, 1e9);
	if (!isObj(result) || total === null) return null;
	return {
		expression: typeof result.expression === "string" ? result.expression.slice(0, 200) : "",
		mode: MODES.includes(result.mode) ? result.mode : "normal",
		total,
		parts: (Array.isArray(result.parts) ? result.parts : []).filter(isObj).slice(0, 20).map(readPart),
		natural: whole(result.natural, 1, 20),
	};
}
