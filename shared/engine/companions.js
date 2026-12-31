// Companions and Wild Shape: pure functions without framework or server code.
//
// Companions are monsters from the bestiary that travel with a character (familiar, animal companion,
// summoned creature, mount). The character document stores the list; the play state stores their hit points.
//
// Wild Shape limits (maximum CR, no flying or swimming) are read from the table in the Wild Shape feature of the
// class data. The engine never invents limits: when the data has no table that it can read, the limits are
// unknown and the player chooses freely.

import {stripTags, crToNumber, DAMAGE_TYPES, lc} from "../util.js";

export const COMPANION_ROLES = ["familiar", "animal", "summoned", "mount", "other"];

// --- Hit points -----------------------------------------------------------------------------------

/** Damage to a pool {current, temp}: temporary hit points go first. Returns the new pool. */
export function damagePool (pool, amount, max) {
	const n = Math.max(0, Math.trunc(Number(amount) || 0));
	const cur = pool.current ?? max;
	const temp = pool.temp || 0;
	const used = Math.min(temp, n);
	return {current: Math.max(0, cur - (n - used)), temp: temp - used};
}

/** Healing never goes above the maximum. */
export function healPool (pool, amount, max) {
	const n = Math.max(0, Math.trunc(Number(amount) || 0));
	return {current: Math.min(max, (pool.current ?? max) + n), temp: pool.temp || 0};
}

/** Temporary hit points do not add up: the higher value stays. */
export function tempPool (pool, amount, max) {
	const n = Math.max(0, Math.trunc(Number(amount) || 0));
	return {current: pool.current ?? max, temp: Math.max(pool.temp || 0, n)};
}

// --- Companions -----------------------------------------------------------------------------------

/**
 * Hit points of one companion from the play state. A missing entry means full hit points. A maximum that the app calculates
 * can fall below the stored hit points, so they never show more than the maximum. `hpMax` null: the maximum is not known.
 */
export function companionHp (state, companion) {
	const e = state?.companionHp?.[companion.id];
	const max = companion.hpMax;
	return {current: max === null ? null : Math.min(max, e?.current ?? max), temp: e?.temp || 0, max};
}

/**
 * Next state after a change of the hit points of one companion. kind: damage | heal | temp (keeps the higher
 * value) | set (current hit points) | setTemp (temporary hit points, also lower).
 */
export function changeCompanionHp (state, companion, kind, amount) {
	const max = companion.hpMax;
	const pool = {current: state.companionHp?.[companion.id]?.current ?? null, temp: state.companionHp?.[companion.id]?.temp || 0};
	const value = Math.max(0, Math.min(9999, Math.trunc(Number(amount) || 0)));
	const change = () => {
		switch (kind) {
			case "damage": return damagePool(pool, amount, max);
			case "heal": return healPool(pool, amount, max);
			case "set": return {...pool, current: Math.min(max, value)};
			case "setTemp": return {...pool, temp: value};
			default: return tempPool(pool, amount, max);
		}
	};
	const out = structuredClone(state);
	out.companionHp = {...(out.companionHp || {}), [companion.id]: change()};
	return out;
}

// --- Attacks of a monster ---------------------------------------------------------------------------

const DAMAGE_TAG_RE = /\{@damage\s+([^}|]+)(?:\|[^}]*)?\}\)?\s*([A-Za-z]+)?/g;

const SENTENCE_END_RE = /\.(?=\s+[A-Z]|\s*$)/;
/** An attack bonus or damage with a further part in words that has no value, such as "{@damage 1d6} + your chosen modifier". */
const OPEN_SUM_RE = new RegExp([
	String.raw`\{@(?:hit|damage) [^}]*\}\)?(?: ?(?:\+|plus) ?\d+)* ?\(?(?:\+|plus) ?\(?(?!\d)[a-z]`,
	String.raw`\{@damage [^}|]*(?:\bPB\b|summonSpellLevel|\$prompt)`,
	String.raw`\{@atkr? [^}]*\}[^,{]*\b(?:PB|your)\b[^,{]*\{@hit `,
].join("|"), "i");

function entryText (node) {
	if (typeof node === "string") return node;
	if (Array.isArray(node)) return node.map(entryText).join(" ");
	if (node && typeof node === "object") return entryText(node.entries ?? node.entry ?? node.items ?? "");
	return "";
}

/**
 * The attacks in the actions of a monster stat block: {name, kind, toHit, reach, damage: [{expr, type}], text}.
 * An action counts as an attack when its text has an attack roll bonus ({@hit N}). The values come from the data.
 */
