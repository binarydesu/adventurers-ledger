// The part of the API that one person without a server needs. The answers have the same form as those of
// server/api.js. This file has no browser code, so tests can run it with a store in memory.
import {ValidationError, validateCharacter, validateState, validateSummary} from "../../../../shared/character.js";
import {FieldError, isStateField, mergeChanges, parseChanges, sameValue} from "../../../../shared/character-fields.js";
import {ApiError} from "../../lib/api-error.js";

export const MAX_CHARACTERS = 200;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

const newId = () => {
	// randomUUID needs HTTPS or localhost, and a site in the home network can have neither.
	const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
	return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
};

const listItem = doc => ({
	id: doc.id, name: doc.data.name, ruleset: doc.data.ruleset, partyId: null, updatedAt: doc.updatedAt, version: doc.version, summary: doc.summary || null,
	portrait: doc.data.portrait || null, picture: doc.data.picture || null, avatar: doc.data.avatar || null, crest: doc.data.crest || null,
});

/** The answer to a save of single fields, and the changed document in `doc`. The owner is the only writer here. */
function save (doc, body, now) {
	const changes = parseChanges(body.changes);
	const merged = mergeChanges(doc, changes, {now, sender: body.sender});
	const known = body.version === doc.version && !merged.refused;
	const summary = body.summary && (merged.taken.length || !changes.length) ? validateSummary(body.summary) : doc.summary;
	const next = {...doc, summary};
	if (merged.taken.length) {
		next.data = changes.every(c => isStateField(c.field)) ? {...doc.data, state: validateState(merged.data.state, doc.data)} : validateCharacter(merged.data);
		next.times = merged.times;
	}
	const changed = merged.taken.length > 0 || !sameValue(summary, doc.summary);
	if (changed) Object.assign(next, {version: doc.version + 1, updatedAt: new Date(now).toISOString()});
	return {doc: changed ? next : null, answer: {version: next.version, notices: merged.notices, summary, ...(known ? {} : {data: next.data})}};
}

/**
 * `store` has all(), get(id), update(id, change) and delete(id). `change` gets the stored document or null, and gives
 * the document to store or null for no change. It runs inside one transaction, so two tabs cannot mix their saves.
 * `monsters()` gives {list, stats}. The result is api(method, path, body).
 */
export function createLocalApi ({store, monsters, siteUrl, now = Date.now}) {
	const notFound = what => new ApiError(404, "not_found", `${what} not found`);
	const read = async id => {
		const doc = ID_RE.test(id) ? await store.get(id) : null;
		if (!doc) throw notFound("Character");
		return doc;
	};
	const create = async ({data, summary}) => {
		if ((await store.all()).length >= MAX_CHARACTERS) throw new ApiError(400, "too_many", `Character limit reached (${MAX_CHARACTERS})`);
		const at = new Date(now()).toISOString();
		const doc = {id: newId(), createdAt: at, updatedAt: at, version: 1, data: validateCharacter(data), summary: validateSummary(summary)};
		await store.update(doc.id, () => doc);
		return {character: {...listItem(doc), data: doc.data}};
	};

	const routes = [
		["GET", /^\/api\/session$/, () => ({user: {id: "local", username: "", role: "user"}, needsSetup: false, homebrewUploads: "admins", data: "ready", fivetoolsUrl: siteUrl})],
		["GET", /^\/api\/parties$/, () => ({parties: []})],
		["GET", /^\/api\/data\/monsters$/, async () => ({monsters: (await monsters()).list})],
		["GET", /^\/api\/data\/monster$/, async ({query}) => {
			const monster = (await monsters()).stats.get(String(query.get("k") || "").toLowerCase());
			if (!monster) throw notFound("Monster");
			return {monster};
		}],
		["GET", /^\/api\/characters$/, async () => {
			const docs = await store.all();
			return {characters: docs.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).map(listItem)};
		}],
		["POST", /^\/api\/characters$/, ({body}) => create(body)],
		["GET", /^\/api\/characters\/([^/]+)$/, async ({id}) => {
			const doc = await read(id);
			return {character: {...listItem(doc), data: doc.data, access: "owner", shop: true, addItems: true, owner: ""}};
		}],
		["PATCH", /^\/api\/characters\/([^/]+)$/, async ({id, body}) => {
			let answer = null;
			await store.update(id, doc => {
				if (!doc) return null;
				const saved = save(doc, body, now());
				answer = saved.answer;
				return saved.doc;
			});
			if (!answer) throw notFound("Character");
			return answer;
		}],
		["DELETE", /^\/api\/characters\/([^/]+)$/, async ({id}) => {
			await read(id);
			await store.delete(id);
			return {ok: true};
		}],
		["POST", /^\/api\/characters\/([^/]+)\/clone$/, async ({id}) => {
			const doc = await read(id);
			return create({data: {...doc.data, name: `${doc.data.name} (copy)`.slice(0, 80)}, summary: doc.summary});
		}],
		["GET", /^\/api\/local\/backup$/, async () => ({app: "adventurers-ledger", kind: "backup", characters: (await store.all()).map(({id, createdAt, updatedAt, data, summary}) => ({id, createdAt, updatedAt, data, summary}))})],
		["POST", /^\/api\/local\/restore$/, ({body}) => restore(body)],
	];

	/** Load a backup file. A character that is here already stays, unless the one in the file is newer. */
	async function restore (file) {
		if (file?.app !== "adventurers-ledger" || file.kind !== "backup" || !Array.isArray(file.characters)) throw new ApiError(400, "invalid", "This is not a backup file of this app");
		// Check every character first, so that a bad file changes nothing.
		const docs = file.characters.map(c => {
			if (!ID_RE.test(c?.id) || Number.isNaN(Date.parse(c.updatedAt))) throw new ApiError(400, "invalid", "The backup file is damaged");
			const updatedAt = new Date(c.updatedAt).toISOString();
			return {id: c.id, createdAt: Number.isNaN(Date.parse(c.createdAt)) ? updatedAt : new Date(c.createdAt).toISOString(), updatedAt, version: 1, data: validateCharacter(c.data), summary: validateSummary(c.summary)};
		});
		const have = new Set((await store.all()).map(d => d.id));
		if (new Set([...have, ...docs.map(d => d.id)]).size > MAX_CHARACTERS) throw new ApiError(400, "too_many", `Character limit reached (${MAX_CHARACTERS})`);
		const result = {added: 0, updated: 0, kept: 0};
		for (const doc of docs) {
			await store.update(doc.id, old => {
				if (!old) {
					result.added++;
					return doc;
				}
				if (old.updatedAt >= doc.updatedAt) {
					result.kept++;
					return null;
				}
				result.updated++;
				// An open tab knows the old version. The next number makes it load the document again.
				return {...doc, version: old.version + 1};
			});
		}
		return result;
	}

	return async (method, path, body) => {
		const url = new URL(path, "http://local.invalid");
		for (const [m, re, run] of routes) {
			const match = m === method ? re.exec(url.pathname) : null;
			if (!match) continue;
			try {
				return await run({id: match[1], query: url.searchParams, body: body ?? {}});
			} catch (e) {
				if (e instanceof ApiError) throw e;
				if (e instanceof ValidationError || e instanceof FieldError) throw new ApiError(400, "invalid", e.message);
				// For example a full disk. The save queue tries again after a status from 500.
				throw new ApiError(507, "storage", `The browser could not store or read the data: ${e.message}`);
			}
		}
		throw new ApiError(404, "not_found", "This function needs the Ledger server");
	};
}
