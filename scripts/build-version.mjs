// The version of a build. The public hosted page gets each state of the branch main, so the number alone does not say
// which state a problem comes from. A state that is no release also names its commit.
import {execFileSync} from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const runGit = args => execFileSync("git", args, {cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]});

/** `LEDGER_RELEASE` is for release.yml: it can build before the tag of the release exists. */
export function buildVersion (version, {git = runGit, env = process.env} = {}) {
	if (env.LEDGER_RELEASE) return version;
	try {
		if (git(["tag", "--points-at", "HEAD"]).split("\n").includes(`v${version}`)) return version;
		return `${version} (${git(["rev-parse", "--short=7", "HEAD"]).trim()})`;
	} catch {
		return version; // no git, or no repository
	}
}
