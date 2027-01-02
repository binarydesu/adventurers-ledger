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
};

/** The reason why a value of a feature is text, as a key of REASONS, or null. */
export const reasonFor = ({name, source}, kind) => TEXTS[lc(`${name}|${source}`)]?.[kind] || null;
/** All entries, for the tests: [{key, kind, reason}]. */
export const allReasons = () => Object.entries(TEXTS).flatMap(([key, kinds]) => Object.entries(kinds).map(([kind, reason]) => ({key, kind, reason})));
