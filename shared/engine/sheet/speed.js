// The speeds of a character: from the species, features, items and exhaustion.
import {unarmoredMovement} from "../class-table.js";
import {exhaustionLoss} from "../curated.js";
import {isArmor, isShield, itemTypeCode} from "../items.js";
import {dataNumber, sum} from "../numbers.js";
import {lc} from "../../util.js";

const OTHER_KINDS = ["burrow", "climb", "fly", "swim"];
const DEFAULT_WALK = 30;
/** What heavy armor takes from a character who is too weak for it. */
const TOO_HEAVY = 10;

/**
 * The speeds that items change: `static` sets one, `equal` gives one as fast as walking, and `bonus` adds to one or to
 * all ("*"). `multiply` stays out: such an item often works only after an action, and the player has effects.
 */
function itemSpeeds (inventory) {
	const changes = inventory.filter(i => i.active && i.item.modifySpeed).map(i => i.item.modifySpeed);
	return {
		any: changes.length > 0,
		plus: kind => sum(changes.map(m => dataNumber(m.bonus?.[kind]))),
		fixed: kind => Math.max(0, ...changes.map(m => dataNumber(m.static?.[kind]))),
		isAsWalk: kind => changes.some(m => m.equal?.[kind] === "walk"),
	};
}

/** "All your speeds increase by 10 feet" in the text of an item. */
const toAllSpeeds = effects => sum(effects.map(e => e.rule.speeds || 0));

function walkingSpeed ({baseSpeed, ruleset, species, classes, scores, effects, inventory, modifier}, items) {
	const equipped = inventory.filter(i => i.entry.equipped).map(i => i.item);
	const heavy = equipped.find(item => itemTypeCode(item) === "HA");
	const isUnarmored = !equipped.some(item => isArmor(item) || isShield(item));

	let walk = Number(baseSpeed.walk) || DEFAULT_WALK;
	walk += sum(effects.filter(e => e.rule.speed && !(heavy && e.rule.noHeavyArmor)).map(e => e.rule.speed));
	if (isUnarmored) walk += sum(classes.map(({cls, level}) => unarmoredMovement(cls, level)));
	walk += items.plus("*") + items.plus("walk");
	walk = Math.max(walk, ...effects.map(e => e.rule.walkAtLeast || 0));
	walk += toAllSpeeds(effects);
	// A dwarf of the 2014 rules is never too weak for armor.
	const isExempt = ruleset === "2014" && lc(species?.name).includes("dwarf");
	if (heavy && Number(heavy.strength) > (scores.str || 0) && !isExempt) walk -= TOO_HEAVY;
	const fixed = items.fixed("walk");
	if (fixed) walk = Math.max(walk, fixed);
	return Math.max(0, walk + modifier("speed"));
}

/** Another speed with what items add to it. null when nothing gives it. */
function speedWithItems (kind, {baseSpeed, textSpeeds}, items, walk) {
	const texts = textSpeeds.filter(s => s.mode === kind);
	const own = Math.max(dataNumber(baseSpeed[kind]), items.fixed(kind), ...texts.map(s => s.feet || 0));
	const isAsWalk = baseSpeed[kind] === "walk" || texts.some(s => s.feet == null) || items.isAsWalk(kind);
	if (!own && !isAsWalk) return null;
	// `walk` has the bonus on all speeds already.
	const best = Math.max(own && own + items.plus("*"), isAsWalk ? walk : 0);
	return Math.max(0, best + items.plus(kind));
}

/** Adds feet to the other speeds. `walk` has them already, and so has a speed that is as fast as walking. */
function withMore (speeds, {baseSpeed, textSpeeds}, more) {
	if (!more) return speeds;
	const isAsWalk = kind => baseSpeed[kind] === "walk" || textSpeeds.some(s => s.mode === kind && s.feet === null);
	const add = ([kind, feet]) => [kind, kind === "walk" || (isAsWalk(kind) && feet === speeds.walk) ? feet : feet + more];
	return Object.fromEntries(Object.entries(speeds).map(add));
}

/** The speeds without exhaustion and without a condition: {walk, climb?, fly?, ...}. */
function wholeSpeeds (facts) {
	const {baseSpeed, textSpeeds, inventory, effects} = facts;
	const items = itemSpeeds(inventory);
	const walk = walkingSpeed(facts, items);
	const out = {};
	for (const [kind, value] of Object.entries(baseSpeed)) out[kind] = value === "walk" ? walk : value;
	out.walk = walk;
	// The text of a class feature: the higher speed counts.
	for (const {mode, feet} of textSpeeds) out[mode] = Math.max(dataNumber(out[mode]), feet ?? walk);
	if (items.any) {
		for (const kind of OTHER_KINDS) {
			const value = speedWithItems(kind, facts, items, walk);
			if (value !== null) out[kind] = value;
		}
	}
	const times = Math.max(1, ...effects.map(({rule}) => rule.speedTimes || 1));
	return Object.fromEntries(Object.entries(withMore(out, facts, toAllSpeeds(effects))).map(([kind, feet]) => [kind, feet * times]));
}

/** What exhaustion leaves of a speed. In 2024 it takes a number of feet, and in 2014 the half or all of it. */
function tiredSpeed (value, ruleset, exhaustion) {
	const less = exhaustionLoss(ruleset, exhaustion).speed;
	if (less) return Math.max(0, value - less);
	if (ruleset !== "2014" || exhaustion < 2) return value;
	return exhaustion >= 5 ? 0 : Math.floor(value / 2);
}

/**
 * The speeds now (`speed`), the ones without exhaustion and conditions (`speedWhole`), and the name of the condition that
 * stops the character (`speedZero`), or null.
 */
export function speeds (facts) {
	const {ruleset, exhaustion, conditionRules} = facts;
	const speedWhole = wholeSpeeds(facts);
	const speedZero = conditionRules.find(c => c.rule.still)?.name || null;
	const speed = {};
	for (const [kind, value] of Object.entries(speedWhole)) {
		const left = tiredSpeed(value, ruleset, exhaustion);
		speed[kind] = speedZero && typeof left === "number" ? 0 : left;
	}
	return {speed, speedWhole, speedZero};
}
