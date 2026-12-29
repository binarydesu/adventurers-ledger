// Builds the portable release: one zip for Windows, macOS and Linux that runs without installing anything.
//
//   npm run build && node scripts/package-portable.mjs [--node-version v26.15.1]
//
// With --node-version (used by the release workflow) the zip contains the expected Node.js version and its
// official SHA-256 checksums (runtime-pins/), so the start scripts verify the download against values that
// were fixed when the release was built. Without it they look up the current LTS on nodejs.org at first start.

import fs from "node:fs/promises";
import path from "node:path";
import {writeZip} from "./zip.mjs";

const root = path.resolve(import.meta.dirname, "..");
const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
const argIx = process.argv.indexOf("--node-version");
const nodeVersion = argIx > 0 ? process.argv[argIx + 1] : null;
if (nodeVersion && !/^v\d+\.\d+\.\d+$/.test(nodeVersion)) throw new Error("--node-version must look like v26.15.1");

const name = `adventurers-ledger-${pkg.version}`;
const outDir = path.join(root, "release");
const outFile = path.join(outDir, `${name}-portable.zip`);

// [path inside the zip, source path, unix mode]
const entries = [];
async function addTree (srcRel, destRel = srcRel, filter = () => true) {
	const src = path.join(root, srcRel);
	for (const ent of await fs.readdir(src, {withFileTypes: true})) {
		const s = path.posix.join(srcRel, ent.name);
		const d = path.posix.join(destRel, ent.name);
		if (!filter(s)) continue;
		if (ent.isDirectory()) await addTree(s, d, filter);
		else if (ent.isFile()) entries.push([d, path.join(root, s), 0o644]);
	}
}

await fs.access(path.join(root, "client/dist/index.html")).catch(() => {
	throw new Error("client/dist is missing. Run: npm run build");
});
await addTree("client/dist");
await addTree("server");
await addTree("shared");
entries.push(["scripts/backup.mjs", path.join(root, "scripts/backup.mjs"), 0o644]);
for (const f of ["package.json", "CHANGELOG.md", "LICENSE", "NOTICE.md"]) entries.push([f, path.join(root, f), 0o644]);
for (const f of ["README.md", "SECURITY.md"]) entries.push([f, path.join(root, "docs/server", f), 0o644]);
entries.push(["start.cmd", path.join(root, "portable/start.cmd"), 0o644]);
entries.push(["start-lan.cmd", path.join(root, "portable/start-lan.cmd"), 0o644]);
entries.push(["start.ps1", path.join(root, "portable/start.ps1"), 0o644]);
entries.push(["start.sh", path.join(root, "portable/start.sh"), 0o755]);
entries.push(["ledger.env.example", path.join(root, "portable/ledger.env.example"), 0o644]);

const generated = [];
if (nodeVersion) {
	const res = await fetch(`https://nodejs.org/dist/${nodeVersion}/SHASUMS256.txt`);
	if (!res.ok) throw new Error(`Could not fetch checksums for ${nodeVersion}: HTTP ${res.status}`);
	const wanted = /^[0-9a-f]{64} {2}node-v[\d.]+-(win-(x64|arm64)\.zip|(linux|darwin)-(x64|arm64)\.tar\.gz)$/;
	const sums = (await res.text()).split("\n").filter(line => wanted.test(line));
	if (sums.length < 4) throw new Error("Unexpected SHASUMS256.txt content");
	generated.push(["runtime-pins/node-version.txt", `${nodeVersion}\n`], ["runtime-pins/SHASUMS256.txt", `${sums.join("\n")}\n`]);
}

const files = await writeZip(outFile, name, entries, generated);
console.log(`Portable package: ${path.relative(root, outFile)} (${files} files${nodeVersion ? `, Node.js ${nodeVersion} pinned` : ""})`);
