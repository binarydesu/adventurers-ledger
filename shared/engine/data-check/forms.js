// The basic forms of the data check. A form is a function (value, note, ctx) that returns the value for the engine, or
// undefined to leave it out. It returns the same value when nothing changes. `note(code, value)` writes down what is
// wrong, with the codes of data-check.js. `ctx` finds the entries that a value names (reference-index.js), or it is null.

export const isObj = v => Boolean(v) && typeof v === "object" && !Array.isArray(v);

export const text = (v, note) => {
	if (typeof v === "string") return v;
	if (typeof v === "number") return String(v);
	note("shape");
	return undefined;
};

export const map = (v, note) => {
	if (isObj(v)) return v;
	note("shape");
	return undefined;
};

export const textOrMap = (v, note) => (isObj(v) ? v : text(v, note));

/** A text, a number or a yes/no. `null` clears a value of the entry that this one copies. */
export const plain = (v, note) => {
	if (v === null || typeof v !== "object") return v;
	note("shape");
	return undefined;
};

export const number = (v, note) => {
	if (v === null || (typeof v === "number" && Number.isFinite(v))) return v;
	if (typeof v === "string" && /^\s*\d+(\.\d+)?/.test(v)) return parseFloat(v);
	note("shape");
	return undefined;
};

export const anything = v => v ?? undefined;

/** A list. One member without its list is a list with one member. */
export const list = member => (v, note, ctx) => {
	if (v == null) return undefined;
	const isMember = typeof v === "object" || typeof v === "string";
	if (!isMember) {
		note("shape");
		return undefined;
	}
	const arr = Array.isArray(v) ? v : [v];
	const out = arr.map(x => (x == null ? undefined : member(x, note, ctx))).filter(x => x !== undefined);
	return arr === v && out.length === v.length && out.every((x, i) => x === v[i]) ? v : out;
};

/** An object with a form for some of its fields: {field: form}. The other fields stay as they are. */
export const fields = table => {
	const forms = new Map(Object.entries(table));
	return (v, note, ctx) => {
		if (isObj(v)) return withForms(v, forms, note, ctx);
		note("shape");
		return undefined;
	};
};

/** A copy of `obj` in which each form was applied to its field. Returns `obj` itself when nothing changes. */
function withForms (obj, forms, note, ctx) {
	let changed = false;
	const out = [];
	for (const [k, v] of Object.entries(obj)) {
		const form = forms.get(k);
		const next = form ? form(v, note, ctx) : v;
		if (next !== v) changed = true;
		if (next !== undefined) out.push([k, next]);
	}
	return changed ? Object.fromEntries(out) : obj;
}

/** A number of choices, from 1 to 30. Any other one would give a choice that nobody can make, or stop the page. */
export const count = v => (Number(v) >= 1 && Number(v) <= 30 ? Math.floor(Number(v)) : 1);

/** A level table: a list with one number per level, or {level: value}. */
export const progression = (v, note) => {
	if (Array.isArray(v) || isObj(v)) return v;
	note("shape");
	return undefined;
};
