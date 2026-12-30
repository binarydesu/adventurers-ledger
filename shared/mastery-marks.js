// The marks of a figure for a weapon mastery that lasts until the next turn of the attacker, such as "Vex, from Mira". A
// mark reminds the table and changes no number. A character has its marks in the play state (`state.masteryMarks`), and
// the initiative list has those of all other figures.
//
// {id, mastery, until, by, byId}: `mastery` is the key of the property ("vex|xphb"). It ends at the "start" or the "end" of
// the next turn of the attacker. `by` is the name of the attacker, and `byId` its id in the initiative list. Both can be missing.
import {ID_RE, LIMITS, isObj} from "./validation.js";

export const MAX_MARKS = 20;

const FIGURE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const KEY_RE = /^[^\u0000-\u001f<>]+$/;

const isId = id => typeof id === "string" && ID_RE.test(id);
const isKey = key => typeof key === "string" && key.length <= LIMITS.key && KEY_RE.test(key);
const nameOf = by => (typeof by === "string" ? by.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80) : "");

function readMark (mark) {
	if (!isObj(mark) || !isId(mark.id) || !isKey(mark.mastery) || !["start", "end"].includes(mark.until)) return null;
	const {id, mastery, until, byId} = mark;
	const by = nameOf(mark.by);
	return {id, mastery, until, ...(by ? {by} : {}), ...(typeof byId === "string" && FIGURE_ID_RE.test(byId) ? {byId} : {})};
}

/** The marks of untrusted data, built again from the known fields. What is not a mark stays out. */
export function readMarks (list) {
	const marks = (Array.isArray(list) ? list : []).slice(0, MAX_MARKS).map(readMark).filter(Boolean);
	return [...new Map(marks.map(mark => [mark.id, mark])).values()];
}

/** The field for an object that has marks only when there are some. */
export function marksField (list) {
	const marks = readMarks(list);
	return marks.length ? {masteryMarks: marks} : {};
}

/** Whether two marks are the same mastery of the same attacker. */
export function isSameMark (a, b) {
	if (a.mastery !== b.mastery) return false;
	return a.byId || b.byId ? a.byId === b.byId : (a.by || "") === (b.by || "");
}

/** The list with one more mark, unless it is there already. `mark` has no id yet. */
export function addMark (list, mark, newId) {
	return list.some(m => isSameMark(m, mark)) ? list : readMarks([...list, {id: newId(), ...mark}]);
}

/** Set a mark, or take it away when it is there. */
export function toggleMark (list, mark, newId) {
	const others = list.filter(m => !isSameMark(m, mark));
	return others.length < list.length ? others : addMark(list, mark, newId);
}
