// The requests of the pages. Own characters and own parties go to the API in this browser, and the parties of other
// DMs go to their table. This file has no browser code, so tests can connect two of these in one process.
import {sweepTrash} from "../../../../server/trash.js";
import {ApiError} from "../../lib/api-error.js";
import {sha256} from "./sha256.js";
import {Ledger, MARK_LENGTH} from "./ledger.js";
import {TabLive} from "./live.js";
import {TabStore} from "./store.js";
import {TableHost} from "./table-host.js";
import {isInvite} from "./invite.js";
import {brewsOf, look, sourceOf} from "./table-invite.js";
import {Tables} from "./tables.js";

const PARTY_RE = /^\/api\/parties\/([A-Za-z0-9_-]{8,64})(?=\/|$)/;
const CHARACTER_RE = /^\/api\/characters\/([A-Za-z0-9_-]{8,64})$/;
const TABLE_RE = /^\/api\/local\/table\/([A-Za-z0-9_-]{8,64})(\/renew)?$/;
const NOTICES_RE = /^\/api\/local\/notices\/([A-Za-z0-9_-]{8,64})$/;
export const PICTURE_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

export class LedgerApp {
	#asked = new Set(); // marks of pictures that a table was asked for

	/**
	 * `db` has the rows, `transport` makes the direct connections, `channel` is a BroadcastChannel or null.
	 * `dataState` is "unconfigured" while the user has not chosen the rules data. `sharing` tells players at the own
	 * tables where the rules data is (hosted-source.js), or is null. `homebrew()` gives the abbreviations of the homebrew here.
	 */
	constructor ({db, transport, compendium, siteUrl, dataState = "ready", channel = null, sharing = null, homebrew = async () => []}) {
		this.dataState = dataState;
		this.live = new TabLive({usersOf: id => this.ledger.usersOf(id), copy: data => this.ledger.copy(data), channel});
		this.store = new TabStore(db, {live: this.live});
		this.ledger = new Ledger({store: this.store, live: this.live, compendium, siteUrl});
		const onState = partyId => this.live.page(partyId, "table", {});
		this.host = new TableHost({ledger: this.ledger, live: this.live, transport, sharing, homebrew, onState});
		this.tables = new Tables({ledger: this.ledger, live: this.live, transport, onState});
	}

	/** Open the own tables and connect to the others. The pages do not wait for it. */
	async start () {
		await Promise.all([this.host.refresh(), this.tables.start(), this.ledger.step(() => sweepTrash(this.store))]);
	}

	/** The internet is back. */
	retry () {
		this.tables.retry();
	}

	/** End all connections. */
	close () {
		this.host.close();
		this.tables.close();
	}

	picture (mark) {
		return this.ledger.pictures.get(mark) || null;
	}

	async request (method, path, body) {
		const {ledger, tables} = this;
		const {pathname} = new URL(path, "http://local.invalid");
		if (pathname === "/api/session") {
			await ledger.step(() => {}); // the name is in the database
			return {
				user: {id: ledger.me.id, username: ledger.name, named: ledger.hasName, role: "user"}, needsSetup: false, homebrewUploads: "admins",
				data: this.dataState, fivetoolsUrl: ledger.siteUrl,
			};
		}
		if (pathname.startsWith("/api/local/")) return this.#own(method, pathname, body);
		if (pathname === "/api/parties/join" && method === "POST") return this.#join(body);
		if (pathname === "/api/parties/look" && method === "POST" && isInvite(body?.code)) return look(tables.transport, body.code);

		const partyId = PARTY_RE.exec(pathname)?.[1];
		if (partyId && await tables.has(partyId)) {
			const answer = await tables.request(partyId, method, path, body);
			this.#askPictures(partyId, answer.party?.members);
			return answer;
		}
		const characterId = CHARACTER_RE.exec(pathname)?.[1];
		if (characterId && method === "DELETE") await this.#leaveFirst(characterId);
		let answer;
		try {
			answer = await ledger.request(() => ledger.me, method, path, body);
		} catch (e) {
			// The character of another player at a table.
			const table = characterId && method === "GET" && e.status === 404 ? await tables.partyOf(characterId) : null;
			if (!table) throw e;
			return tables.character(table, characterId);
		}
		if (method === "GET" && pathname === "/api/parties") return {parties: [...answer.parties, ...await tables.rows()]};
		if (method === "GET" && characterId) {
			const party = await tables.party(answer.character.partyId);
			// The same rule as `mayAddItems` of the server, for the party of another DM.
			if (party) answer.character.addItems = party.playersAddItems !== false;
		}
		if (method !== "GET" && partyId) await this.host.refresh();
		return answer;
	}

