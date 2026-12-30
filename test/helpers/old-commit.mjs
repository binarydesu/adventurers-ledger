// For the scripts that compare this working copy with an older commit.
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const here = path.resolve(import.meta.dirname, "../..");

/** A new folder that goes away at the end of the process. */
export function shortLivedDir (prefix) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
	process.on("exit", () => fs.rmSync(dir, {recursive: true, force: true}));
	return dir;
}

/** Writes the files of a commit into a new folder below `dir`, and gives its path. `parts` are files and folders. */
export function checkOut (commit, parts, dir) {
	const old = path.join(dir, "old");
	fs.mkdirSync(old);
	execFileSync("tar", ["-x", "-C", old], {input: execFileSync("git", ["archive", commit, ...parts], {cwd: here, maxBuffer: 1 << 28})});
	return old;
}

/** The places where two plain values differ, at most `max`: [path, old, new]. */
export function differences (a, b, {max, at = "", out = []}) {
	if (Object.is(a, b) || out.length >= max) return out;
	const both = [a, b].every(v => v && typeof v === "object") && Array.isArray(a) === Array.isArray(b);
	if (!both) out.push([at, a, b]);
	else for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[k], b[k], {max, at: `${at}/${k}`, out});
	return out;
}
