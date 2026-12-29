// Routes for the characters. The rules for a save are in shared/character-fields.js.
import {allSaved} from "./api-fields.js";
import {checkCharacterRoom} from "./character-limit.js";
import {HttpError, readJson, sendJson} from "./http.js";
import {endShares} from "./sidekicks.js";
import {newId} from "./store.js";
import {moveToTrash} from "./trash.js";
import {FieldError, isStateField, mergeChanges, parseChanges, sameValue} from "../shared/character-fields.js";
import {validateCharacter, validateState, validateSummary} from "../shared/character.js";

const CHAR_MAX_BYTES = 1.5 * 1024 * 1024;
// A save of single fields has the old and the new value of each.
const SAVE_MAX_BYTES = 2 * CHAR_MAX_BYTES;
const SENDER_RE = /^[A-Za-z0-9_-]{8,40}$/;

/** A new character of a user, in no party. */
function newDocument (user, data, summary) {
	const now = new Date().toISOString();
	return {id: newId(), ownerId: user.id, partyId: null, createdAt: now, updatedAt: now, version: 1, data, summary};
}

/** List, create, read, copy and delete. */
export function registerCharacters (router, deps, helpers) {
	const {store, live} = deps;
	const {requireUser, limit, mayShop, mayAddItems, getChar, usernameOf, charListItem, visibleData, afterMember} = helpers;

	router.add("GET", "/api/characters", async ctx => {
		const user = requireUser(ctx);
		const mine = store.characters.all().filter(c => c.ownerId === user.id).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
		sendJson(ctx.res, 200, {characters: mine.map(charListItem)});
	});

	const createCharacter = async ctx => {
		const user = requireUser(ctx);
		limit(`charwrite:${user.id}`, 60, 60e3);
		checkCharacterRoom(store, user.id);
		const body = await readJson(ctx.req, CHAR_MAX_BYTES);
		const dataDoc = validateCharacter(body.data);
		const doc = newDocument(user, dataDoc, validateSummary(body.summary));
		await store.characters.put(doc);
		sendJson(ctx.res, 201, {character: {...charListItem(doc), data: doc.data}});
	};
	router.add("POST", "/api/characters", createCharacter);

	router.add("GET", "/api/characters/:id", async ctx => {
		const {doc, access} = getChar(ctx, ctx.params.id, "read");
		sendJson(ctx.res, 200, {character: {
			...charListItem(doc),
			data: visibleData(doc, access),
			access,
			shop: mayShop(ctx.user, doc),
			addItems: mayAddItems(ctx.user, doc),
			owner: usernameOf(doc.ownerId),
		}});
	});

	router.add("GET", "/api/characters/:id/portrait", async ctx => {
		const {doc} = getChar(ctx, ctx.params.id, "read");
		const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(doc.data.portrait || "");
		if (!m) throw new HttpError(404, "not_found", "No portrait");
		const buf = Buffer.from(m[2], "base64");
		ctx.res.writeHead(200, {"Content-Type": m[1], "Cache-Control": "private, no-cache", "ETag": `"p${doc.version}"`, "Content-Length": buf.length});
		ctx.res.end(buf);
	});

	// The character goes to the trash. `?final=1` deletes it at once, for a new one that the player discards.
	router.add("DELETE", "/api/characters/:id", async ctx => {
		const {doc} = getChar(ctx, ctx.params.id, "write");
		limit(`chardelete:${ctx.user.id}`, 120, 60e3);
		const party = doc.partyId ? store.parties.get(doc.partyId) : null;
		// No `await` before the character is gone from the list: a second request must not find it.
		const kept = ctx.url.searchParams.get("final") === "1" ? null : moveToTrash(store, "character", doc.ownerId, {...doc, partyId: null});
		const member = party?.members.find(m => m.characterId === doc.id);
		if (party) {
			party.members = party.members.filter(m => m !== member);
			endShares(party, doc.ownerId);
			afterMember(party, doc.ownerId);
		}
		await allSaved([store.characters.delete(doc.id, {after: kept}), party ? store.parties.put(party) : null], () => {
			// The character is there again, so its party has it again too.
			const now = member && store.characters.get(doc.id) && store.parties.get(party.id);
			if (!now || now.members.some(m => m.characterId === doc.id)) return null;
			now.members.push(member);
			return store.parties.put(now);
		});
		if (party) live.publish(party.id, "party", {reload: true});
		sendJson(ctx.res, 200, {ok: true});
	});

	router.add("POST", "/api/characters/:id/clone", async ctx => {
		const user = requireUser(ctx);
		const {doc} = getChar(ctx, ctx.params.id, "read");
		if (doc.ownerId !== user.id) throw new HttpError(403, "forbidden", "You can only clone your own characters");
		limit(`charwrite:${user.id}`, 60, 60e3);
		checkCharacterRoom(store, user.id);
		const name = `${doc.data.name} (copy)`.slice(0, 80);
		const copy = newDocument(user, {...structuredClone(doc.data), name}, doc.summary);
		await store.characters.put(copy);
		sendJson(ctx.res, 201, {character: charListItem(copy)});
	});
}

