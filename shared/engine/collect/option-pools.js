// The Pools of optional features that classes, feats, species and other options open, such as invocations or maneuvers.
import {optionColumns} from "../class-table.js";
import {progressionAt, slug} from "../../util.js";

export class OptionPools {
	constructor () {
		this.all = []; // {id, name, types, limit, origin, isFromTable}
		this.read = 0;
	}

	/**
	 * Opens the Pools of the field `optionalfeatureProgression` of an entry, or the ones that only its table has. `owner` is the part of the id that names the
	 * entry. The same Pool at a higher level has a higher limit.
	 */
	open (ent, owner, level, origin) {
		const isFromTable = !ent.optionalfeatureProgression;
		for (const {name, progression, featureType} of ent.optionalfeatureProgression || optionColumns(ent)) {
			const limit = progressionAt(progression, level);
			if (!limit) continue;
			const id = `opt:${owner}:${slug(name)}`;
			const known = this.all.find(pool => pool.id === id);
			if (known) known.limit = Math.max(known.limit, limit);
			else this.all.push({id, name, types: featureType || [], limit, origin, isFromTable});
		}
	}

	get hasUnread () {
		return this.read < this.all.length;
	}

	/** The next Pool that nobody has read, or null. */
	next () {
		return this.hasUnread ? this.all[this.read++] : null;
	}
}
