// Damage that the character takes, from the field of the hit points or from a fall: what a defense makes of it, the hit points of
// the form or the own ones, death, and the open save for the concentration.
import {applyHpOp} from "../../lib/hp-input.js";
import {newItemId} from "@shared/engine/equipment.js";
import {damageWildShape} from "@shared/engine/companions.js";
import {hpSnapshot, noteHit} from "@shared/engine/concentration.js";
import {defenseNames, diesAtOnce, hitWhileDown, markDead, resistedDamage} from "@shared/engine/damage.js";
import {displayName} from "@shared/util.js";

/**
 * The damage of an input after resistances and the like: {damage, reason}. A click without a number is a correction of the
 * value, so nothing changes it.
 */
const hitOf = (op, defense) => (op.step && !op.type ? {damage: op.n, reason: null} : resistedDamage(op.n, op.type, defense));

/** What a defense did to the damage, with the names of what gives it, or null. */
function hitText (t, op, {damage, reason}, defense) {
	if (!reason) return null;
	const names = defenseNames(reason, op.type, defense).join(", ");
	return `${t(`sheet.damage.${reason}`, {n: op.n, type: op.type ? displayName(op.type) : t("why.damage"), damage})}${names ? ` (${names})` : ""}`;
}

/** Takes the damage from the own hit points in the play state. */
function hurtBody (s, max, op, damage) {
	const before = hpSnapshot(s);
	const isDead = diesAtOnce(s, damage, max);
	const down = (s.hp.current ?? max) <= 0;
	// One click too many at 0 is no new hit, so it is no failed death save.
	if (down && op.step && !s.hp.temp) return;
	applyHpOp(s, max, {kind: "damage", n: damage});
	if (down && damage > 0) hitWhileDown(s);
	if (isDead) markDead(s);
	// Damage while concentrating asks for a saving throw. A typed new value is a correction, not damage.
	noteHit(s, {id: newItemId(), damage, before, step: op.step});
}

/** Takes the damage from the hit points of the form. What is left over goes to the own ones. */
function hurtForm (s, max, op, damage) {
	const before = hpSnapshot(s);
	const isDead = diesAtOnce(s, damage, max);
	Object.assign(s, damageWildShape(s, damage, max).state);
	if (isDead) markDead(s);
	noteHit(s, {id: newItemId(), damage, before, step: op.step});
}

/** `op` is {n, type?, step?} from the field of the hit points. `st` is the play state before the damage. */
export function takeDamage ({st, sheet, setState, t, toast}, op) {
	const {max} = sheet.hp;
	const hit = hitOf(op, sheet);
	const text = hitText(t, op, hit, sheet);
	if (text) toast(text, "info");
	const isForm = Boolean(st.wildShape?.pool);
	const after = isForm ? damageWildShape(st, hit.damage, max) : null;
	if (after?.ended) toast(t("comp.ws.ended", {carried: after.carried}), "info");
	if (diesAtOnce(st, hit.damage, max)) toast(t("sheet.damage.dead", {max}), "error");
	setState(s => (isForm ? hurtForm : hurtBody)(s, max, op, hit.damage));
}
