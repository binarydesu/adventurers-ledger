import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {parseSync} from "vite";
import en from "../../client/src/i18n/en.js";
import {LANGUAGES} from "../../client/src/i18n/index.js";

const root = path.resolve(import.meta.dirname, "../..");
const placeholders = s => (typeof s === "string" ? [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort() : []);

async function sourceFiles (dir) {
	const out = [];
	for (const ent of await fs.readdir(dir, {withFileTypes: true})) {
		const p = path.join(dir, ent.name);
		if (ent.isDirectory()) out.push(...await sourceFiles(p));
		else if (/\.(jsx?|mjs)$/.test(ent.name)) out.push(p);
	}
	return out;
}

/** The keys where a translation differs from the English texts: a key too much or too few, or other placeholders. */
const differences = (dict, base) => [...new Set([...Object.keys(dict), ...Object.keys(base)])].filter(k => !(k in dict) || !(k in base) || String(placeholders(dict[k])) !== String(placeholders(base[k])));

test("every translation has the same keys and placeholders as English", () => {
	assert.deepEqual(differences({a: "{n} von {total}", b: "x", d: "{m}"}, {a: "{total}: {n}", c: "x", d: "{n}"}), ["b", "d", "c"], "the comparison finds what is wrong");
	for (const [code, {dict}] of Object.entries(LANGUAGES)) assert.deepEqual(differences(dict, en), [], code);
});

test("every literal translation key used in the code exists in en.js", async () => {
	const files = [...await sourceFiles(path.join(root, "client/src")), ...await sourceFiles(path.join(root, "shared"))];
	const missing = new Set();
	for (const f of files) {
		const src = await fs.readFile(f, "utf8");
		for (const m of src.matchAll(/\bt\(\s*"([a-zA-Z][\w.]*)"/g)) if (!(m[1] in en)) missing.add(`${m[1]} (${path.relative(root, f)})`);
		for (const m of src.matchAll(/\b(?:labelKey|key):\s*"((?:choice|warn|pool|feature|origin)\.[\w.]+)"/g)) if (!(m[1] in en)) missing.add(`${m[1]} (${path.relative(root, f)})`);
		for (const m of src.matchAll(/\bthis\.warn\(\s*"([\w.]+)"/g)) if (!(m[1] in en)) missing.add(`${m[1]} (${path.relative(root, f)})`);
	}
	assert.deepEqual([...missing], []);
});

/**
 * What the code can ask for: `texts` has each string of it, and `forms` a pattern for each template such as `size.${size}`.
 * A template needs a first part with a dot, or each key would fit.
 */
function askedKeys (sources) {
	const texts = new Set();
	const forms = [];
	const walk = n => {
		if (Array.isArray(n)) return n.forEach(walk);
		if (!n || typeof n !== "object") return undefined;
		if (n.type === "Literal" && typeof n.value === "string") texts.add(n.value);
		if (n.type === "TemplateLiteral" && n.quasis.length > 1) {
			const parts = n.quasis.map(q => q.value.cooked);
			if (/^[a-zA-Z]\w*\./.test(parts[0]) && parts.every(x => /^[\w.-]*$/.test(x))) forms.push(new RegExp(`^${parts.map(x => x.replaceAll(".", "\\.")).join("[\\w. -]+")}$`));
		}
		return Object.values(n).forEach(walk);
	};
	for (const [file, src] of sources) walk(parseSync(file, src).program);
	return {texts, forms};
}
const isAsked = ({texts, forms}, key) => texts.has(key) || forms.some(form => form.test(key));

test("the code uses every text of en.js, so nobody translates a text that no page shows", async () => {
	const small = askedKeys([["a.js", "t(\"one.word\"); t(`size.${s}`); x(`${a}.b`);"]]);
	assert.deepEqual(["one.word", "size.T", "other.b", "one"].filter(key => isAsked(small, key)), ["one.word", "size.T"], "the check finds what is not used");
	const files = (await Promise.all(["client/src", "shared", "server"].map(dir => sourceFiles(path.join(root, dir))))).flat().filter(f => !f.includes(`${path.sep}i18n${path.sep}`));
	const asked = askedKeys(await Promise.all(files.map(async f => [f, await fs.readFile(f, "utf8")])));
	assert.deepEqual(Object.keys(en).filter(key => !isAsked(asked, key)), []);
});

/** The names of attributes whose text a person reads or hears. */
const TEXT_ATTRIBUTES = new Set(["title", "aria-label", "placeholder", "alt", "label", "hint", "text", "message", "action"]);
/** Texts that are the same in each language. */
const NO_TRANSLATION = new Set(["https://", "https://...", "5etools \u2197", "HTTP"]);

/** The texts of a JSX file that do not come from en.js. */
function ownTexts (file, src) {
	const out = [];
	const add = text => /\p{L}{2,}/u.test(text) && !(text in en) && !NO_TRANSLATION.has(text.trim()) && out.push(text.trim());
	/** The strings that an expression can give. A condition or a comparison only decides. */
	const strings = n => {
		if (n?.type === "Literal" && typeof n.value === "string") add(n.value);
		else if (n?.type === "TemplateLiteral") n.quasis.forEach(q => add(q.value.cooked));
		else if (n?.type === "ConditionalExpression") [n.consequent, n.alternate].forEach(strings);
		else if (n?.type === "LogicalExpression" || (n?.type === "BinaryExpression" && n.operator === "+")) [n.left, n.right].forEach(strings);
		else if (n?.type === "ParenthesizedExpression" || n?.type === "JSXExpressionContainer") strings(n.expression);
	};
	const walk = n => {
		if (Array.isArray(n)) return n.forEach(walk);
		if (!n || typeof n !== "object") return undefined;
		if (n.type === "JSXText") add(n.value);
		if (n.type === "JSXElement" || n.type === "JSXFragment") n.children.filter(c => c.type === "JSXExpressionContainer").forEach(strings);
		if (n.type === "JSXAttribute" && TEXT_ATTRIBUTES.has(n.name.name)) strings(n.value);
		if (n.type === "CallExpression" && n.callee.name === "toast") strings(n.arguments[0]);
		// The app shows the message of an error of a page as a toast.
		if (n.type === "ThrowStatement" && n.argument.type === "NewExpression" && n.argument.callee.name === "Error") strings(n.argument.arguments[0]);
		return Object.values(n).forEach(walk);
	};
	walk(parseSync(file, src).program);
	return out;
}

test("the pages and the components have no text of their own", async () => {
	const page = "const A = ({x, t}) => <b title=\"One\" className=\"no\" aria-label={x ? `Two ${x}` : t(\"no\")}>{x === \"no\" && \"Three\"} Four {t(\"no\")}</b>;\nconst f = toast => toast(\"Five\");";
	assert.deepEqual(ownTexts("a.jsx", page).sort(), ["Five", "Four", "One", "Three", "Two"], "the check finds each kind");
	const found = [];
	for (const f of await sourceFiles(path.join(root, "client/src"))) {
		if (f.endsWith(".jsx")) found.push(...ownTexts(f, await fs.readFile(f, "utf8")).map(text => `${path.relative(root, f)}: ${text}`));
	}
	assert.deepEqual(found, []);
});

/** Keys of texts that stand alone: on an option, a tag, a status or a line of their own. See R27 in docs/UI-CHECKLIST.md. */
const LABELS = /^(effects\.until\..+|party\.(live|offline|status\..+)|table\.(here|away|dot\.closed)|bg\.customMeta|common\.optional|enc\.deleted|levels\.open|sheet\.onlyText\.tag|why\.(nothing|part\..+))$/;

test("a text that stands alone starts with a capital letter", () => {
	const small = Object.entries(en).filter(([key, text]) => LABELS.test(key) && /^\p{Ll}/u.test(text));
	assert.deepEqual(small, []);
});
