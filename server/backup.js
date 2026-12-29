// Backup and restore of the server data (admin only). Pure logic: the routes are in backup-api.js.
//
// A backup is one gzip-compressed JSON bundle (backup-file.js). The bundle holds accounts, characters, parties, homebrew,
// the NPCs and the roll tables of the DMs and the content policy. It never holds sessions, caches, the data source
// settings, the registration code, invite codes or the setup token. Password hashes are optional.
// See docs/server/SECURITY.md ("Backup and restore") for the reasons.
//
// A restore has two steps. `plan` validates the bundle and describes what would change (restore-plan.js). It writes
// nothing. `apply` runs the same plan again, checks that the admin confirmed exactly this plan,
// saves a pre-restore backup, and then writes all changes or none (restore-write.js).

import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import {HttpError} from "./http.js";
import {atomicWrite} from "./store.js";
import {openBackup, packBackup} from "./backup-file.js";
import {planRestore, withoutTimes} from "./restore-plan.js";
import {writeRestore} from "./restore-write.js";
import {DM_DOCS} from "../shared/dm-docs.js";

export const BACKUP_LIMITS = Object.freeze({
	uploadBytes: 64 * 1024 * 1024,
	unpackedBytes: 256 * 1024 * 1024,
	nesting: 100,
	users: 1000,
	characters: 10000,
	parties: 1000,
	homebrew: 100,
	dmDocs: 20000, // of each kind
	characterBytes: 1.5 * 1024 * 1024,
	partyMembers: 12,
	partyLog: 200,
	partyLogEntryBytes: 24 * 1024, // the longest roll of the API has about 9 KB
	policySources: 2000,
	policyEntities: 5000,
	keepPreRestore: 10,
});

function appVersion () {
	try {
		const {version} = JSON.parse(fsSync.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
		return String(version || "unknown").slice(0, 40);
	} catch {
		return "unknown";
	}
}

const byId = (a, b) => Number(a.id > b.id) - Number(a.id < b.id);

/** An account as the file has it. */
function userOf (u, includePasswords) {
	const user = {
		id: u.id,
		username: u.username,
		role: u.role === "admin" ? "admin" : "user",
		createdAt: u.createdAt,
		disabled: Boolean(u.disabled),
		mustChangePassword: Boolean(u.mustChangePassword),
	};
	return includePasswords && u.passHash ? {...user, passHash: u.passHash} : user;
}

export class BackupService {
	constructor ({cfg, store, auth, data, live = null, log = console.log}) {
		this.cfg = cfg;
		this.store = store;
		this.auth = auth;
		this.data = data;
		this.live = live;
		this.log = log;
		this.limits = {
			...BACKUP_LIMITS,
			uploadBytes: cfg.backupMaxUploadMb ? cfg.backupMaxUploadMb * 1024 * 1024 : BACKUP_LIMITS.uploadBytes,
			unpackedBytes: cfg.backupMaxUnpackedMb ? cfg.backupMaxUnpackedMb * 1024 * 1024 : BACKUP_LIMITS.unpackedBytes,
		};
		this.dir = path.join(cfg.storageDir, "pre-restore");
		this.marker = path.join(cfg.storageDir, "restore-pending.json");
		this.busy = false;
		this.version = appVersion();
	}

	/** Log a warning at start-up when an earlier restore did not finish. */
	async checkInterrupted () {
		try {
			const {startedAt, preRestore} = JSON.parse(await fs.readFile(this.marker, "utf8"));
			this.log(`[backup] WARNING: a restore from ${startedAt} did not finish. The server data can be incomplete. `
				+ `The pre-restore backup is pre-restore/${preRestore}. Restore it in the admin page, then delete ${path.basename(this.marker)}.`);
		} catch { /* no marker: nothing to report */ }
	}

	/** Build the bundle. Returns {buffer, counts}. */
	async create ({includePasswords = false} = {}) {
		const {store} = this;
		const data = {
			users: this.auth.users.map(u => userOf(u, includePasswords)).sort(byId),
			characters: store.characters.all().map(withoutTimes).sort(byId),
			// Invite codes stay out: whoever holds the file could join the parties.
			parties: store.parties.all().map(({inviteCode: _omit, ...party}) => party).sort(byId),
			homebrew: store.homebrew.all().sort(byId),
			settings: {contentPolicy: store.settings.data.contentPolicy || null},
		};
		// Without such documents, the bundle has the form that an older server can read.
		for (const {key} of DM_DOCS) if (store[key].docs.size) data[key] = store[key].all().sort(byId);
		return packBackup(data, {appVersion: this.version, passwordHashes: Boolean(includePasswords)});
	}

	/**
	 * Validate the bundle against this server. Returns {summary, planDigest, plan}. Writes nothing.
	 * `plan` holds the final documents. The summary holds only counts, names and conflicts.
	 */
	async plan (buffer) {
		return planRestore(await openBackup(buffer, this.limits), {
			store: this.store,
			users: this.auth.users,
			validateHomebrew: text => this.data.validateHomebrew(text),
			limits: this.limits,
		});
	}

	/**
	 * Apply the restore. `confirm` is the planDigest that the admin saw. Everything is written or nothing is.
	 * Returns {summary, preRestore}.
	 */
	async apply (buffer, confirm) {
		if (this.busy) throw new HttpError(409, "busy", "A restore is already running");
		this.busy = true;
		try {
			const {summary, planDigest, plan} = await this.plan(buffer);
			if (typeof confirm !== "string" || confirm !== planDigest) {
				throw new HttpError(409, "plan_changed", "The preview does not match this file or the server data changed. Run the preview again.");
			}
			if (summary.conflicts.length) throw new HttpError(409, "conflicts", "The backup has conflicts. See the preview.");
			const preRestore = await this.#savePreRestore();
			const {store, auth, live, marker} = this;
			if (await writeRestore(plan, {store, auth, live, marker, preRestore})) this.data.rebuild();
			return {summary, preRestore};
		} finally {
			this.busy = false;
		}
	}

	async #savePreRestore () {
		await fs.mkdir(this.dir, {recursive: true, mode: 0o700});
		const {buffer} = await this.create({includePasswords: true});
		const name = `pre-restore-${new Date().toISOString().replace(/[:.]/g, "-")}.json.gz`;
		await atomicWrite(path.join(this.dir, name), buffer);
		const files = (await fs.readdir(this.dir)).filter(f => /^pre-restore-.*\.json\.gz$/.test(f)).sort();
		const tooMany = files.slice(0, Math.max(0, files.length - this.limits.keepPreRestore));
		for (const f of tooMany) await fs.rm(path.join(this.dir, f), {force: true});
		return name;
	}
}
