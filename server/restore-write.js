// Writes the plan of a restore (restore-plan.js): all changes or none.
//
// 1. Every new file goes next to its final place, so a full disk or a missing folder stops the restore before anything
//    changes. A marker file says that a restore runs.
// 2. The memory changes in one synchronous block.
// 3. The new files get their final names, in the write queue of each document. If this fails, the old documents come back.
// A crash between the first and the last new name leaves the marker file.

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import {HttpError} from "./http.js";
import {atomicWrite} from "./store.js";
import {same, sameBrew, sameCharacter} from "./restore-plan.js";
import {followNpc, sidekicksIn} from "./sidekicks.js";

/** The documents of a list that are not the same on this server: [{coll, id, doc, prev}]. `prev` is the one of here, or null. */
function changesOf (coll, docs, isSame = same) {
	const changes = [];
	for (const [id, doc] of docs) {
		const prev = coll.get(id);
		if (!prev || !isSame(prev, doc)) changes.push({coll, id, doc, prev});
	}
	return changes;
}

/** The error for a plan that does not fit this server any more. */
export const planChanged = () => new HttpError(
	409, "plan_changed", "The preview does not match this file or the server data changed. Run the preview again.",
);

// ---------------------------------------------------------------------------------------
// A "part" is one file that the restore writes, with these functions:
//   text()       what the file gets
//   put()        gives the memory the new state
//   takeBack()   gives the memory the old state
//   rewrite()    writes the old state to the disk
//   enqueue(run) runs a write behind the ones that are already queued for this file
//   late(staged) what the file gets instead of the staged text, if the memory changed since then. Else null.

/** The new end of a queue of writes, and the promise of this one. A failed write does not stop the next one. */
function behind (queue, run) {
	const job = (queue || Promise.resolve()).then(run);
	return {job, end: job.catch(() => {})};
}

function documentPart ({coll, id, doc, prev}) {
	const file = path.join(coll.dir, `${id}.json`);
	return {
		file,
		text: () => JSON.stringify(doc),
		put: () => coll.docs.set(id, doc),
		takeBack: () => (prev ? coll.docs.set(id, prev) : coll.docs.delete(id)),
		rewrite: async () => {
			if (prev) return atomicWrite(file, JSON.stringify(prev));
			// Remove only a file. Something else at this path is not ours.
			if ((await fs.stat(file).catch(() => null))?.isFile()) await fs.rm(file, {force: true});
		},
		late: () => null,
		enqueue: run => {
			const {job, end} = behind(coll.queues.get(id), run);
			coll.queues.set(id, end);
			return job;
		},
	};
}

/** The part of the accounts or of the settings. */
function singlePart (single, {text, put, takeBack}) {
	return {
		file: single.file,
		text,
		put,
		takeBack,
		// The memory, and not a copy from before: an account or a setting can be newer than the start of the restore.
		rewrite: () => atomicWrite(single.file, JSON.stringify(single.data)),
		late: staged => {
			const now = JSON.stringify(single.data);
			return now === staged ? null : now;
		},
		enqueue: run => {
			const {job, end} = behind(single.queue, run);
			single.queue = end;
			return job;
		},
	};
}

function accountsPart (addedUsers, {store, auth}) {
	const newUsers = addedUsers.map(u => ({
		id: u.id,
		username: u.username,
		role: u.role,
		passHash: u.passHash,
		createdAt: u.createdAt,
		mustChangePassword: u.passHash ? u.mustChangePassword : true,
		...(u.disabled ? {disabled: true} : {}),
	}));
	return singlePart(store.users, {
		text: () => JSON.stringify({...store.users.data, users: [...auth.users, ...newUsers]}),
		put: () => auth.users.push(...newUsers),
		takeBack: () => {
			const drop = new Set(newUsers.map(u => u.id));
			for (let i = auth.users.length - 1; i >= 0; i--) if (drop.has(auth.users[i].id)) auth.users.splice(i, 1);
		},
	});
}

function settingsPart (contentPolicy, {store}) {
	const {settings} = store;
	let before;
	return singlePart(settings, {
		text: () => JSON.stringify({...settings.data, contentPolicy}),
		put: () => {
			before = settings.data.contentPolicy;
			settings.data.contentPolicy = contentPolicy;
		},
		takeBack: () => {
			// An admin can have saved other rules in the meantime. They stay.
			if (settings.data.contentPolicy !== contentPolicy) return;
			if (before === undefined) delete settings.data.contentPolicy;
			else settings.data.contentPolicy = before;
		},
	});
}

// ---------------------------------------------------------------------------------------
// The steps

async function writeNew (file, text) {
	const fh = await fs.open(file, "w", 0o600);
	try {
		await fh.writeFile(text);
		await fh.sync();
	} finally {
		await fh.close();
	}
}

/** Whether somebody took the name of an account that the restore adds. */
function hasNameTaken (addedUsers, {users}) {
	const names = new Set(users.map(u => u.username.toLowerCase()));
	return addedUsers.some(u => names.has(u.username.toLowerCase()));
}

