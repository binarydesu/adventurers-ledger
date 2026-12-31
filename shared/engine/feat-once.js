// Which feats a character can take again. In both rules versions, a feat counts once, unless it says otherwise. Many books
// say it only in the text, so the field `repeatable` of the data is not enough.
import {lc} from "../util.js";
import {plainTexts} from "./feature-text.js";

const AGAIN = /\b(?:take|taken|select|selected|choose|chosen|pick|picked|gain|gained)\b[^.]{0,40}\b(?:more than once|multiple times|several times|any number of times)\b/i;
const NOT_AGAIN = /\b(?:can't|can’t|cannot|can not|may not)\b[^.]{0,60}\bmore than once\b/i;
/** The next time needs another choice, for example another damage type. */
const OTHER_CHOICE = /\bdifferent\b[^.]*\beach time\b|\beach time\b[^.]*\bdifferent\b/i;

/** Whether a random pick can take this feat a second time. A feat that asks for another choice each time comes only once. */
function canRepeat (feat) {
	const texts = plainTexts(feat.entries);
	const says = pattern => texts.some(text => pattern.test(text));
	if (says(NOT_AGAIN) || says(OTHER_CHOICE)) return false;
	return feat.repeatable === true || says(AGAIN);
}

/** The feats of a character while `fill` picks new ones. The same name in another book is the same feat. */
export class TakenFeats {
	#names;
	#feats;

	constructor (features, feats) {
		this.#names = new Set(features.filter(({feat}) => feat).map(({name}) => lc(name)));
		this.#feats = feats;
	}

	/** Whether the character can take the option with this value. A value that is no feat, such as the ability scores, is free. */
	allows (value) {
		const feat = this.#feats.get(value);
		return !feat || !this.#names.has(lc(feat.name)) || canRepeat(feat);
	}

	/** Remembers the feat of an Answer: a key, or the feat of an ability score increase. */
	add (value) {
		const feat = this.#feats.get(value?.feat ?? value);
		if (feat) this.#names.add(lc(feat.name));
	}
}