	async #own (method, pathname, body) {
		const {ledger, tables, host} = this;
		if (method === "GET" && pathname === "/api/local/backup") return ledger.backup();
		if (method === "POST" && pathname === "/api/local/restore") return ledger.restore(body);
		if (method === "POST" && pathname === "/api/local/restore/preview") return ledger.previewRestore(body);
		if (method === "PUT" && pathname === "/api/local/name") {
			await ledger.setName(body?.name);
			tables.rename();
			return {name: ledger.name};
		}
		const [, notices] = NOTICES_RE.exec(pathname) || [];
		if (notices && method === "POST") return {notices: await tables.takeNotices(notices)};
		// Whether an invite leads to a party of this player.
		if (method === "POST" && pathname === "/api/local/invite") return this.#invite(tables, body?.code);
		// The rules data of the DM behind an invite, for a player who has none yet.
		if (method === "POST" && pathname === "/api/local/invite/source") return {source: await sourceOf(tables.transport, body?.code)};
		if (method === "POST" && pathname === "/api/local/invite/homebrew") return brewsOf(tables.transport, body?.code, body?.ids);
		const [, partyId, renew] = TABLE_RE.exec(pathname) || [];
		if (!partyId) throw new ApiError(404, "not_found", "Not found");
		const member = await tables.has(partyId);
		if (member && method === "POST") tables.retry(partyId);
		if (member) return {
			role: "member", state: tables.state(partyId), busy: tables.isBusy(partyId), trouble: tables.trouble(partyId),
			waiting: await tables.isWaiting(partyId),
		};
		if (method === "POST" && typeof body?.share === "boolean") await host.setShare(partyId, body.share);
		else if (method === "POST") await (renew ? host.renew(partyId, {address: body?.address === true}) : host.setOpen(partyId, body?.open === true));
		const [invite, link] = [await host.invite(partyId), await host.link(partyId)];
		return {role: "dm", invite, link, ...host.state(partyId), sharing: await host.shares(partyId)};
	}

	/** {partyId} of a party of this player, or else the party that knows an older link (tables.js `olderLink`). `askAgain`: no answer yet. */
	async #invite (tables, text) {
		if (!isInvite(text)) return {partyId: null}; // the player still types
		const partyId = await tables.findParty(text);
		if (partyId) return {partyId};
		try {
			const older = await tables.olderLink(text);
			return older ? {partyId, olderLink: older} : {partyId};
		} catch (e) {
			return e.status === 404 ? {partyId} : {partyId, askAgain: true}; // 404: the invite is not valid
		}
	}

	async #join (body) {
		const {tables, ledger} = this;
		const {code, partyId, characterId, name} = body || {};
		if (name !== undefined) await ledger.setName(name);
		if (isInvite(code)) return tables.join(code, characterId);
		if (partyId && await tables.has(partyId)) return tables.add(partyId, characterId);
		return ledger.request(() => ledger.me, "POST", "/api/parties/join", {code, partyId, characterId});
	}

	async #leaveFirst (characterId) {
		const partyId = await this.ledger.step(() => this.store.characters.get(characterId)?.partyId);
		if (partyId && await this.tables.has(partyId)) await this.tables.leave(partyId, characterId);
	}

	/** The pictures of the others come after the page, because they can be large. */
	async #askPictures (partyId, members) {
		const missing = (members || []).filter(m => typeof m.portrait === "string" && !this.picture(m.portrait) && !this.#asked.has(m.portrait));
		if (!missing.length || this.tables.state(partyId) !== "online") return;
		for (const m of missing) this.#asked.add(m.portrait);
		await Promise.all(missing.map(async ({characterId, portrait: mark}) => {
			const text = await this.tables.picture(partyId, characterId).catch(() => {
				this.#asked.delete(mark); // the next page or event asks again
				return null;
			});
			// The mark is the hash of the picture, so a table cannot replace the picture of somebody else.
			if (typeof text === "string" && PICTURE_RE.test(text) && sha256(text).slice(0, MARK_LENGTH) === mark) this.ledger.pictures.set(mark, text);
		}));
		if (missing.some(m => this.picture(m.portrait))) this.live.page(partyId, "party", {reload: true});
	}

	/** Live events of one party for a page. `onState(connected)` says whether the table answers. Returns a function that ends it. */
	events (partyId, onEvent, onState) {
		const tell = () => onState(["off", "online"].includes(this.tables.state(partyId)));
		const stop = this.live.subscribe(partyId, (event, data) => {
			if (event === "table") tell();
			if (event === "character" && data.look) this.#askPictures(partyId, [{characterId: data.id, portrait: data.look.portrait}]);
			onEvent(event, data);
		});
		tell();
		return stop;
	}
}
