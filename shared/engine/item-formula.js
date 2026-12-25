// The formula that a magic variant can have for its weight or its value, such as "[[baseItem.value]] + 50000". The text
// can come from homebrew: this file reads its parts and never runs it as code.

const MAX_LENGTH = 200;
const FIELD = /^\[\[(?:baseItem\.|item\.)?(weight|value)\]\]$/;
const PART = /\[\[[\w.]*\]\]|\d+(?:\.\d+)?|\S/g;

/**
 * The result of numbers and the fields `weight` and `value` with + - * / between them, or null when the text has anything
 * else or a field has no number. `item` has the values of the fields.
 */
export function readFormula (text, item) {
	if (typeof text !== "string" || text.length > MAX_LENGTH) return null;
	const parts = text.match(PART) || [];
	if (parts.length % 2 === 0) return null;
	let sum = 0;
	let sign = 1;
	let product = null;
	for (let i = 0; i < parts.length; i += 2) {
		const field = FIELD.exec(parts[i])?.[1];
		const n = field ? item[field] : /^\d/.test(parts[i]) ? Number(parts[i]) : null;
		if (typeof n !== "number") return null;
		const operator = i ? parts[i - 1] : "+";
		if (operator === "*") product *= n;
		else if (operator === "/") product /= n;
		else if (operator === "+" || operator === "-") {
			sum += sign * (product ?? 0);
			sign = operator === "-" ? -1 : 1;
			product = n;
		} else return null;
	}
	const result = sum + sign * product;
	return Number.isFinite(result) ? result : null;
}
