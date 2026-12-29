// The formula for the number of prepared spells, such as "<$level$> + <$wis_mod$>" or "<$level$> / 2 + <$cha_mod$>".
// The text can come from homebrew: this file reads its parts and never runs it as code.
import {ABILITIES} from "../util.js";

/** The value of a formula. A variable that the app does not know is 0, and so is a text with anything else in it. */
export function evalPreparedFormula (formula, level, mod) {
	const text = String(formula).replace(/<\$([a-z_]+)\$>/g, (all, variable) => {
		if (variable === "level") return String(level);
		const ability = variable.replace(/_mod$/, "");
		return ABILITIES.includes(ability) ? `(${mod[ability]})` : "0";
	});
	if (!/^[0-9+\-*/() ]+$/.test(text)) return 0;
	return Math.floor(calculate(text));
}

/** The four operations with parentheses. A division rounds down at once, as the rules do. */
function calculate (text) {
	const tokens = text.match(/\d+|[+\-*/()]/g) || [];
	let at = 0;
	const isNext = (...operators) => operators.includes(tokens[at]);

	const readSum = () => {
		let value = readProduct();
		while (isNext("+", "-")) {
			const operator = tokens[at++];
			const next = readProduct();
			value = operator === "+" ? value + next : value - next;
		}
		return value;
	};
	const readProduct = () => {
		let value = readFactor();
		while (isNext("*", "/")) {
			const operator = tokens[at++];
			const next = readFactor();
			if (operator === "*") value *= next;
			else value = next ? Math.floor(value / next) : 0;
		}
		return value;
	};
	const readFactor = () => {
		const token = tokens[at++];
		if (token === "-") return -readFactor();
		if (token !== "(") return Number(token) || 0;
		const value = readSum();
		at++; // the ")"
		return value;
	};

	try {
		return readSum();
	} catch {
		return 0; // So many parentheses that the stack is full.
	}
}
