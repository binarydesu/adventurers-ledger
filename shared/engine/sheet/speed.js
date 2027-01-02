// The speeds of a character: from the species, features, items and exhaustion.
import {unarmoredMovement} from "../class-table.js";
import {ARMOR_KINDS} from "../gear-rules.js";
import {isArmor, isShield, itemLabel, itemTypeCode} from "../items.js";
import {dataNumber} from "../numbers.js";
import {labeled, named as part, shownParts, totalOf} from "../parts.js";
import {exhaustionName} from "../roll-mods.js";
import {lc} from "../../util.js";
import {exhaustionLoss, ruleFor} from "../rule-differences.js";

const OTHER_KINDS = ["burrow", "climb", "fly", "swim"];
const DEFAULT_WALK = 30;
/** What heavy armor takes from a character who is too weak for it. */
const TOO_HEAVY = 10;

/**
 * The speeds that items change: `static` sets one, `equal` gives one as fast as walking, and `bonus` adds to one or to
 * all ("*"), each as parts. `multiply` stays out: such an item often works only after an action, and the player has effects.
 */
function itemSpeeds (inventory) {
	const changes = inventory.filter(i => i.active && i.item.modifySpeed).map(({item}) => ({name: itemLabel(item), change: item.modifySpeed}));
	const higher = (best, one) => (one.value > best.value ? one : best);
	return {
		any: changes.length > 0,
		plus: kind => changes.map(({name, change}) => part(name, dataNumber(change.bonus?.[kind]))),
		fixed: kind => changes.map(({name, change}) => part(name, dataNumber(change.static?.[kind]))).reduce(higher, part(null, 0)),
		isAsWalk: kind => changes.some(({change}) => change.equal?.[kind] === "walk"),
	};
}

/** "All your speeds increase by 10 feet" in the text of an item. */
const toAllSpeeds = effects => effects.map(({rule, named: {name}}) => part(name, rule.speeds || 0));

/** Raises the sum of the parts to `feet`, when it is lower. The part has the difference. */
function raiseTo (parts, name, feet) {
	const missing = feet - totalOf(parts);
	if (feet && missing > 0) parts.push(part(name, missing));
}

/** A speed is never below 0. The last parts that take something then take less, so the parts still add up. */
function keepFromBelowZero (parts) {
	for (let i = parts.length - 1; i >= 0 && totalOf(parts) < 0; --i) {
		if (parts[i].value < 0) parts[i] = {...parts[i], value: Math.min(0, parts[i].value - totalOf(parts))};
	}
}

/** The armor that is too heavy for the character, as a part with what it takes from the speed, or a part without a value. */
function heavyArmorPart ({ruleset, species, scores}, heavy) {
	const isExempt = ruleFor(ruleset, "neverSlowedByArmor")(lc(species?.name));
	const isTooHeavy = heavy && Number(heavy.strength) > (scores.str || 0) && !isExempt;
	return part(heavy ? itemLabel(heavy) : null, isTooHeavy ? -TOO_HEAVY : 0);
}

/**
 * The parts of the walking speed: {parts, forTime}. `forTime` is what counts only for a time: the effects that are on and
 * armor that is too heavy.
 */
function walkingParts (facts, items) {
	const {baseSpeed, classes, effects, inventory, modifierParts, effectParts, form, loadPart} = facts;
	const equipped = inventory.filter(i => i.entry.equipped).map(i => i.item);
	const heavy = equipped.find(item => itemTypeCode(item) === "HA");
	const isUnarmored = !equipped.some(item => isArmor(item) || isShield(item));

	const parts = [form ? part(form.name, baseSpeed.walk) : labeled("base", Number(baseSpeed.walk) || DEFAULT_WALK)];
	const worn = equipped.filter(isArmor).map(item => ARMOR_KINDS[itemTypeCode(item)]);
	const counts = ({noHeavyArmor, notIn, noShield}) => !(heavy && noHeavyArmor) && !worn.some(kind => notIn?.includes(kind))
		&& !(noShield && equipped.some(isShield));
	parts.push(...effects.filter(({rule}) => rule.speed && counts(rule)).map(({rule, named: {name}}) => part(name, rule.speed)));
	if (isUnarmored) parts.push(...classes.map(({cls, level}) => part("Unarmored Movement", unarmoredMovement(cls, level))));
	parts.push(...items.plus("*"), ...items.plus("walk"));
	for (const {rule, named: {name}} of effects) raiseTo(parts, name, rule.walkAtLeast || 0);
	parts.push(...toAllSpeeds(effects));
	const tooHeavy = heavyArmorPart(facts, heavy);
	parts.push(tooHeavy, loadPart || part(null, 0));
	const fixed = items.fixed("walk");
	raiseTo(parts, fixed.name, fixed.value);
	parts.push(...modifierParts("speed"));
	keepFromBelowZero(parts);
	return {parts, forTime: totalOf([tooHeavy, loadPart || part(null, 0), ...effectParts("speed")])};
}

/** Another speed with what items add to it. null when nothing gives it. */
function speedWithItems (kind, {baseSpeed, textSpeeds}, items, walk) {
	const all = textSpeeds.filter(s => s.mode === kind && !s.like);
	const isKnown = baseSpeed[kind] || all.some(({isRaise}) => !isRaise) || items.fixed(kind).value || items.isAsWalk(kind);
	const texts = isKnown ? all : [];
	const own = Math.max(dataNumber(baseSpeed[kind]), items.fixed(kind).value, ...texts.map(s => s.feet || 0));
	const likeWalking = Math.max(baseSpeed[kind] === "walk" || items.isAsWalk(kind) ? 1 : 0, ...texts.filter(s => s.feet == null).map(({times = 1}) => times));
	if (!own && !likeWalking) return null;
	// `walk` has the bonus on all speeds already.
	const best = Math.max(own && own + totalOf(items.plus("*")), Math.floor(walk * likeWalking));
	return Math.max(0, best + totalOf(items.plus(kind)));
}

