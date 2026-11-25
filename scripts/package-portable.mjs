// Builds the portable release: one zip for Windows, macOS and Linux that runs without installing anything.
//
//   npm run build && node scripts/package-portable.mjs [--node-version v24.11.1]
//
// With --node-version (used by the release workflow) the zip contains the expected Node.js version and its
// official SHA-256 checksums (runtime-pins/), so the start scripts verify the download against values that
// were fixed when the release was built. Without it they look up the current LTS on nodejs.org at first start.

import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";

const root = path.resolve(import.meta.dirname, "..");
const pkg = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
const argIx = process.argv.indexOf("--node-version");
const nodeVersion = argIx > 0 ? process.argv[argIx + 1] : null;
if (nodeVersion && !/^v\d+\.\d+\.\d+$/.test(nodeVersion)) throw new Error("--node-version must look like v24.11.1");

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
for (const f of ["package.json", "README.md", "CHANGELOG.md", "SECURITY.md", "LICENSE", "NOTICE.md"]) entries.push([f, path.join(root, f), 0o644]);
entries.push(["start.cmd", path.join(root, "portable/start.cmd"), 0o644]);
entries.push(["start-lan.cmd", path.join(root, "portable/start-lan.cmd"), 0o644]);
entries.push(["start.ps1", path.join(root, "portable/start.ps1"), 0o644]);
entries.push(["start.sh", path.join(root, "portable/start.sh"), 0o755]);
entries.push(["ledger.env.example", path.join(root, "portable/ledger.env.example"), 0o644]);

const generated = [];
if (nodeVersion) {
	const res = await fetch(`https://nodejs.org/dist/${nodeVersion}/SHASUMS256.txt`);
	if (!res.ok) throw new Error(`Could not fetch checksums for ${nodeVersion}: HTTP ${res.status}`);
	const sums = (await res.text()).split("\n").filter(l => /^[0-9a-f]{64} {2}node-v[\d.]+-(win-(x64|arm64)\.zip|(linux|darwin)-(x64|arm64)\.tar\.gz)$/.test(l));
	if (sums.length < 4) throw new Error("Unexpected SHASUMS256.txt content");
	generated.push(["runtime-pins/node-version.txt", `${nodeVersion}\n`], ["runtime-pins/SHASUMS256.txt", `${sums.join("\n")}\n`]);
}

// --- Minimal ZIP writer (deflate, UTF-8 names, unix permissions) -------------------------------
function dosDateTime (d) {
	const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
	const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
	return {time, date};
}

const chunks = [];
const central = [];
let offset = 0;
const {time, date} = dosDateTime(new Date());
async function addFile (zipPath, data, mode) {
	const nameBuf = Buffer.from(`${name}/${zipPath}`, "utf8");
	const crc = zlib.crc32(data);
	const deflated = zlib.deflateRawSync(data, {level: 9});
	const useDeflate = deflated.length < data.length;
	const body = useDeflate ? deflated : data;
	const local = Buffer.alloc(30);
	local.writeUInt32LE(0x04034b50, 0);
	local.writeUInt16LE(20, 4);
	local.writeUInt16LE(0x0800, 6); // UTF-8 file names
	local.writeUInt16LE(useDeflate ? 8 : 0, 8);
	local.writeUInt16LE(time, 10);
	local.writeUInt16LE(date, 12);
	local.writeUInt32LE(crc, 14);
	local.writeUInt32LE(body.length, 18);
	local.writeUInt32LE(data.length, 22);
	local.writeUInt16LE(nameBuf.length, 26);
	local.writeUInt16LE(0, 28);
	chunks.push(local, nameBuf, body);
	const cen = Buffer.alloc(46);
	cen.writeUInt32LE(0x02014b50, 0);
	cen.writeUInt16LE((3 << 8) | 20, 4); // made by: unix
	cen.writeUInt16LE(20, 6);
	cen.writeUInt16LE(0x0800, 8);
	cen.writeUInt16LE(useDeflate ? 8 : 0, 10);
	cen.writeUInt16LE(time, 12);
	cen.writeUInt16LE(date, 14);
	cen.writeUInt32LE(crc, 16);
	cen.writeUInt32LE(body.length, 20);
	cen.writeUInt32LE(data.length, 24);
	cen.writeUInt16LE(nameBuf.length, 28);
	cen.writeUInt32LE(((0o100000 | mode) << 16) >>> 0, 38); // regular file + permissions
	cen.writeUInt32LE(offset, 42);
	central.push(cen, nameBuf);
	offset += local.length + nameBuf.length + body.length;
}

entries.sort((a, b) => a[0].localeCompare(b[0]));
for (const [zipPath, src, mode] of entries) await addFile(zipPath, await fs.readFile(src), mode);
for (const [zipPath, text] of generated) await addFile(zipPath, Buffer.from(text, "utf8"), 0o644);
const centralBuf = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(entries.length + generated.length, 8);
end.writeUInt16LE(entries.length + generated.length, 10);
end.writeUInt32LE(centralBuf.length, 12);
end.writeUInt32LE(offset, 16);

await fs.mkdir(outDir, {recursive: true});
await fs.writeFile(outFile, Buffer.concat([...chunks, centralBuf, end]));
console.log(`Portable package: ${path.relative(root, outFile)} (${entries.length + generated.length} files${nodeVersion ? `, Node.js ${nodeVersion} pinned` : ""})`);
