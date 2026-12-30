// Whether the character itself makes the attack in a sentence. "You can make an attack" gives one, but "you can command it
// to make an attack" and "when you make an attack" do not. The sentence is in lower case.

/** Before the attack: "you can", "you use your reaction to", or "as a bonus action, you raise your lamp to". Not "allies near you may". */
const YOU_CAN = /^.*(?:(?<!\b(?:of|near|around|hear|see) )\byou (?:can|may) (?!see\b|hear\b)|(?<!\b(?:when|whenever|if|once|before|after) )\byou (?=use (?:a|your) (?:bonus action|reaction|action) to\b)|^as (?:an?|your) (?:bonus |magic )?(?:action|reaction), you (?=[a-z]+ [^,;:]{1,120} (?:to|and) $))(?<way>[^;:]*)$/;
const WHEN = "(?:when|if|after|immediately after) [^,]{1,120}";
const COMMAND = new RegExp(`^(?:${[
	// "As a bonus action, make one attack", "As a reaction, when a foe leaves your reach, make one attack"
	`as (?:a|an|your) (?:(?:bonus |magic )?action|reaction)(?: ${WHEN})?, (?:${WHEN}, )?`,
	"(?:(?:bonus )?action|reaction): ",
	// "If you do, make one attack", "If the attack misses, make one attack"
	"(?:if|when) (?:you do|(?:the|that|this) (?:triggering )?attack misses(?: you)?), ",
	// "Make one attack"
	"(?:then )?",
].join("|")})(?:you )?$`);
/** Such a word between "you can" and the attack: somebody else attacks, or it is a condition. */
const OF_ANOTHER = /\b(?:can|may|must|when|whenever|if|while|until|instead|rather|before|after|allow|let|command|direct|order|cause|force|grant|give|allows|lets|compel|have|is|are|about|it|they|them)\b/;
/** Words of the list above that mean the target here: "move up to your speed toward it and make one attack" */
const HARMLESS = /\b(?:toward|towards|to|against|near|beside|behind|at|from|on|of|reach) (?:it|them)\b|\btake the damage instead\b|\bbefore the (?:triggering )?attack (?:roll|deals damage)\b/g;

/** "You and friendly creatures within 10 feet of you can": the character is one of them. */
const YOU_AND_OTHERS = /^you and [^,;:]{1,80}? (?=(?:can|may) )/;

/** Whether the character itself makes the attack behind these words, and not only under a condition. */
export function isOwnAttack (before) {
	const line = before.replace(YOU_AND_OTHERS, "you ");
	const way = YOU_CAN.exec(line)?.groups.way;
	return way === undefined ? COMMAND.test(line) : !OF_ANOTHER.test(way.replace(HARMLESS, ""));
}
