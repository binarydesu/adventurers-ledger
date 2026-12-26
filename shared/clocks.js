// The clocks of a party: {id, name, steps, value, visible, version, createdAt}. The API, the backups and the answers of
// a table read them with the same checks. The version grows with each change, so that a late answer replaces nothing newer.
import {ValidationError} from "./character.js";

export const CLOCK_LIMITS = Object.freeze({count: 20, name: 80, minSteps: 2, maxSteps: 12});

const LINE_BAD_RE = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
const isWhole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

/** The fields that the DM sets: the name, the number of steps and whether the players see the clock. */
export function parseClockFields (raw) {
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) throw new ValidationError("invalid clock");
	const name = typeof raw.name === "string" ? raw.name.trim() : "";
	if (!name) throw new ValidationError("a clock needs a name");
	if (name.length > CLOCK_LIMITS.name || LINE_BAD_RE.test(name)) throw new ValidationError("the name of the clock is invalid");
	if (!isWhole(raw.steps, CLOCK_LIMITS.minSteps, CLOCK_LIMITS.maxSteps)) throw new ValidationError(`a clock has ${CLOCK_LIMITS.minSteps} to ${CLOCK_LIMITS.maxSteps} steps`);
	if (raw.visible != null && typeof raw.visible !== "boolean") throw new ValidationError("visible must be true or false");
	return {name, steps: raw.steps, visible: raw.visible === true};
}

/** A whole clock from a file or from the table of somebody else. The caller checks the id and the time. */
export function parseClock (raw) {
	const fields = parseClockFields(raw);
	if (!isWhole(raw.value, 0, fields.steps)) throw new ValidationError("the value of the clock is out of range");
	if (!isWhole(raw.version, 1, 1e9)) throw new ValidationError("the version of the clock is invalid");
	return {id: raw.id, name: fields.name, steps: fields.steps, value: raw.value, visible: fields.visible, version: raw.version, createdAt: raw.createdAt};
}
