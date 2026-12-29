// Routes for the homebrew files.
import {strField, textOf} from "./api-fields.js";
import {DataError} from "./data/sanitize.js";
import {HOMEBREW_MAX_FILES} from "./datasvc.js";
import {HttpError, oneLine, quoted, readJson, sendJson} from "./http.js";
import {isId} from "./store.js";

// The actions of the bulk homebrew route, with the words of their audit lines.
const BREW_ACTIONS = new Map([["delete", "removed"], ["disable", "switched off"], ["enable", "switched on"]]);

export function registerHomebrew (router, deps, helpers) {
	const {cfg, store, data} = deps;
	const {requireUser, requireAdmin, limit, settings, usernameOf} = helpers;

	router.add("GET", "/api/homebrew", async ctx => {
		const user = requireUser(ctx);
		const mayRead = b => user.role === "admin" || b.uploadedBy === user.id;
		sendJson(ctx.res, 200, {homebrew: store.homebrew.all().map(b => ({
			id: b.id, name: b.name, uploadedBy: usernameOf(b.uploadedBy), uploadedAt: b.uploadedAt, count: b.count, sources: b.sources,
			findings: data.brewFindings(b).total,
			mine: b.uploadedBy === ctx.user.id,
			verified: Boolean(b.verified),
			disabled: Boolean(b.disabled),
			quarantined: b.quarantined ? {at: b.quarantined.at, reason: mayRead(b) ? b.quarantined.reason : ""} : null,
		}))});
	});

	// What the data check found in one file. The names can come from blocked content, so not everybody gets them.
	router.add("GET", "/api/homebrew/:id/findings", async ctx => {
		const user = requireUser(ctx);
		const brew = store.homebrew.get(ctx.params.id);
		if (!brew) throw new HttpError(404, "not_found", "Homebrew file not found");
		if (brew.uploadedBy !== user.id && user.role !== "admin") throw new HttpError(403, "forbidden", "Only the uploader or an admin can see this");
		sendJson(ctx.res, 200, data.brewFindings(brew));
	});

	router.add("POST", "/api/homebrew", async ctx => {
		const user = requireUser(ctx);
		if (settings().homebrewUploads !== "users" && user.role !== "admin") {
			throw new HttpError(403, "forbidden", "Only admins can upload homebrew on this server");
		}
		// The homebrew browser loads a file together with the files it needs, and an admin can load all partner
		// content at once. Admins get room for as many uploads as the server keeps files.
		limit(`brew:${user.id}`, user.role === "admin" ? 120 : 10, 60 * 60e3);
		const body = await readJson(ctx.req, cfg.maxHomebrewMb * 1024 * 1024 * 1.1 + 4096);
		if (typeof body.json !== "string") throw new HttpError(400, "invalid", "Expected the homebrew file content");
		try {
			const doc = await data.addHomebrew({text: body.json, name: strField(body.name, 120, "name"), userId: user.id});
			console.log(`[audit] homebrew ${quoted(doc.name)} uploaded by "${user.username}"`);
			sendJson(ctx.res, 201, {homebrew: {id: doc.id, name: doc.name, count: doc.count, sources: doc.sources}});
		} catch (e) {
			if (e instanceof DataError) {
				// The reason helps when a file of many is refused. The name comes from the upload, so it goes in quotes.
				console.log(`[homebrew] refused ${quoted(textOf(body.name).slice(0, 120))}: ${quoted(e.message.slice(0, 200))}`);
				throw new HttpError(400, "invalid_homebrew", e.message);
			}
			throw e;
		}
	});

	router.add("POST", "/api/homebrew/:id/release", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`brewchange:${admin.id}`, 120, 60e3);
		const brew = await data.releaseHomebrew(ctx.params.id);
		if (!brew) throw new HttpError(404, "not_found", "Not found");
		console.log(`[audit] homebrew ${quoted(brew.name)} released from quarantine by "${ctx.user.username}"`);
		sendJson(ctx.res, 200, {ok: true});
	});

	/** The uploader and admins may switch and remove a file. The single and the bulk routes share this rule. */
	const mayManageBrew = (user, brew) => brew.uploadedBy === user.id || user.role === "admin";

	// Several files in one step: delete them, switch them off or switch them on. Every file passes the same
	// check as in the single routes. A file that fails does not stop the others. The data builds once.
	router.add("POST", "/api/homebrew/bulk", async ctx => {
		const user = requireUser(ctx);
		limit(`brewbulk:${user.id}`, 30, 60e3);
		const body = await readJson(ctx.req, 16 * 1024);
		if (!BREW_ACTIONS.has(body?.action)) throw new HttpError(400, "invalid", "action must be delete, disable or enable");
		if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > HOMEBREW_MAX_FILES) {
			throw new HttpError(400, "invalid", `ids must be a list of 1 to ${HOMEBREW_MAX_FILES} files`);
		}
		if (!body.ids.every(isId)) throw new HttpError(400, "invalid", "Invalid file id");
		// No `await` between this check and the change: the store changes its memory first.
		const allowed = [];
		const failed = new Map();
		const wanted = [...new Set(body.ids)];
		for (const id of wanted) {
			const brew = store.homebrew.get(id);
			if (!brew) failed.set(id, {id, name: null, reason: "not_found"});
			else if (!mayManageBrew(user, brew)) failed.set(id, {id, name: brew.name, reason: "forbidden"});
			else allowed.push(brew);
		}
		for (const {brew, changed, error} of await data.changeHomebrew(allowed, body.action)) {
			if (error) {
				console.error(`[homebrew] could not change ${quoted(brew.name)}: ${oneLine(error.message)}`);
				failed.set(brew.id, {id: brew.id, name: brew.name, reason: "failed"});
			} else if (changed) console.log(`[audit] homebrew ${quoted(brew.name)} ${BREW_ACTIONS.get(body.action)} by "${user.username}"`);
		}
		// Both lists keep the order of the request.
		sendJson(ctx.res, 200, {done: wanted.filter(id => !failed.has(id)), failed: wanted.filter(id => failed.has(id)).map(id => failed.get(id))});
	});

	// Switch a file off or on. The uploader and admins may do this, like removing it.
	router.add("PUT", "/api/homebrew/:id", async ctx => {
		const user = requireUser(ctx);
		limit(`brewchange:${user.id}`, 120, 60e3);
		const brew = store.homebrew.get(ctx.params.id);
		if (!brew) throw new HttpError(404, "not_found", "Not found");
		if (!mayManageBrew(user, brew)) throw new HttpError(403, "forbidden", "Only the uploader or an admin can switch this");
		const body = await readJson(ctx.req, 1024);
		if (typeof body.enabled !== "boolean") throw new HttpError(400, "invalid", "enabled must be true or false");
		await data.setHomebrewEnabled(brew.id, body.enabled);
		console.log(`[audit] homebrew ${quoted(brew.name)} switched ${body.enabled ? "on" : "off"} by "${user.username}"`);
		sendJson(ctx.res, 200, {ok: true, enabled: body.enabled});
	});

	router.add("DELETE", "/api/homebrew/:id", async ctx => {
		const user = requireUser(ctx);
		limit(`brewchange:${user.id}`, 120, 60e3);
		const brew = store.homebrew.get(ctx.params.id);
		if (!brew) throw new HttpError(404, "not_found", "Not found");
		if (!mayManageBrew(user, brew)) throw new HttpError(403, "forbidden", "Only the uploader or an admin can remove this");
		await data.removeHomebrew(brew.id);
		console.log(`[audit] homebrew ${quoted(brew.name)} removed by "${user.username}"`);
		sendJson(ctx.res, 200, {ok: true});
	});
}
