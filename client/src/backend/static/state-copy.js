// A copy of the characters in the storage of the 5etools site, so that "Save State to File" of the site has them too. The
// database of the Ledger stays the main store. "Load State from File" replaces the copy with one that anybody can have
// written. So this module never takes characters from a copy by itself: it makes an offer, and the user decides.
export const COPY_KEY = "adventurers-ledger";

export class StateCopy {
	/**
	 * `site()` gives the storage of the site (`StorageUtil`) or null. `request(path, {method, body})` is the API.
	 * `last` = {get, set} keeps the mark of the last copy from this browser. `onState(patch)` gets the changes of `state`.
	 */
	constructor ({site, request, last, onState = () => {}}) {
		Object.assign(this, {site, request, last, onState});
		// offer: {characters: [{id, name, updatedAt, here}], damaged: number, pictures: boolean}, what the copy has and this browser does not.
		// trouble: null, "pictures" (the copy has no pictures, because they did not fit) or "write" (no new copy).
		this.state = {offer: null, trouble: null};
		this.offered = [];
	}

	#change (patch) {
		this.state = {...this.state, ...patch};
		this.onState(this.state);
	}

	/** Write a new copy. When the old one has something for the user, it stays, and there is an offer. */
	async sync () {
		const site = await this.site();
		if (!site) return;
		const copy = await site.pGet(COPY_KEY);
		const offer = copy && !await this.#isOwn(copy) ? await this.#compare(copy) : null;
		if (offer) this.#change({offer});
		else await this.#write(site, Boolean(copy));
	}

	/** The last copy of this browser has nothing new: what is only in it was deleted here. This does not count after the database got lost. */
	async #isOwn (copy) {
		if (!copy.mark || copy.mark !== this.last.get()) return false;
		const [{characters}, trash] = await Promise.all([this.request("/api/characters"), this.request("/api/trash")]);
		return characters.length > 0 || trash.characters.length > 0;
	}

	async #compare (copy) {
		const isList = Array.isArray(copy.characters);
		const {characters, damaged} = isList ? await this.request("/api/local/restore/preview", {method: "POST", body: {characters: copy.characters}}) : {characters: [], damaged: 1};
		if (!characters.length && !damaged) return null;
		const ids = new Set(characters.map(c => c.id));
		// What the user says yes to, also when the copy changes in the meantime.
		this.offered = isList ? copy.characters.filter(c => ids.has(c?.id)) : [];
		return {characters, damaged, pictures: copy.pictures !== false};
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
				this.last.set(mark);
			} catch (e) {
				console.warn(e);
				trouble = "write";
			}
			this.#change({trouble});
		}
		this.offered = [];
		this.#change({offer: null});
	}

	/** The user takes the offered characters. */
	async take () {
		let characters = this.offered;
		if (!this.state.offer.pictures) {
			// A copy without pictures must not delete the ones that are here.
			const here = new Map((await this.request("/api/local/backup")).characters.map(c => [c.id, c.data.portrait]));
			characters = characters.map(c => ({...c, data: {...c.data, portrait: here.get(c.id) || null}}));
		}
		const result = await this.request("/api/local/restore", {method: "POST", body: {app: "adventurers-ledger", kind: "backup", characters}});
		await this.drop();
		return result;
	}

	/** The user keeps only what is here. */
	async drop () {
		await this.#write(await this.site(), true);
	}
}