/** Adds feet to the other speeds. `walk` has them already, and so has a speed that is as fast as walking. */
function withMore (speeds, {baseSpeed, textSpeeds}, more) {
	if (!more) return speeds;
	const isAsWalk = kind => baseSpeed[kind] === "walk" || textSpeeds.some(s => s.mode === kind && s.feet === null && !s.like);
	const add = ([kind, feet]) => [kind, kind === "walk" || (isAsWalk(kind) && feet === speeds.walk) ? feet : Math.max(0, feet + more)];
	return Object.fromEntries(Object.entries(speeds).map(add));
}

/**
 * What changes the other speeds for a time. In the 2024 rules, an increase or a decrease of the speed for a time counts for
 * each special speed too. The 2014 rules have no such rule.
 */
const forOtherSpeeds = ({ruleset}, forTime) => (ruleFor(ruleset, "timedSpeedForAllKinds") ? forTime : 0);

/** The lowest speed that an effect leaves at most: {name, feet}. */
const lowestLimit = effects => effects.filter(({rule}) => rule.speedAtMost).map(({rule, named: {name}}) => ({name, feet: rule.speedAtMost}))
	.reduce((lowest, one) => (one.feet < lowest.feet ? one : lowest), {name: null, feet: Infinity});

/** "Your flying speed increases to 60 feet" counts only for a character that has the speed from another text. */
const raisesLast = speeds => [...speeds.filter(({isRaise}) => !isRaise), ...speeds.filter(({isRaise}) => isRaise)];

/** The speeds without exhaustion and without a condition: {speeds: {walk, climb?, fly?, ...}, parts}. `parts` are the ones of `walk`. */
function wholeSpeeds (facts) {
	const {baseSpeed, textSpeeds, inventory, effects} = facts;
	const items = itemSpeeds(inventory);
	const {parts, forTime} = walkingParts(facts, items);
	const walk = Math.max(0, totalOf(parts));
	const out = {};
	for (const [kind, value] of Object.entries(baseSpeed)) out[kind] = value === "walk" ? walk : value;
	out.walk = walk;
	// The text of a class feature: the higher speed counts.
	for (const {mode, feet, times = 1, isRaise} of raisesLast(textSpeeds.filter(({like}) => !like))) {
		if (isRaise && !out[mode]) continue;
		out[mode] = Math.max(dataNumber(out[mode]), feet ?? Math.floor(walk * times));
	}
	if (items.any) {
		for (const kind of OTHER_KINDS) {
			const value = speedWithItems(kind, facts, items, walk);
			if (value !== null) out[kind] = Math.max(value, dataNumber(out[kind]));
		}
	}
	for (const {mode, like} of textSpeeds) if (like && out[like]) out[mode] = Math.max(dataNumber(out[mode]), out[like]);
	const changed = effects.map(({rule, named: {name}}) => ({name, times: rule.speedTimes || 1}));
	const faster = changed.reduce((best, one) => (one.times > best.times ? one : best), {name: null, times: 1});
	const slower = changed.reduce((worst, one) => (one.times < worst.times ? one : worst), {name: null, times: 1});
	const limit = lowestLimit(effects);
	const slowed = feet => (slower.name ? Math.floor(feet * faster.times * slower.times) : feet * faster.times);
	const now = feet => Math.min(limit.feet, slowed(feet));
	parts.push(part(faster.name, walk * (faster.times - 1)), part(slower.name, slowed(walk) - walk * faster.times), part(limit.name, now(walk) - slowed(walk)));
	const {rule: only, named: owner} = effects.find(({rule}) => rule.onlySpeed) || {};
	if (only) {
		const {mode, feet} = only.onlySpeed;
		return {speeds: {walk: 0, [mode]: now(feet)}, parts: [...parts, part(owner.name, -now(walk))]};
	}
	const all = withMore(out, facts, totalOf(toAllSpeeds(effects)) + forOtherSpeeds(facts, forTime));
	return {speeds: Object.fromEntries(Object.entries(all).map(([kind, feet]) => [kind, now(feet)])), parts};
}

/** What exhaustion leaves of a speed. In 2024 it takes a number of feet, and in 2014 the half or all of it. */
function tiredSpeed (value, ruleset, exhaustion) {
	const less = exhaustionLoss(ruleset, exhaustion).speed;
	if (less) return Math.max(0, value - less);
	const {halfSpeed, noSpeed} = ruleFor(ruleset, "exhaustion");
	if (exhaustion >= noSpeed) return 0;
	return exhaustion >= halfSpeed ? Math.floor(value / 2) : value;
}

/**
 * The speeds now (`speed`), the ones without exhaustion and conditions (`speedWhole`), and the name of the condition that
 * stops the character (`speedZero`), or null. `speedParts` are the parts of the walking speed now.
 */
export function speeds (facts) {
	const {ruleset, exhaustion, conditionRules} = facts;
	const {speeds: speedWhole, parts} = wholeSpeeds(facts);
	const speedZero = conditionRules.find(c => c.rule.still)?.name || null;
	const speed = {};
	for (const [kind, value] of Object.entries(speedWhole)) {
		const left = tiredSpeed(value, ruleset, exhaustion);
		speed[kind] = speedZero && typeof left === "number" ? 0 : left;
	}
	const tired = tiredSpeed(speedWhole.walk, ruleset, exhaustion);
	parts.push(part(exhaustionName(exhaustion), tired - speedWhole.walk), part(speedZero, speed.walk - tired));
	return {speed, speedWhole, speedZero, speedParts: shownParts(parts)};
}
