// Builds the static edition of an older commit, for the test of an update (test/static/update.spec.js).
//
//   node scripts/build-older.mjs <commit> <folder>
//
// The older version uses the packages of this working copy. It changes nothing in the working copy.
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {checkOut, here, shortLivedDir} from "../test/helpers/old-commit.mjs";

const [commit, target] = process.argv.slice(2);
if (!commit || !target) {
	console.error("Usage: node scripts/build-older.mjs <commit> <folder>");
	process.exit(1);
}
const old = checkOut(commit, ["."], shortLivedDir("ledger-older-"));
fs.symlinkSync(path.join(here, "node_modules"), path.join(old, "node_modules"), "junction");
execFileSync(process.execPath, [path.join(here, "node_modules/vite/bin/vite.js"), "build", "client", "--mode", "static"], {cwd: old, stdio: "inherit"});
fs.cpSync(path.join(old, "client/dist-static"), target, {recursive: true});
console.log(`${commit} is in ${path.resolve(target)}`);
