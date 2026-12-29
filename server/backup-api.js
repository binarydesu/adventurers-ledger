// Routes for backup and restore (admin only). The logic is in backup.js.

import {HttpError, sendJson} from "./http.js";
import {BackupService} from "./backup.js";

const CONFIRM_RE = /^[0-9a-f]{64}$/;

/** Read a binary body with a hard size limit. */
async function readBinary (req, maxBytes) {
	const type = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
	if (type !== "application/gzip" && type !== "application/octet-stream") throw new HttpError(415, "content_type", "Expected application/gzip");
	if (Number(req.headers["content-length"] || 0) > maxBytes) throw new HttpError(413, "too_large", "The backup file is too large");
	const chunks = [];
	let size = 0;
	for await (const chunk of req) {
		size += chunk.length;
		if (size > maxBytes) throw new HttpError(413, "too_large", "The backup file is too large");
		chunks.push(chunk);
	}
	return Buffer.concat(chunks);
}

export function registerBackupApi (router, deps) {
	const {cfg, store, auth, data, live, limiter} = deps;
	const backup = new BackupService({cfg, store, auth, data, live});
	backup.checkInterrupted();

	const requireAdmin = ctx => {
		if (!ctx.user) throw new HttpError(401, "unauthenticated", "Please sign in");
		if (ctx.user.role !== "admin") throw new HttpError(403, "forbidden", "Admin only");
		return ctx.user;
	};
	const rate = cfg.backupRateFactor || 1; // tests raise it
	const limit = (key, capacity, windowMs) => {
		if (!limiter.take(key, capacity * rate, windowMs)) throw new HttpError(429, "rate_limited", "Too many requests, please slow down");
	};

	router.add("GET", "/api/admin/backup", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`backup:${admin.id}`, 6, 10 * 60e3);
		const includePasswords = ctx.url.searchParams.get("passwords") === "1";
		const {buffer, counts} = await backup.create({includePasswords});
		const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
		const content = [
			`${counts.users} users`, `${counts.characters} characters`, `${counts.parties} parties`, `${counts.homebrew} homebrew`,
			`${counts.npcs} NPCs`, `${counts.rollTables} roll tables`, `password hashes ${includePasswords ? "included" : "excluded"}`,
		];
		console.log(`[audit] backup downloaded by "${admin.username}" (${content.join(", ")})`);
		ctx.res.writeHead(200, {
			"Content-Type": "application/gzip",
			"Content-Disposition": `attachment; filename="ledger-backup-${stamp}.json.gz"`,
			"Content-Length": buffer.length,
			"Cache-Control": "no-store",
		});
		ctx.res.end(buffer);
	});

	router.add("POST", "/api/admin/restore/preview", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`restore-preview:${admin.id}`, 10, 10 * 60e3);
		const buffer = await readBinary(ctx.req, backup.limits.uploadBytes);
		try {
			const {summary, planDigest} = await backup.plan(buffer);
			const {characters, users, conflicts} = summary;
			console.log(`[audit] restore previewed by "${admin.username}" (${characters.inBundle} characters, `
				+ `${users.added.length} new accounts, ${conflicts.length} conflicts)`);
			sendJson(ctx.res, 200, {summary, confirm: planDigest});
		} catch (e) {
			if (e instanceof HttpError) console.log(`[audit] restore preview refused for "${admin.username}": ${e.code}`);
			throw e;
		}
	});

	router.add("POST", "/api/admin/restore/apply", async ctx => {
		const admin = requireAdmin(ctx);
		limit(`restore-apply:${admin.id}`, 3, 10 * 60e3);
		const confirm = String(ctx.url.searchParams.get("confirm") || "");
		if (!CONFIRM_RE.test(confirm)) throw new HttpError(400, "invalid", "The confirmation code is missing");
		const buffer = await readBinary(ctx.req, backup.limits.uploadBytes);
		try {
			const {summary, preRestore} = await backup.apply(buffer, confirm);
			const {characters, users, newAdmins} = summary;
			console.log(`[audit] restore applied by "${admin.username}" (${characters.added} characters added, `
				+ `${characters.overwritten.length} replaced, ${users.added.length} accounts added, ${newAdmins.length} of them admins, `
				+ `pre-restore backup ${preRestore})`);
			sendJson(ctx.res, 200, {ok: true, summary, preRestore});
		} catch (e) {
			if (e instanceof HttpError) console.log(`[audit] restore refused for "${admin.username}": ${e.code}`);
			throw e;
		}
	});

	return backup;
}
