// How the two copies of a character come together: the own one of the player, and the one at the table of the DM. These
// functions only calculate. tables.js asks the table and saves the result.
//
// What this browser knows of the copy at the table (`known`):
// - `version`, `theirs`: the version and the data of the table after the last sync.
// - `mine`: the own data that the table knows. A difference from the data of now is a change that the table does not have.
// - `unseen`: values of the table that the player changed here during the last sync. The next sync looks at them again.
// - `notices`: what got lost. The page reads it once.
import {KEEP_MS, applyFields, diffFields, isNewField, isPrivateField, stampChanges, withoutPrivate} from "../../../../shared/character-fields.js";
import {validateCharacter, validateSummary} from "../../../../shared/character.js";

/** The fields that the table may change here: the play state, and what the treasury gives and takes. */
const FROM_TABLE = /^(state\.|inventory\/|order:inventory$|currency\/)/;
const MAX_NOTICES = 20;
const RULES = ["locked", "multiclass", "hp", "xp"];

/** What the table gets to see of a character. */
export const shared = data => ({...withoutPrivate(data), journal: []});

/**
 * What the player changed since the last sync, each with its age: {changes, unknown}. `older`: the table does not know the
 * new fields. They are in `unknown` then, and the next sync tries them again.
 */
export function changesToSend ({known, doc, now, older}) {
	// A change without a time counts as older than the history.
	const ageOf = c => Math.max(0, now - (doc.times?.[c.field]?.[0] ?? now - KEEP_MS - 1));
	const found = diffFields(known.mine, doc.data).filter(c => !isPrivateField(c.field)).map(c => ({...c, age: ageOf(c)}));
	const unknown = older ? found.filter(c => isNewField(c.field)) : [];
	return {changes: found.filter(c => !unknown.includes(c)), unknown};
}

/** Only plain values are for the page. */
function plainValue (v) {
	if (["number", "boolean"].includes(typeof v)) return v;
	if (typeof v === "string") return v.slice(0, 100);
	return Number.isSafeInteger(v?.qty) ? {qty: v.qty} : null;
}

/** What the table says about the changes of this player: {field, kept, rule, lost, value}. */
export function readNotices (list, changes) {
	return (Array.isArray(list) ? list : []).slice(0, MAX_NOTICES).filter(n => changes.some(c => c.field === n?.field))
		.map(n => ({
			field: n.field, kept: n.kept === true, lost: plainValue(n.lost), value: plainValue(n.value),
			...(RULES.includes(n.rule) ? {rule: n.rule} : {}),
		}));
}

/** The data of the table after the changes from here. Without `data` in its answer, it has what it had before, with them. */
export const dataOfTable = ({known, changes, data}) => data ? shared(validateCharacter(data)) : applyFields(known.theirs, changes);

/**
 * What the answer of the table changes in the own copy. `sent` is the own data when the request went out, and `latest` the
 * data of now. What the player changed in between stays.
 * - `news`: the changes for the own copy.
 * - `unseen`: the changes that wait, because the player changed the same field.
 * - `refused`: the change of the class levels that the rule of the party did not allow, or null. The levels from before come back.
 */
export function newsFromTable ({known, sent, latest, changes, theirs, notices}) {
	const later = new Set(diffFields(sent, latest).map(c => c.field));
	const before = applyFields(applyFields(known.theirs, known.unseen || []), changes);
	const all = diffFields(before, theirs).filter(c => FROM_TABLE.test(c.field));
	const news = all.filter(c => !later.has(c.field));
	// The player can have taken the own change back by the next sync.
	const unseen = all.filter(c => later.has(c.field)).map(c => ({field: c.field, value: c.old}));
	const refused = notices.some(n => n.field === "levels" && n.rule) ? changes.find(c => c.field === "levels") || null : null;
	if (refused && !later.has("levels")) news.push({field: "levels", old: refused.value, value: refused.old});
	return {news, unseen, refused};
}

/**
 * Both copies after a sync: {saved, entry}. `saved` is the new document of the own character, or null when nothing changed
 * for the page. `entry` is what this browser knows of the table now.
 * @param {object} sync
 * @param {object} sync.sent    the own document when the request went out
 * @param {object} sync.latest  the own document of now
 * @param {object[]} sync.unknown  the changes that the table does not know (`changesToSend`)
 * @param {object} sync.table   the answer of the table: {version, theirs, summary, notices}
 * @param {object} sync.found   what the answer changes here (`newsFromTable`)
 * @param {object[]} sync.waiting  the notices that no page read yet
 */
export function joinCopies ({sent, latest, unknown, table, found, waiting, now}) {
	const {news, unseen, refused} = found;
	const {version, theirs, notices} = table;
	// The table never took the refused levels, so the next sync asks for the levels of then again.
	const back = refused ? [{field: "levels", value: refused.old}] : [];
	const mine = applyFields(sent.data, [...news, ...back, ...unknown.map(c => ({field: c.field, value: c.old}))]);
	const data = news.length ? validateCharacter(applyFields(latest.data, news)) : latest.data;
	const levelsBack = news.some(c => c.field === "levels");
	const saved = news.length || notices.length ? {
		...latest, data, summary: levelsBack ? validateSummary(table.summary) : latest.summary,
		times: stampChanges(latest.times, latest.data, data, {now}), version: latest.version + 1, updatedAt: new Date(now).toISOString(),
	} : null;
	const entry = {version, theirs, mine: shared(mine), ...(unseen.length ? {unseen} : {}), notices: [...waiting, ...notices].slice(-MAX_NOTICES)};
	return {saved, entry};
}