export function monsterAttacks (stat) {
	const out = [];
	for (const action of stat?.actions || []) {
		const raw = entryText(action.entries);
		const hit = /\{@hit\s+([+-]?\d+)\}/.exec(raw);
		// A part of the sum would be a wrong number. The action stays in the list as a text.
		if (!hit || OPEN_SUM_RE.test(raw)) continue;
		const damage = [];
		let end = 0;
		const typeOf = (word, at) => {
			const type = lc(word);
			// "Cold (Water only), Fire (Fire only)" and "Piercing or Slashing damage" leave the type open.
			return DAMAGE_TYPES.includes(type) && /^ ?damage\b(?! \([^)]*\bonly\))/i.test(raw.slice(at)) ? type : null;
		};
		for (const m of raw.matchAll(DAMAGE_TAG_RE)) {
			const before = raw.slice(end, m.index);
			end = m.index + m[0].length;
			const expr = m[1].replace(/\s+/g, "").replace(/^\+/, "");
			if (!/^[0-9d+-]{1,40}$/i.test(expr)) continue;
			const part = {expr, type: typeOf(m[2], end)};
			// "..., or 9 (...)" is another damage of the same hit, usually under a condition. It adds nothing.
			if (damage.length && /\bor\s+(?:\d+\s*\()?$/i.test(before)) {
				part.or = true;
				const sentence = stripTags(raw.slice(end)).split(SENTENCE_END_RE)[0];
				const when = /\b(?:if|when|while)\b.*/i.exec(sentence);
				if (when) part.when = when[0].trim().slice(0, 200);
			} else if (damage.length) {
				// "If the target is prone, it takes an extra 1d6 damage" is damage that not each hit deals.
				const [opening, ...earlier] = before.split(SENTENCE_END_RE).reverse();
				const when = earlier.length ? /\b(?:if|when|while)\b[^,]*(?=,)/i.exec(stripTags(opening)) : null;
				if (when) Object.assign(part, {extra: true, when: when[0].trim().slice(0, 200)});
			}
			damage.push(part);
		}
		// "reach 5 ft. or range 30/120 ft." has both.
		const ranges = [...new Set([...raw.matchAll(/(?:reach|ranged?)\s+([\d/]+)\s*ft/gi)].map(x => x[1]))];
		out.push({
			name: String(action.name || "").slice(0, 120),
			kind: /\{@atkr?\s+([a-z,]+)\}/.exec(raw)?.[1] || null,
			toHit: Number(hit[1]),
			reach: ranges[0] ?? null,
			ranges,
			damage,
			text: stripTags(raw.replace(/\{@h\}/g, "Hit: ")).replace(/\s+/g, " ").trim().slice(0, 300),
		});
	}
	return out;
}

/** The text of entries without tags, cut to `max` characters. */
export function plainEntry (entries, max = 160) {
	const out = stripTags(entryText(entries).replace(/\{@h\}/g, "Hit: ")).replace(/\s+/g, " ").trim();
	return out.length > max ? `${out.slice(0, max - 3)}...` : out;
}

/**
 * What a form can do besides its attacks: Multiattack first, then further actions, bonus actions,
 * reactions and traits. `attacks` is the list of monsterAttacks.
 */
export function formExtras (stat, attacks) {
	const actions = (stat?.actions || []).filter(a => !attacks.some(x => x.name === a.name));
	const multi = a => /^multiattack/i.test(a.name || "");
	return [
		...actions.filter(multi).map(a => ({kind: "action", ...a})),
		...actions.filter(a => !multi(a)).map(a => ({kind: "action", ...a})),
		...(stat?.bonus || []).map(a => ({kind: "bonus", ...a})),
		...(stat?.reactions || []).map(a => ({kind: "reaction", ...a})),
		...(stat?.traits || []).map(a => ({kind: "trait", ...a})),
	];
}

// --- Wild Shape: limits from the class data ---------------------------------------------------------

function cellText (cell) {
	if (cell && typeof cell === "object" && !Array.isArray(cell)) return stripTags(entryText(cell.entry ?? cell.entries ?? cell.roll ?? ""));
	return stripTags(entryText(cell));
}

function findTables (node, out = [], depth = 0) {
	if (!node || typeof node !== "object" || depth > 8) return out;
	if (Array.isArray(node)) {
		for (const x of node) findTables(x, out, depth + 1);
		return out;
	}
	if (node.type === "table") out.push(node);
	findTables(node.entries ?? node.items ?? node.entry, out, depth + 1);
	return out;
}

/**
 * Read the limits table of a feature: rows of {level, maxCr, noFly, noSwim}, sorted by level. Returns null when
 * the entries have no table with a level column and a challenge rating column.
 */
export function parseWildShapeTable (entries) {
	for (const table of findTables(entries)) {
		const labels = (table.colLabels || []).map(l => lc(cellText(l)));
		const levelCol = labels.findIndex(l => /level/.test(l));
		const crCol = labels.findIndex(l => /\bcr\b|challenge|max/.test(l));
		if (levelCol < 0 || crCol < 0 || levelCol === crCol) continue;
		const flyCol = labels.findIndex(l => /\bfl(y|ying)\b/.test(l));
		const swimCol = labels.findIndex(l => /\bswim/.test(l));
		const limitCol = labels.findIndex((l, i) => i !== levelCol && i !== crCol && i !== flyCol && i !== swimCol && /limit|restrict|speed|movement/.test(l));
		const rows = [];
		for (const row of table.rows || []) {
			if (!Array.isArray(row)) continue;
			const level = parseInt(cellText(row[levelCol]), 10);
			const crText = cellText(row[crCol]).trim();
			if (!Number.isInteger(level) || !/^\d+(\/\d+)?$/.test(crText)) continue;
			let noFly = false;
			let noSwim = false;
			if (flyCol >= 0) noFly = !/^(yes|y|true|✓|✔)/i.test(cellText(row[flyCol]).trim());
			if (swimCol >= 0) noSwim = !/^(yes|y|true|✓|✔)/i.test(cellText(row[swimCol]).trim());
			if (limitCol >= 0) {
				const txt = lc(cellText(row[limitCol]));
				if (/\bno\b|\bnot\b|\bwithout\b/.test(txt)) {
					if (/\bfl(y|ying)\b/.test(txt)) noFly = true;
					if (/\bswim/.test(txt)) noSwim = true;
				}
			}
			rows.push({level, maxCr: crToNumber(crText), crText, noFly, noSwim});
		}
		if (rows.length) return rows.sort((a, b) => a.level - b.level);
	}
	return null;
}

