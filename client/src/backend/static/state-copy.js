// A copy of the characters, the parties of the DM, the NPCs and the roll tables in the storage of the 5etools site, so that
// "Save State to File" of the site has them too. It has the form of the backup file. The database of the Ledger stays the
// main store. "Load State from File" replaces the copy with one that anybody can have written. So this module never takes
// something from a copy by itself: it makes an offer, and the user decides.
import {DM_DOCS} from "../../../../shared/dm-docs.js";

/** The lists of a backup file. */
export const LISTS = ["characters", "parties", ...DM_DOCS.map(kind => kind.key)];
const isEmpty = lists => LISTS.every(key => !lists[key]?.length);

export const COPY_KEY = "adventurers-ledger";
const NO_SETTINGS = {read: async () => ({}), take: async () => {}};

export class StateCopy {
	/**
	 * `site()` gives the storage of the site (`StorageUtil`) or null. `request(path, {method, body})` is the API.
	 * `lastMark` = {get, set} keeps the mark of the last copy from this browser.
	 * `settings` = {read, take} are the settings that go along. `onChange()` runs after each change of `state`.
	 */
	constructor ({site, request, lastMark, settings = NO_SETTINGS, onChange = () => {}}) {
		Object.assign(this, {site, request, lastMark, settings, onChange});
		// offer: what the copy has and this browser does not: a list [{id, name, updatedAt, here}] for each of LISTS, and
		// {damaged, noRoom, pictures}.
		// trouble: null, "pictures" (the copy has no pictures, because they did not fit) or "write" (no new copy).
		this.state = {offer: null, trouble: null};
		this.offered = null; // {copy, lists}: what the user says yes or no to, also when the copy changes in the meantime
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
		const here = await Promise.all([this.request("/api/local/backup"), this.request("/api/trash")]);
		return !here.every(isEmpty);
	}

	async #compare (copy) {
		const found = await this.request("/api/local/restore/preview", {method: "POST", body: copy});
		// Each copy has the list of the characters, also an empty one.
		if (copy.characters === undefined) found.damaged++;
		if (isEmpty(found) && !found.damaged && !found.noRoom) return null;
		this.offered = {copy, lists: Object.fromEntries(LISTS.map(key => [key, found[key].map(x => copy[key][x.at])]))};
		return {...found, pictures: copy.pictures !== false};
	}

	async #write (site, replace) {
		const all = await this.request("/api/local/backup");
		if (!isEmpty(all) || replace) {
			const settings = await this.settings.read();
			const mark = crypto.randomUUID();
			const save = (characters, pictures) => site.pSet(COPY_KEY, {...all, settings, mark, pictures, characters});
			let trouble = null;
			try {
				await save(all.characters, true).catch(async () => {
					trouble = "pictures";
					await save(all.characters.map(c => ({...c, data: {...c.data, portrait: null}})), false);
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

	/** The user takes what the offer names. */
	async take () {
		let {characters} = this.offered.lists;
		if (!this.state.offer.pictures) {
			// A copy without pictures must not delete the ones that are here.
			const here = new Map((await this.request("/api/local/backup")).characters.map(c => [c.id, c.data.portrait]));
			characters = characters.map(c => ({...c, data: {...c.data, portrait: here.get(c.id) || null}}));
		}
		const body = {app: "adventurers-ledger", kind: "backup", ...this.offered.lists, characters};
		const result = await this.request("/api/local/restore", {method: "POST", body});
		await this.settings.take(this.offered.copy.settings);
		await this.drop();
		return result;
	}

	/** The user keeps only what is here. When another file came in the meantime, it is the next offer. */
	async drop () {
		const site = await this.site();
		const same = JSON.stringify(await site.pGet(COPY_KEY)) === JSON.stringify(this.offered?.copy);
		if (same) return this.#write(site, true);
		this.offered = null;
		this.#change({offer: null});
		await this.sync();
	}
}
