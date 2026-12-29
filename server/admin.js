// Routes for the administration: users, settings, the data source, and the content for the whole server.
import {strField} from "./api-fields.js";
import {DataError} from "./data/sanitize.js";
import {HttpError, randomToken, readJson, sendJson} from "./http.js";
import {cleanWebsiteUrl} from "./website.js";
import {POLICY_KINDS, SOURCE_ID_RE} from "../shared/engine/sources.js";
import {isLine, MIN_REGISTRATION_CODE} from "../shared/text-rules.js";

/** Users, settings and the data source. */
export function registerAdmin (router, deps, helpers) {
	const {store, auth, data, live, images} = deps;
	const {requireAdmin, limit, settings, website} = helpers;

	router.add("GET", "/api/admin/users", async ctx => {
		requireAdmin(ctx);
		sendJson(ctx.res, 200, {users: auth.users.map(u => auth.publicUser(u))});
	});

	router.add("POST", "/api/admin/users", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`adminwrite:${admin.id}`, 60, 60e3);
		const body = await readJson(ctx.req);
		const tempPassword = randomToken(12);
		const role = body.role === "admin" ? "admin" : "user";
		const user = await auth.createUser({username: body.username, password: tempPassword, role, mustChangePassword: true});
		console.log(`[security] admin "${admin.username}" created user "${user.username}"`);
		sendJson(ctx.res, 201, {user: auth.publicUser(user), tempPassword});
	});

	router.add("PATCH", "/api/admin/users/:id", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`adminwrite:${admin.id}`, 60, 60e3);
		const user = auth.findUser(ctx.params.id);
		if (!user) throw new HttpError(404, "not_found", "User not found");
		const body = await readJson(ctx.req);
		let tempPassword = null;
		if (body.role && ["admin", "user"].includes(body.role)) {
			if (user.id === admin.id && body.role !== "admin") throw new HttpError(400, "invalid", "You cannot demote yourself");
			user.role = body.role;
		}
		if (typeof body.disabled === "boolean") {
			if (user.id === admin.id) throw new HttpError(400, "invalid", "You cannot disable yourself");
			user.disabled = body.disabled;
			if (body.disabled) {
				await auth.destroyUserSessions(user.id);
				live.sweep();
			}
		}
		if (body.resetPassword === true) {
			tempPassword = randomToken(12);
			await auth.setPassword(user, tempPassword, {mustChange: true});
			await auth.destroyUserSessions(user.id);
			live.sweep();
		}
		await store.users.save();
		console.log(`[security] admin "${admin.username}" updated user "${user.username}"`);
		sendJson(ctx.res, 200, {user: auth.publicUser(user), tempPassword});
	});

	router.add("GET", "/api/admin/status", async ctx => {
		requireAdmin(ctx);
		const s = settings();
		sendJson(ctx.res, 200, {
			data: data.statusInfo(),
			images: await images.usage(),
			registration: s.registration,
			registrationCodeSet: Boolean(s.registrationCode),
			homebrewUploads: s.homebrewUploads,
			users: auth.users.length,
			characters: store.characters.all().length,
			parties: store.parties.all().length,
		});
	});

	router.add("PUT", "/api/admin/settings", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`adminwrite:${admin.id}`, 60, 60e3);
		const body = await readJson(ctx.req);
		if (body.registration && ["open", "code", "closed"].includes(body.registration)) store.settings.data.registration = body.registration;
		if (body.registrationCode !== undefined) {
			const code = body.registrationCode == null ? null : strField(body.registrationCode, 100, "registrationCode");
			if (code && code.length < MIN_REGISTRATION_CODE) {
				throw new HttpError(400, "invalid", `Registration code must have at least ${MIN_REGISTRATION_CODE} characters`);
			}
			store.settings.data.registrationCode = code;
		}
		if (body.homebrewUploads !== undefined) {
			if (!["admins", "users"].includes(body.homebrewUploads)) throw new HttpError(400, "invalid", "homebrewUploads must be admins or users");
			store.settings.data.homebrewUploads = body.homebrewUploads;
		}
		await store.settings.save();
		console.log(`[audit] settings changed by "${ctx.user.username}"`);
		sendJson(ctx.res, 200, {ok: true, registration: settings().registration, homebrewUploads: settings().homebrewUploads});
	});

	router.add("POST", "/api/admin/data/refresh", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`refresh:${admin.id}`, 3, 10 * 60e3);
		data.rebuild({revalidate: true});
		sendJson(ctx.res, 202, {ok: true});
	});

	router.add("GET", "/api/admin/data/findings", async ctx => {
		requireAdmin(ctx);
		sendJson(ctx.res, 200, data.report?.official || {total: 0, rows: []});
	});

	router.add("GET", "/api/admin/datasource", async ctx => {
		requireAdmin(ctx);
		sendJson(ctx.res, 200, {dataSource: data.publicDataSource(), status: data.statusInfo(), website: website()});
	});

	router.add("PUT", "/api/admin/website", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`website:${admin.id}`, 30, 10 * 60e3);
		const body = await readJson(ctx.req);
		const url = cleanWebsiteUrl(body?.url);
		if (url === null || typeof body.links !== "boolean") {
			throw new HttpError(400, "invalid", "The website needs an address that starts with http:// or https://, or an empty one");
		}
		store.settings.data.websiteUrl = url;
		store.settings.data.websiteLinks = body.links;
		await store.settings.save();
		console.log(`[audit] website links changed by "${admin.username}"`);
		sendJson(ctx.res, 200, {website: website()});
	});

	router.add("PUT", "/api/admin/datasource", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`datasource:${admin.id}`, 10, 10 * 60e3);
		const body = await readJson(ctx.req);
		try {
			await data.configure({mode: body.mode, url: body.url, user: body.user, pass: body.pass, dir: body.dir, imgUrl: body.imgUrl});
		} catch (e) {
			if (e instanceof DataError) throw new HttpError(400, "invalid_datasource", e.message);
			throw e;
		}
		console.log(`[audit] data source changed by "${admin.username}" (${body.mode})`);
		sendJson(ctx.res, 200, {dataSource: data.publicDataSource(), status: data.statusInfo()});
	});

	router.add("POST", "/api/admin/images/clear", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`adminwrite:${admin.id}`, 60, 60e3);
		await images.clear();
		sendJson(ctx.res, 200, {ok: true});
	});
}

