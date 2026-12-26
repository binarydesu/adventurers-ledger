// Copies the storage folder (accounts, characters, parties, settings, homebrew) into a dated backup folder.
// Caches are skipped: they are rebuilt from the data source. The trash is skipped too: no backup has it.
//
//   node scripts/backup.mjs [--storage ./storage] [--out ./backups] [--keep 10]
//
// The copy is safe while the server runs: every document is written atomically.
// The backup contains password hashes and, if set in the admin page, the data source password:
// keep it as private as the storage folder itself.
//
// Restore: stop the server, replace the contents of the storage folder with a backup folder, start again.

import fs from "node:fs/promises";
import path from "node:path";

function arg (name, dflt) {
	const i = process.argv.indexOf(`--${name}`);
	return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}

const storage = path.resolve(arg("storage", process.env.STORAGE_DIR || "./storage"));
const outRoot = path.resolve(arg("out", "./backups"));
const keep = Math.max(0, Number(arg("keep", 0)) || 0);
const SKIP = new Set(["cache", "trash"]);

async function copyTree (src, dst) {
	await fs.mkdir(dst, {recursive: true, mode: 0o700});
	let files = 0;
	for (const ent of await fs.readdir(src, {withFileTypes: true})) {
		if (SKIP.has(ent.name) || ent.name.endsWith(".tmp")) continue;
		const from = path.join(src, ent.name);
		const to = path.join(dst, ent.name);
		if (ent.isDirectory()) files += await copyTree(from, to);
		else if (ent.isFile()) {
			await fs.copyFile(from, to);
			await fs.chmod(to, 0o600).catch(() => {});
			files++;
		}
	}
	return files;
}

const stat = await fs.stat(storage).catch(() => null);
if (!stat?.isDirectory()) {
	console.error(`Storage folder not found: ${storage}`);
	process.exit(1);
}
if (outRoot === storage || outRoot.startsWith(storage + path.sep)) {
	console.error("The backup folder must be outside the storage folder.");
	process.exit(1);
}
const stamp = new Date().toISOString().replace(/[:T]/g, "-").replace(/\..+$/, "");
const target = path.join(outRoot, `ledger-${stamp}`);
const n = await copyTree(storage, target);
console.log(`Backup written: ${target} (${n} files)`);

if (keep) {
	const all = (await fs.readdir(outRoot)).filter(f => /^ledger-\d{4}-\d\d-\d\d-\d\d-\d\d-\d\d$/.test(f)).sort();
	for (const old of all.slice(0, Math.max(0, all.length - keep))) {
		await fs.rm(path.join(outRoot, old), {recursive: true, force: true});
		console.log(`Removed old backup ${old}`);
	}
}
