// Routes for the session and the accounts: the first setup, registration, sign in, sign out and the password.
import {textOf} from "./api-fields.js";
import {HttpError, oneLine, quoted, readJson, sendJson, timingSafeEqualStr} from "./http.js";

/** Compares a text with a secret of the server. Without a secret, no text is right. */
const isSecret = (text, secret) => Boolean(secret) && timingSafeEqualStr(text, secret);

export function registerAccounts (router, deps, helpers) {
	const {cfg, auth, data, live, limiter} = deps;
	const {requireUser, limit, settings, websiteLink} = helpers;

	router.add("GET", "/api/health", async ctx => sendJson(ctx.res, 200, {ok: true, data: data.status.state}));

	router.add("GET", "/api/session", async ctx => {
		const s = settings();
		const loopback = !cfg.trustProxy && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ctx.req.socket.remoteAddress);
		sendJson(ctx.res, 200, {
			setupNeedsToken: auth.users.length === 0 ? !loopback : undefined,
			user: auth.publicUser(ctx.user),
			needsSetup: auth.users.length === 0,
			registration: s.registration,
			homebrewUploads: s.homebrewUploads,
			data: data.status.state,
			// The address of a private website is nothing for a visitor who is not signed in.
			fivetoolsUrl: ctx.user ? websiteLink() : cfg.fivetoolsPublicUrl,
		});
	});

	router.add("POST", "/api/setup", async ctx => {
		limit(`setup:${ctx.ip}`, 5, 15 * 60e3);
		if (auth.users.length) throw new HttpError(409, "already_setup", "Setup already completed");
		const body = await readJson(ctx.req);
		// From the machine itself (no proxy in front) the setup token is not needed.
		const loopback = !cfg.trustProxy && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ctx.req.socket.remoteAddress);
		if (!loopback && !isSecret(textOf(body.token).trim(), deps.setupToken)) {
			throw new HttpError(403, "bad_setup_token", "Invalid setup token (see server log)");
		}
		const user = await auth.createUser({username: body.username, password: body.password, role: "admin"});
		deps.consumeSetupToken();
		await auth.createSession(ctx.res, ctx.req, user);
		console.log(`[security] admin account "${user.username}" created`);
		sendJson(ctx.res, 201, {user: auth.publicUser(user)});
	});

	router.add("POST", "/api/register", async ctx => {
		limit(`register:${ctx.ip}`, 5, 60 * 60e3);
		const s = settings();
		if (s.registration === "closed") throw new HttpError(403, "registration_closed", "Registration is closed - ask your admin for an account");
		const body = await readJson(ctx.req);
		if (s.registration === "code" && !isSecret(textOf(body.code), s.registrationCode)) {
			throw new HttpError(403, "bad_code", "Invalid registration code");
		}
		const user = await auth.createUser({username: body.username, password: body.password});
		await auth.createSession(ctx.res, ctx.req, user);
		console.log(`[security] user "${user.username}" registered from ${oneLine(ctx.ip)}`);
		sendJson(ctx.res, 201, {user: auth.publicUser(user)});
	});

	router.add("POST", "/api/login", async ctx => {
		const body = await readJson(ctx.req);
		const uname = textOf(body.username).toLowerCase().slice(0, 64);
		limit(`login-ip:${ctx.ip}`, 20, 15 * 60e3);
		// Failed attempts count per (account, address), plus a looser per-account budget against
		// guessing from many addresses. A browser that signed in to this account before (device
		// cookie) has its own budget instead, so strangers cannot lock the owner out of it.
		const windowMs = 15 * 60e3;
		const nonce = auth.deviceNonce(ctx.req, uname);
		const budgets = nonce
			? [[`login-fail-dev:${uname}|${nonce}`, 8]]
			: [[`login-fail:${uname}|${ctx.ip}`, 8], [`login-fail-user:${uname}`, 40]];
		if (budgets.some(([key, cap]) => !limiter.available(key, cap, windowMs))) {
			throw new HttpError(429, "rate_limited", "Too many failed sign-ins, please wait a few minutes");
		}
		const user = await auth.checkCredentials(body.username, body.password);
		if (!user) {
			for (const [key, cap] of budgets) limiter.take(key, cap, windowMs);
			console.log(`[security] failed login for ${quoted(uname)} from ${oneLine(ctx.ip)}${nonce ? " (known browser)" : ""}`);
			throw new HttpError(401, "bad_credentials", "Wrong username or password");
		}
		await auth.createSession(ctx.res, ctx.req, user);
		sendJson(ctx.res, 200, {user: auth.publicUser(user)});
	});

	router.add("POST", "/api/logout", async ctx => {
		await auth.destroySession(ctx.res, ctx.req, ctx.sessionKey);
		live.sweep();
		sendJson(ctx.res, 200, {ok: true});
	});

	router.add("POST", "/api/account/password", async ctx => {
		const user = requireUser(ctx);
		limit(`pw:${user.id}`, 5, 15 * 60e3);
		const body = await readJson(ctx.req);
		const ok = await auth.checkCredentials(user.username, textOf(body.current));
		if (!ok) throw new HttpError(401, "bad_credentials", "Current password is wrong");
		await auth.setPassword(user, body.next);
		await auth.destroyUserSessions(user.id, ctx.sessionKey);
		live.sweep();
		console.log(`[security] password changed for "${user.username}"`);
		sendJson(ctx.res, 200, {ok: true});
	});
}
