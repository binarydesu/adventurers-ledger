// The values that stay text on purpose, each with its reason. A person or two readers looked at each of them. The count of
// rule-coverage.mjs does not call them missing, and the lists show the reason. Keep the list short: a value that a reader
// can find does not belong here, and a kind of sentence that is never a value belongs in the patterns of promises.js.
import {lc} from "../../shared/util.js";

/** The reasons. There are no others. */
export const REASONS = {
	others: "Another creature has the value, not the character and not its companion.",
	story: "Only the DM can tell when it counts, or how much it is.",
	row: "The sheet has the action, the reaction or the counter with the text. The value lasts for a moment only.",
	note: "The sheet has the number as a note and sends the player to the text for the moment.",
	elsewhere: "The sheet has the value in another place, which the count cannot compare with the text.",
	noLimit: "The feature has no number of uses. The text only names what another use costs, or how long one lasts.",
	needs: "The value counts for a character with something that the character of the count does not have.",
	noValue: "The sentence names such a word, but it gives the character nothing of this kind.",
	playtest: "Playtest material that no book has.",
};

/** "name|source" of a feature -> {kind: reason} */
const TEXTS = {
	__proto__: null,
	"overchannel|phb": {uses: "noLimit"},
	"overchannel|xphb": {uses: "noLimit"},
	"protection of the talisman|tce": {save: "others"},
	"severed from dreams|erlw": {immune: "story"},
	"khenra twins|psa": {immune: "story"},
	"favored in house|efa": {uses: "story"},
	"ghostly gaze|xge": {sense: "row"},
	"mantle of whispers|xge": {check: "note"},
	"spell breaker|xphb": {check: "note"},
	// The note names the saving throw, because the bonus of the shield counts there and not for the armor class.
	"shield master|phb": {ac: "elsewhere"},
	// The counter of Lunar Embodiment and the ones of the runes have these uses.
	"waxing and waning|dsotdq": {uses: "elsewhere"},
	"master of runes|tce": {uses: "elsewhere"},
	// The spells of the domain or of the Decision stand in the tab "Spells".
	"divine domain|phb": {spell: "elsewhere"},
	"vestige spells|au": {spell: "elsewhere"},
	"fey gift|efa": {spell: "elsewhere"},
	"sacred oath|phb": {spell: "elsewhere"},
	// The armor class counts with one weapon only.
	"revenant blade|erlw": {ac: "needs"},
	// The spells come from the dragonmark of the character.
	"potent dragonmark|efa": {spell: "needs"},
	// Each portal has its own limit.
	"planar wanderer|sato": {uses: "story"},
	// Partner books. The creature, the companion or an ally has the value.
	"motorist|obojimatalesyatamon": {ac: "others"},
	"dark bargain|humblewoodcampaignsetting": {damage: "noValue"},
	"perfect weapon|exploringeberron24": {ac: "row"},
	"symbiotic reinforcement|helianasguidetomonsterhunting": {ac: "row"},
	"self improvement|helianasguidetomonsterhunting": {save: "note"},
	"shadow bind|bookofebontides": {save: "note"},
	"fox|obojimatallgrass": {save: "note"},
	"vocalist arcanist|obojimatallgrass": {attack: "note"},
	// The benefits of a critical hit, of the combo and of the cantrip are no bonus of this kind.
	"heroic rush|northlandsworldbook": {attack: "note"},
	"special moves|valdaplayerpack": {attack: "noValue"},
	"lightning caster|grimhollowpg24": {reaction: "noValue"},
	"final fzeg bloodline|grimhollowpg24": {attack: "noValue"},
	"faster crafting|northlandsworldbook": {uses: "noLimit"},
	// The player and the DM choose the spell again and again, or the DM says which of two rules counts.
	"arcane prototype|exploringeberron24": {spell: "story"},
	"blessing of angrboda and bergelmir|northlandsworldbook": {spell: "story"},
	"osteoderms|partnereddddod": {ac: "story"},
	// The number grows with the stage of the transformation, which only the DM gives.
	"sangromancy specialist|grimhollowpg24": {uses: "story"},
	// The data has no list of these curses.
	"grandmother's curse|grimhollowpg24": {spell: "needs"},
	"group assault|cthulhutorchlight": {damage: "others", attack: "others"},
	"tactical assault|cthulhutorchlight": {check: "others"},
	"bone spikes|whereevillives": {damage: "others", attack: "others"},
	"tentacle arms|whereevillives": {reach: "others"},
	"chromatophores|whereevillives": {uses: "others"},
	"powerful jaws|fleemortals": {damage: "others"},
	"agile flyer|fleemortals": {check: "others", save: "others"},
	"clever claws|fleemortals": {check: "others"},
	"night hunter|fleemortals": {check: "others"},
	"durable|fleemortals": {save: "others"},
	"used to filth|fleemortals": {resist: "others", immune: "others"},
	"bree-pony|tlotrr": {check: "others", save: "others", ac: "others"},
	"rune-craft|tlotrr": {critical: "others"},
	"eternal wheel|crookedmoon14": {resist: "others"},
	"eternal wheel|crookedmoon24": {resist: "others"},
	"flower circle|fgofd24": {resist: "others"},
	"entropy's apex|grimhollowpg24": {critical: "others"},
	"aura of holy purge|grimhollowpg24": {uses: "others"},
	"aura of righteous mercy|grimhollowpg24": {uses: "others"},
	"scorpion anchor|grimhollowpg24": {action: "others"},
	"devastator|illriggerrevised": {reaction: "others"},
	"pocket familiar|helianasguidetomonsterhunting": {attack: "others", immune: "others"},
	"soul bond|helianasguidetomonsterhunting": {uses: "others"},
	"elemental discharge i|helianasguidetomonsterhunting": {uses: "others"},
	"companion surge i|helianasguidetomonsterhunting": {uses: "others"},
	"modular upgrades i|helianasguidetomonsterhunting": {uses: "others"},
	"material enhancement|24griffonssaddlebag1": {ac: "others"},
	// The words of a rest say how long something lasts, or the limit is one for each creature or each object.
	"oracle illumination|obojimatallgrass": {uses: "noLimit"},
	"arcane quirk|obojimatallgrass": {uses: "noLimit"},
	"bewitched effigy|crookedmoon14": {uses: "noLimit"},
	"bewitched effigy|crookedmoon24": {uses: "noLimit"},
	"impromptu artisan|grimhollowpg24": {uses: "noLimit"},
	"meditative rest|grimhollowpg24": {uses: "noLimit"},
	"power nap|grimhollowpg24": {uses: "noLimit"},
	"unnatural healer|grimhollowpg24": {uses: "noLimit"},
	"field surgeon|griffonssaddlebag2": {uses: "noLimit"},
	// The expertise needs the proficiency, and the slot needs a class with spells.
	"impressionist|24griffonssaddlebag1": {proficiency: "needs"},
	"shadowsteel caster|grimhollowpg24": {uses: "needs"},
	// Another feature gives the same value already.
	"lycanthrope|valdaplayerpack2": {speed: "elsewhere"},
	"keen senses|foequickstone": {proficiency: "elsewhere"},
	// The text has no number for it, or only the DM knows how much it is.
	"blood affinity|bookofebontides": {uses: "elsewhere"},
	"superior milestone: herald|northlandsworldbook": {uses: "story"},
	"melted appearance|grimhollowpg24": {sense: "noValue"},
	"driver|grimhollowpg24": {action: "noValue"},
	"readied magic|foequickstone": {action: "noValue"},
	"dis's onslaught (passive)|illriggerrevised": {bonusAction: "noValue"},
	"beyond coincidence|obojimatalesyatamon": {proficiency: "noValue"},
	// The sheet has the action with its text. The value lasts for a moment only.
	"personal bastion|grimhollowpg24": {speed: "row", bonusAction: "row"},
	"skeletal mastery|sgehpp": {speed: "row"},
	"divine wealth|foequickstone": {save: "row"},
	"hone the blade|uathemysticclass": {damage: "playtest"},
	"strength of mind|uathemysticclass": {proficiency: "playtest"},
	"elemental mastery|uathemysticclass": {immune: "playtest"},
	"arcane dabbler|uathemysticclass": {spell: "playtest"},
	// ---------- Items ----------
	// The attack with the weapon has the bonus while this ammunition is loaded.
	...Object.fromEntries(["+1", "+2", "+3"].flatMap(bonus => ["dmg", "xdmg"].map(book => [`${bonus} ammunition|${book}`, {damage: "elsewhere"}]))),
	// The player or the maker of the item picks the spell again and again.
	"lorehold primer|scc": {spell: "story"},
	"prismari primer|scc": {spell: "story"},
	"quandrix primer|scc": {spell: "story"},
	"silverquill primer|scc": {spell: "story"},
	"witherbloom primer|scc": {spell: "story"},
	"thayan spell tattoo|frhof": {spell: "story"},
	// Chance says what a card gives.
	"deck of many things|dmg": {check: "story", proficiency: "story"},
	"deck of many things|xdmg": {advantage: "story", proficiency: "story"},
	"deck of many more things|bmt": {speed: "story", immune: "story", proficiency: "story"},
	"deck of several things|llk": {advantage: "story", proficiency: "story", check: "story"},
	"deck of wonder|bmt": {hp: "story", damage: "story", resist: "story", initiative: "story", sense: "story"},
	"gambler's blade|llk": {damage: "story"},
	"pyroconverger|ggr": {uses: "story"},
	// Another use before the rest costs a saving throw, and the item has no limit.
	"ring of x-ray vision|dmg": {uses: "noLimit"},
	"ring of x-ray vision|xdmg": {uses: "noLimit"},
	"ring of the copycat|coa": {uses: "others"},
	"lost crown of besilmer|pota": {save: "others"},
	// The proficiency or the bonus belongs to this weapon, or the item needs an upgrade, a score or a weapon.
	"claws of the umber hulk|pota": {proficiency: "elsewhere"},
	"snicker-snack|wbtw": {proficiency: "needs"},
	"travel alchemical kit|ai": {proficiency: "needs"},
	"bow of melodies|bmt": {proficiency: "needs"},
	"donjon's sundering sphere|bmt": {damage: "needs"},
	"nightbringer|mcv2dc": {sense: "needs"},
	// ---------- Spells ----------
	// The row of the spell has its text, and the advantage is for one roll or against one target.
	"bigby's hand|phb": {advantage: "row"},
	"shocking grasp|phb": {advantage: "row"},
	"guided prayer|wow": {advantage: "row"},
	"infernal calling|xge": {advantage: "row", check: "noValue"},
	"shadow blade|xge": {advantage: "row"},
	"zephyr strike|xge": {advantage: "row", speed: "row"},
	"rain of fire|wow": {advantage: "row"},
	"true strike|phb": {advantage: "row"},
	"storm sphere|xge": {advantage: "row"},
	"fel rush|wow": {speed: "row"},
	"fiery brand|wow": {resist: "row"},
	"fabricate|phb": {proficiency: "noValue"},
	"fabricate|xphb": {proficiency: "noValue"},
	"shapechange|phb": {sense: "noValue"},
	"danse macabre|xge": {damage: "others"},
	"simulacrum|xphb": {healing: "others"},
	"animate objects|xphb": {higherLevel: "others"},
	// The book does not say which of the two kinds of damage grows.
	"emberstorm|wow": {higherLevel: "story"},
};

/** The reason why a value of a feature is text, as a key of REASONS, or null. */
export const reasonFor = ({name, source}, kind) => TEXTS[lc(`${name}|${source}`)]?.[kind] || null;
/** All entries, for the tests: [{key, kind, reason}]. */
export const allReasons = () => Object.entries(TEXTS).flatMap(([key, kinds]) => Object.entries(kinds).map(([kind, reason]) => ({key, kind, reason})));