/** The changes of a character. */
export function registerSaves (router, deps, helpers) {
	const {store} = deps;
	const {requireUser, limit, getChar, partyOf, charListItem, visibleData, levelRule, heldBy, setData, keepXp, publishCharacter} = helpers;

	const checkRuleset = (doc, dataDoc) => {
		const party = partyOf(doc);
		if (party && party.ruleset !== dataDoc.ruleset) throw new HttpError(400, "ruleset_mismatch", "Character ruleset must match the party ruleset");
	};

	// Save the fields that changed. The rules are in shared/character-fields.js: the newest value of each field wins.
	// The DM can change only the play state. The answer has the whole character when the screen of the sender does not
	// match it: the sender did not know the newest version, or the server kept a newer value.
	router.add("PATCH", "/api/characters/:id", async ctx => {
		const user = requireUser(ctx);
		limit(`charsave:${user.id}`, 240, 60e3);
		getChar(ctx, ctx.params.id, "state");
		const body = await readJson(ctx.req, SAVE_MAX_BYTES);
		// The character or the party may have changed while the body arrived. There is no `await` from here to the save.
		const {doc, access} = getChar(ctx, ctx.params.id, "state");
		let changes;
		try {
			changes = parseChanges(body.changes);
		} catch (e) {
			if (e instanceof FieldError) throw new HttpError(400, "invalid", e.message);
			throw e;
		}
		const stateOnly = changes.every(c => isStateField(c.field));
		// What the rule of the party does not allow stays out. The other changes of the same save still count.
		const rule = levelRule(doc, user);
		const held = [];
		changes = changes.filter(c => {
			const reason = heldBy(rule, doc, c.field, c.value);
			const value = c.field === "levels" ? doc.data.levels : doc.data.state?.xp ?? null;
			if (reason) held.push({field: c.field, kept: true, rule: reason, lost: c.value, value});
			return !reason;
		});
		if (access !== "owner" && !stateOnly) throw new HttpError(403, "forbidden", "Only the owner can change this");
		if (typeof body.sender !== "string" || !SENDER_RE.test(body.sender)) throw new HttpError(400, "invalid", "invalid sender");
		const merged = mergeChanges(doc, changes, {now: Date.now(), sender: body.sender});
		merged.refused += held.length;
		merged.notices.push(...held);
		const known = body.version === doc.version && !merged.refused;
		const summary = body.summary && !held.length && (merged.taken.length || !changes.length) ? validateSummary(body.summary) : doc.summary;
		if (merged.taken.length) {
			const dataDoc = stateOnly ? {...doc.data, state: validateState(merged.data.state, doc.data)} : validateCharacter(merged.data);
			checkRuleset(doc, dataDoc);
			doc.data = dataDoc;
			doc.times = merged.times;
		}
		if (merged.taken.length || !sameValue(summary, doc.summary) || store.characters.unsaved?.has(doc.id)) {
			doc.summary = summary;
			doc.version++;
			doc.updatedAt = new Date().toISOString();
			const version = doc.version;
			const answer = {version, notices: merged.notices, summary, ...(known ? {} : {data: visibleData(doc, access)})};
			await store.characters.put(doc);
			publishCharacter(doc);
			return sendJson(ctx.res, 200, answer);
		}
		sendJson(ctx.res, 200, {version: doc.version, notices: merged.notices, summary: doc.summary, ...(known ? {} : {data: visibleData(doc, access)})});
	});

	// A save of the whole document or of the whole play state. The app does not use these two routes any more. They
	// stay for a tab that is open during an update of the server, and for scripts.
	router.add("PUT", "/api/characters/:id", async ctx => {
		const user = requireUser(ctx);
		limit(`charwrite:${user.id}`, 60, 60e3);
		getChar(ctx, ctx.params.id, "write"); // reject early
		const body = await readJson(ctx.req, CHAR_MAX_BYTES);
		const {doc} = getChar(ctx, ctx.params.id, "write");
		if (body.version !== doc.version) throw new HttpError(409, "conflict", "The character was changed elsewhere - reload to get the latest version");
		const dataDoc = validateCharacter(body.data);
		checkRuleset(doc, dataDoc);
		const rule = levelRule(doc, ctx.user);
		if (heldBy(rule, doc, "levels", dataDoc.levels)) throw new HttpError(403, "level_locked", "The DM of the party has not released this level");
		if (heldBy(rule, doc, "state.xp")) dataDoc.state = keepXp(dataDoc.state, doc);
		setData(doc, dataDoc);
		doc.summary = validateSummary(body.summary);
		doc.version++;
		doc.updatedAt = new Date().toISOString();
		await store.characters.put(doc);
		publishCharacter(doc);
		sendJson(ctx.res, 200, {character: {...charListItem(doc), data: doc.data}});
	});

	router.add("PATCH", "/api/characters/:id/state", async ctx => {
		const user = requireUser(ctx);
		limit(`charstate:${user.id}`, 240, 60e3);
		getChar(ctx, ctx.params.id, "state"); // reject early
		const body = await readJson(ctx.req, 64 * 1024);
		const {doc} = getChar(ctx, ctx.params.id, "state");
		// This old route does not know the experience points.
		setData(doc, {...doc.data, state: keepXp(validateState(body.state, doc.data), doc)});
		if (body.summary) doc.summary = validateSummary(body.summary);
		doc.version++;
		doc.updatedAt = new Date().toISOString();
		await store.characters.put(doc);
		publishCharacter(doc);
		sendJson(ctx.res, 200, {version: doc.version, state: doc.data.state});
	});
}