/** Blocked or allowed sources and single blocked entries, for the whole server. */
export function registerContentPolicy (router, deps, helpers) {
	const {store, data} = deps;
	const {requireAdmin, limit} = helpers;

	router.add("GET", "/api/admin/content", async ctx => {
		requireAdmin(ctx);
		const p = store.settings.data.contentPolicy || {};
		sendJson(ctx.res, 200, {
			policy: {mode: p.mode === "whitelist" ? "whitelist" : "blacklist", sources: p.sources || [], entities: p.entities || []},
			sources: (data.compendium?.sources || []).map(({id, name, group, edition, published, blocked, counts}) => ({
				id, name, group, edition, published,
				blocked: Boolean(blocked),
				count: Object.values(counts || {}).reduce((a, b) => a + b, 0),
			})),
		});
	});

	router.add("PUT", "/api/admin/content", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`adminwrite:${admin.id}`, 60, 60e3);
		const body = await readJson(ctx.req, 512 * 1024);
		const mode = body.mode === "whitelist" ? "whitelist" : body.mode === "blacklist" ? "blacklist" : null;
		if (!mode) throw new HttpError(400, "invalid", "mode must be blacklist or whitelist");
		if (!Array.isArray(body.sources) || body.sources.length > 2000) throw new HttpError(400, "invalid", "sources must be a list");
		if (!Array.isArray(body.entities) || body.entities.length > 5000) throw new HttpError(400, "invalid", "entities must be a list");
		const kinds = new Set(POLICY_KINDS);
		const sourceId = x => {
			const v = strField(x, 80, "source", {required: true});
			if (!SOURCE_ID_RE.test(v)) throw new HttpError(400, "invalid", "Invalid source id");
			return v;
		};
		const sources = [...new Set(body.sources.map(sourceId))];
		const entities = body.entities.map(e => {
			if (!e || !kinds.has(e.kind)) throw new HttpError(400, "invalid", "unknown entity kind");
			const name = strField(e.name, 200, "name", {required: true});
			if (!isLine(name)) throw new HttpError(400, "invalid", "Invalid entry name");
			return {kind: e.kind, name, source: sourceId(e.source)};
		});
		store.settings.data.contentPolicy = {mode, sources, entities};
		await store.settings.save();
		console.log(`[audit] content policy changed by "${ctx.user.username}" (${mode}, ${sources.length} sources, ${entities.length} entries)`);
		data.rebuild();
		sendJson(ctx.res, 202, {ok: true});
	});
}
