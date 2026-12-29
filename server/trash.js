// The trash: a deleted character or party stays there for some days, and its owner can bring it back. It is a collection
// of its own, so no list, limit, party or backup sees what is in it. A document of the trash:
//   {id, kind: "character" | "party", ownerId, deletedAt, doc}
// `doc` is what comes back: a character without its party, or a party without its members, its invite and its game.

import {HttpError, sendJson} from "./http.js";
import {newId} from "./store.js";

export const TRASH_DAYS = 30;
/** For each owner and each kind. The oldest one goes first. */
export const TRASH_MAX = 50;

const until = item => new Date(Date.parse(item.deletedAt) + TRASH_DAYS * 86400e3).toISOString();

/** Delete for good what is too old. The caller does this at the start of the app and from time to time. */
export async function sweepTrash (store) {
	const now = new Date().toISOString();
	await Promise.all(store.trash.all().filter(item => until(item) <= now).map(item => store.trash.delete(item.id)));
}

/** Put a document into the trash. The memory has it at once, and the promise waits for the disk. */
export function moveToTrash (store, kind, ownerId, doc) {
	const same = store.trash.all().filter(item => item.kind === kind && item.ownerId === ownerId).sort((a, b) => a.deletedAt.localeCompare(b.deletedAt));
	return Promise.all([
		store.trash.put({id: newId(), kind, ownerId, deletedAt: new Date().toISOString(), doc}),
		...same.slice(0, Math.max(0, same.length + 1 - TRASH_MAX)).map(item => store.trash.delete(item.id)),
	]);
}

/**
 * Register the routes. `kinds` maps the kind of a document to {list, row, restore}: the name of its list in the answer,
 * what the list shows of it, and a function that brings it back: `restore(ctx, item, done)` calls `done(saved)` in the
 * same step as it puts the document back, with the promise of that save.
 */
export function registerTrash (router, {store}, {requireUser, limit, kinds}) {
	const own = (user, id) => {
		const item = store.trash.get(id);
		if (!item || item.ownerId !== user.id || !kinds.has(item.kind)) throw new HttpError(404, "not_found", "This is no longer in the trash");
		return item;
	};
	const change = async ctx => {
		const user = requireUser(ctx);
		limit(`trash:${user.id}`, 120, 60e3);
		await sweepTrash(store);
		return own(user, ctx.params.id);
	};

	router.add("GET", "/api/trash", async ctx => {
		const user = requireUser(ctx);
		await sweepTrash(store);
		const mine = store.trash.all().filter(item => item.ownerId === user.id).sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
		const rowsOf = (kind, row) => mine.filter(item => item.kind === kind).map(item => ({id: item.id, until: until(item), ...row(item.doc)}));
		sendJson(ctx.res, 200, Object.fromEntries([...kinds].map(([kind, {list, row}]) => [list, rowsOf(kind, row)])));
	});

	router.add("POST", "/api/trash/:id/restore", async ctx => {
		const item = await change(ctx);
		await kinds.get(item.kind).restore(ctx, item.doc, saved => store.trash.delete(item.id, {after: saved}));
	});

	router.add("DELETE", "/api/trash/:id", async ctx => {
		const item = await change(ctx);
		await store.trash.delete(item.id);
		sendJson(ctx.res, 200, {ok: true});
	});
}
