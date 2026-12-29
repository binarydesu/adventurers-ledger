// Party notes: session recaps and handouts that the Dungeon Master writes for a party.
// Each note is visible to the DM only, or to every member of the party ("visible"). The server removes
// hidden notes before it answers a player or pushes a live update to a player.

import {readJson, sendJson, HttpError} from "./http.js";
import {newId, isId} from "./store.js";
import {validateNoteEntry} from "../shared/character.js";

export const NOTE_LIMITS = Object.freeze({
	count: 100,
	// All note texts of one party together. The server writes the party file on every dice roll, so it stays small.
	totalChars: 200000,
	bodyBytes: 64 * 1024,
});

/** What counts for `totalChars`, here and in the restore of a backup: the texts, without the titles. */
export const noteChars = notes => notes.reduce((sum, n) => sum + n.text.length, 0);

const isPlain = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** Notes of a party. Parties from older versions have none. */
const notesOf = party => party.notes || [];

/** What a role may see: the DM sees all notes, everyone else only the visible ones. */
export const visibleNotes = (party, role) => notesOf(party).filter(n => role === "dm" || n.visible);

/**
 * Register the routes. The caller passes its helpers, so that this file uses the same access checks
 * as the rest of the API: getParty(ctx, id, {dm}) throws 401, 404 or 403.
 */
export function registerNotes (router, {store, live, getParty, limit}) {
	const publishChange = (party, before, after) => {
		// before and after: the note as it was and as it is. Null for "did not exist" and "was deleted".
		live.publishEach(party.id, "notes", c => {
			const note = after || before;
			if (c.userId === party.dmId) return after ? {op: "upsert", note: after} : {op: "delete", id: note.id};
			if (after?.visible) return {op: "upsert", note: after};
			// A player that has seen the note must lose it when it becomes hidden or is deleted.
			if (before?.visible) return {op: "delete", id: note.id};
			return undefined;
		});
	};

	/** Fields that a client may set. The server sets everything else. */
	const readFields = (body, path) => {
		if (!isPlain(body)) throw new HttpError(400, "invalid", "Invalid note");
		const fields = validateNoteEntry(body, path);
		if (!fields.title.trim()) throw new HttpError(400, "invalid", "A note needs a title");
		if (body.visible != null && typeof body.visible !== "boolean") throw new HttpError(400, "invalid", "visible must be true or false");
		return {...fields, visible: body.visible === true};
	};

	const checkTotal = (party, fields, ignoreId = null) => {
		const others = notesOf(party).filter(n => n.id !== ignoreId);
		if (!ignoreId && others.length >= NOTE_LIMITS.count) throw new HttpError(400, "too_many", `A party can have ${NOTE_LIMITS.count} notes at most`);
		if (noteChars([...others, fields]) > NOTE_LIMITS.totalChars) {
			throw new HttpError(400, "too_large", `The notes of a party can have ${NOTE_LIMITS.totalChars} characters at most`);
		}
	};

	const findNote = (party, id) => {
		const note = isId(id) ? notesOf(party).find(n => n.id === id) : null;
		if (!note) throw new HttpError(404, "not_found", "Note not found");
		return note;
	};

	router.add("GET", "/api/parties/:id/notes", async ctx => {
		const {party, role} = getParty(ctx, ctx.params.id);
		sendJson(ctx.res, 200, {notes: visibleNotes(party, role)});
	});

	router.add("POST", "/api/parties/:id/notes", async ctx => {
		getParty(ctx, ctx.params.id, {dm: true}); // reject early
		limit(`partynotes:${ctx.user.id}`, 240, 60e3);
		const fields = readFields(await readJson(ctx.req, NOTE_LIMITS.bodyBytes), "note");
		const {party} = getParty(ctx, ctx.params.id, {dm: true}); // it can be gone while the body arrived
		checkTotal(party, fields);
		const now = new Date().toISOString();
		const note = {id: newId(), ...fields, createdAt: now, updatedAt: now};
		party.notes = [...notesOf(party), note];
		await store.parties.put(party);
		publishChange(party, null, note);
		sendJson(ctx.res, 201, {note});
	});

	router.add("PUT", "/api/parties/:id/notes/:noteId", async ctx => {
		findNote(getParty(ctx, ctx.params.id, {dm: true}).party, ctx.params.noteId); // reject early
		limit(`partynotes:${ctx.user.id}`, 240, 60e3);
		const fields = readFields(await readJson(ctx.req, NOTE_LIMITS.bodyBytes), "note");
		const {party} = getParty(ctx, ctx.params.id, {dm: true}); // it can be gone while the body arrived
		const old = findNote(party, ctx.params.noteId);
		checkTotal(party, fields, old.id);
		const note = {id: old.id, ...fields, createdAt: old.createdAt, updatedAt: new Date().toISOString()};
		party.notes = notesOf(party).map(n => (n.id === old.id ? note : n));
		await store.parties.put(party);
		publishChange(party, old, note);
		sendJson(ctx.res, 200, {note});
	});

	router.add("DELETE", "/api/parties/:id/notes/:noteId", async ctx => {
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		limit(`partynotes:${ctx.user.id}`, 240, 60e3);
		const old = findNote(party, ctx.params.noteId);
		party.notes = notesOf(party).filter(n => n.id !== old.id);
		await store.parties.put(party);
		publishChange(party, old, null);
		sendJson(ctx.res, 200, {ok: true});
	});
}