/** Changes the memory. Returns the functions that tell the parties about the sidekicks. No await is possible here. */
function changeMemory (changes, singles, {store, live}) {
	const npcs = changes.filter(ch => ch.coll === store.npcs);
	for (const ch of changes) if (ch.coll !== store.npcs) ch.part.put();
	// The NPCs come last, so that the new parties know the values of their sidekicks from before.
	const follow = live && followNpc(store, sidekicksIn({store, live}));
	const tells = follow ? npcs.map(({id, doc}) => follow({ownerId: doc.ownerId, id})) : [];
	for (const {part} of npcs) part.put();
	for (const part of singles) part.put();
	return tells;
}

async function rollBack (parts, marker) {
	let failed = 0;
	for (const part of parts) {
		part.takeBack();
		await part.rewrite().catch(e => {
			failed++;
			console.error(`[backup] rollback step failed: ${e.message}`);
		});
	}
	if (failed) console.error(`[backup] ROLLBACK INCOMPLETE (${failed} steps). Restore the newest file in the pre-restore folder.`);
	else await fs.rm(marker, {force: true});
}

const peopleOf = party => new Set([party.dmId, ...party.members.map(m => m.userId)]);

/** Tells the open pages about the restore. Nothing here can fail the restore. */
async function tellPages (changes, tells, {store, live}) {
	const parties = changes.filter(ch => ch.coll === store.parties);
	if (live) {
		for (const {doc, prev} of parties.filter(ch => ch.prev)) {
			for (const userId of peopleOf(prev).difference(peopleOf(doc))) live.kick(doc.id, userId);
		}
	}
	for (const tell of tells) await tell().catch(e => console.error(`[backup] a party did not take the change of a sidekick: ${e.message}`));
	if (!live) return;
	// A sidekick is a part of the NPCs, and the pages of its parties show it.
	const owners = new Set(changes.filter(ch => ch.coll === store.npcs).map(ch => ch.doc.ownerId));
	const withNpcs = store.parties.all().filter(p => owners.has(p.dmId));
	for (const id of new Set([...parties.map(ch => ch.id), ...withNpcs.map(p => p.id)])) live.publish(id, "party", {reload: true});
}

/**
 * Writes the plan. `marker` is the path of the marker file, and `preRestore` the name of the backup from before, which
 * the marker names. Returns whether the data has to build again.
 */
export async function writeRestore (plan, {store, auth, live, marker, preRestore}) {
	const changes = [
		...changesOf(store.characters, plan.chars, sameCharacter),
		...changesOf(store.parties, plan.parties),
		...changesOf(store.homebrew, plan.brews, sameBrew),
		...plan.dm.flatMap(({kind, docs}) => changesOf(store[kind.key], docs)),
	].map(change => ({...change, part: documentPart(change)}));
	const policyChanged = plan.contentPolicy !== undefined;
	const singles = [];
	if (plan.addedUsers.length) singles.push(accountsPart(plan.addedUsers, {store, auth}));
	if (policyChanged) singles.push(settingsPart(plan.contentPolicy, {store}));
	const parts = [...changes.map(ch => ch.part), ...singles];

	const id = crypto.randomBytes(4).toString("hex");
	const stagedName = part => `${part.file}.restore-${id}.tmp`;
	const unstage = () => Promise.all(parts.map(part => fs.rm(stagedName(part), {force: true}))).catch(() => {});

	const staged = new Map(); // the text of each new file

	// 1. A failure here changes nothing.
	try {
		for (const part of parts) {
			staged.set(part, part.text());
			await writeNew(stagedName(part), staged.get(part));
		}
		await atomicWrite(marker, JSON.stringify({id, startedAt: new Date().toISOString(), preRestore}));
	} catch (e) {
		await unstage();
		await fs.rm(marker, {force: true}).catch(() => {});
		console.error(`[backup] restore could not stage its files: ${e.message}`);
		throw new HttpError(500, "restore_failed", "The restore failed before it changed anything. The data is unchanged.");
	}

	if (hasNameTaken(plan.addedUsers, auth)) {
		await unstage();
		await fs.rm(marker, {force: true}).catch(() => {});
		throw planChanged();
	}

	// 2. and 3. No await until all writes are in their queues.
	const tells = changeMemory(changes, singles, {store, live});
	const renames = parts.map(part => {
		const late = part.late(staged.get(part));
		return part.enqueue(async () => {
			if (late !== null) await writeNew(stagedName(part), late);
			await fs.rename(stagedName(part), part.file);
		});
	});
	try {
		await Promise.all(renames);
	} catch (e) {
		console.error(`[backup] restore failed while it wrote the files, rolling back: ${e.message}`);
		await Promise.allSettled(renames);
		await unstage();
		await rollBack(parts, marker);
		throw new HttpError(500, "restore_failed", "The restore failed while it wrote the files. The server went back to the earlier data.");
	}
	await fs.rm(marker, {force: true});

	await tellPages(changes, tells, {store, live});
	return policyChanged || changes.some(ch => ch.coll === store.homebrew);
}