/** Homebrew has other forms of the feature: "Limited Wild Shape", "Wild Shape (Alternate)". */
const WILD_SHAPE = /^(?:limited )?wild ?shape(?: \([^)]*\))?$/i;

/**
 * What the sheet knows about Wild Shape.
 * `result` is the output of evaluate(). Returns {available: false} when the character has no Wild Shape feature,
 * else {available, name, classKey, classLevel, rows, limit}. `limit` is {maxCr, noFly, noSwim, crText, level} for the
 * druid level, or null when the data has no table that can be read ("free choice").
 */
export function wildShapeInfo (result) {
	const feat = (result?.features || []).find(f => WILD_SHAPE.test(f.name) && f.classKey);
	if (!feat) return {available: false};
	const cls = (result.sheet?.classes || []).find(c => c.key === feat.classKey);
	const classLevel = cls?.level || 0;
	const rows = parseWildShapeTable(feat.entries);
	let limit = null;
	if (rows) {
		const row = rows.filter(r => r.level <= classLevel).pop();
		if (row) limit = {...row};
	}
	return {available: true, name: feat.name, classKey: feat.classKey, className: cls?.name || null, classLevel, rows, limit};
}

/** Search filters for the monster list: the beast type plus the limits of the level. */
export function wildShapeFilters (info) {
	const f = {type: "beast"};
	if (info?.limit) {
		f.maxCr = info.limit.crText;
		if (info.limit.noFly) f.noFly = true;
		if (info.limit.noSwim) f.noSwim = true;
	}
	return f;
}

/** Why a monster does not fit the limits: a list of "type", "cr", "fly", "swim". Empty means it fits. */
export function formProblems (entry, info) {
	const out = [];
	// `type` is one type, or a list when the data leaves a choice.
	if (![entry?.type].flat().some(type => lc(type) === "beast")) out.push("type");
	const lim = info?.limit;
	if (lim) {
		if ((entry.crNum ?? crToNumber(entry.cr)) > lim.maxCr) out.push("cr");
		if (lim.noFly && entry.speed?.fly) out.push("fly");
		if (lim.noSwim && entry.speed?.swim) out.push("swim");
	}
	return out;
}

// --- Wild Shape: the form as a separate pool ---------------------------------------------------------

/** Start a form. The own hit points stay as they are, and `tempHp` are temporary hit points that the character gains. */
export function startWildShape (state, {form, name, hpMax, pool = true, tempHp = 0}) {
	const out = structuredClone(state);
	const max = Math.max(0, Math.min(9999, Math.trunc(Number(hpMax) || 0)));
	out.wildShape = {form: lc(form), name: String(name || "").slice(0, 80), hp: max, hpMax: max, pool: Boolean(pool)};
	if (tempHp > 0) out.hp = {...out.hp, temp: Math.max(out.hp?.temp || 0, Math.min(9999, Math.trunc(tempHp)))};
	return out;
}

/** End the form without damage (the Revert button). */
export function endWildShape (state) {
	const out = structuredClone(state);
	out.wildShape = null;
	return out;
}

/**
 * Damage to the character. While a form with a hit point pool is active, the pool takes the damage.
 * When the pool drops to 0, the form ends and the excess damage goes to the own hit points.
 * Returns {state, ended, carried}.
 */
export function damageWildShape (state, amount, ownMax) {
	const n = Math.max(0, Math.trunc(Number(amount) || 0));
	const ws = state.wildShape;
	const out = structuredClone(state);
	if (!ws?.pool) {
		out.hp = damagePool(state.hp, n, ownMax);
		return {state: out, ended: false, carried: 0};
	}
	if (n < ws.hp) {
		out.wildShape.hp = ws.hp - n;
		return {state: out, ended: false, carried: 0};
	}
	const carried = n - ws.hp;
	out.wildShape = null;
	out.hp = damagePool(state.hp, carried, ownMax);
	return {state: out, ended: true, carried};
}

/** Healing of the form pool, up to its maximum. */
export function healWildShape (state, amount) {
	const out = structuredClone(state);
	if (!out.wildShape?.pool) return out;
	const n = Math.max(0, Math.trunc(Number(amount) || 0));
	out.wildShape.hp = Math.min(out.wildShape.hpMax, out.wildShape.hp + n);
	return out;
}
