// A copy of the characters in the storage of the 5etools site, so that "Save State to File" of the site has them too. The
// database of the Ledger stays the main store. "Load State from File" replaces the copy with one that anybody can have
// written. So this module never takes characters from a copy by itself: it makes an offer, and the user decides.
export const COPY_KEY = "adventurers-ledger";

export class StateCopy {
	/**
	 * `site()` gives the storage of the site (`StorageUtil`) or null. `request(path, {method, body})` is the API.
	 * `lastMark` = {get, set} keeps the mark of the last copy from this browser. `onChange()` runs after each change of `state`.
	 */
	constructor ({site, request, lastMark, onChange = () => {}}) {
		Object.assign(this, {site, request, lastMark, onChange});
		// offer: what the copy has and this browser does not: {characters: [{id, name, updatedAt, here}], damaged, noRoom, pictures}.
		// trouble: null, "pictures" (the copy has no pictures, because they did not fit) or "write" (no new copy).
		this.state = {offer: null, trouble: null};
		this.offered = null; // {copy, characters}: what the user says yes or no to, also when the copy changes in the meantime
	}

	#change (patch) {
		this.state = {...this.state, ...patch};
		this.onChange();
	}

	/** Write a new copy. When the old one has something for the user, it stays, and there is an offer. */
	async sync () {
		const site = await this.site();
		if (!site) return;
		const copy = await site.pGet(COPY_KEY);
		const offer = copy && !await this.#isOwn(copy) ? await this.#compare(copy) : null;
		if (!offer) return this.#write(site, Boolean(copy));
		// Until the answer, this copy is no copy of this browser, whatever the user makes here.
		this.lastMark.set(null);
		this.#change({offer});
	}

	/** The last copy of this browser has nothing new: what is only in it was deleted here. This does not count after the database got lost. */
	async #isOwn (copy) {
		if (!copy.mark || copy.mark !== this.lastMark.get()) return false;
		const [{characters}, trash] = await Promise.all([this.request("/api/characters"), this.request("/api/trash")]);
		return characters.length > 0 || trash.characters.length > 0;
	}

	async #compare (copy) {
		const isList = Array.isArray(copy.characters);
		const {characters, damaged, noRoom} = isList ? await this.request("/api/local/restore/preview", {method: "POST", body: {characters: copy.characters}}) : {characters: [], damaged: 1, noRoom: 0};
		if (!characters.length && !damaged && !noRoom) return null;
		this.offered = {copy, characters: characters.map(c => copy.characters[c.at])};
		return {characters, damaged, noRoom, pictures: copy.pictures !== false};
	}

	async #write (site, replace) {
		const {app, kind, characters} = await this.request("/api/local/backup");
		if (characters.length || replace) {
			const mark = crypto.randomUUID();
			const save = (list, pictures) => site.pSet(COPY_KEY, {app, kind, mark, pictures, characters: list});
			let trouble = null;
			try {
				await save(characters, true).catch(async () => {
					trouble = "pictures";
					await save(characters.map(c => ({...c, data: {...c.data, portrait: null}})), false);
				});
				this.lastMark.set(mark);
			} catch (e) {
				console.warn(e);
				trouble = "write";
			}
			this.#change({trouble});
		}
		this.offered = null;
		this.#change({offer: null});
	}

	/** The user takes the offered characters. */
	async take () {
		let {characters} = this.offered;
		if (!this.state.offer.pictures) {
			// A copy without pictures must not delete the ones that are here.
			const here = new Map((await this.request("/api/local/backup")).characters.map(c => [c.id, c.data.portrait]));
			characters = characters.map(c => ({...c, data: {...c.data, portrait: here.get(c.id) || null}}));
		}
		const result = await this.request("/api/local/restore", {method: "POST", body: {app: "adventurers-ledger", kind: "backup", characters}});
		await this.drop();
		return result;
	}

	/** The user keeps only what is here. When another file came in the meantime, its characters are the next offer. */
	async drop () {
		const site = await this.site();
		const same = JSON.stringify(await site.pGet(COPY_KEY)) === JSON.stringify(this.offered?.copy);
		if (same) return this.#write(site, true);
		this.offered = null;
		this.#change({offer: null});
		await this.sync();
	}
}
