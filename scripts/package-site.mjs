// Builds the zip of the static edition. Unpack it in the folder of a 5etools site: it adds the page "ledger.html" and
// the folders "js/ledger" and "css/ledger", and it replaces no file of the site.
//
//   npm run build:static && node scripts/package-site.mjs
import fs from "node:fs/promises";
import path from "node:path";
import {writeZip} from "./zip.mjs";

const root = path.resolve(import.meta.dirname, "..");
const {version} = JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"));
const dist = path.join(root, "client/dist-static");
const names = await fs.readdir(dist, {recursive: true, withFileTypes: true}).catch(() => {
	throw new Error("client/dist-static is missing. Run: npm run build:static");
});
const entries = names.filter(e => e.isFile()).map(e => {
	const file = path.join(e.parentPath, e.name);
	return [path.relative(dist, file).split(path.sep).join("/"), file, 0o644];
});
const other = entries.map(([name]) => name).filter(name => name !== "ledger.html" && !/^(js|css)\/ledger\//.test(name));
if (other.length) throw new Error(`These files could replace a file of the site: ${other.join(", ")}`);
for (const f of ["LICENSE", "NOTICE.md"]) entries.push([`js/ledger/${f}`, path.join(root, f), 0o644]);
// Not in the main folder: the 5etools site has its own README.md there.
for (const f of ["README.md", "SECURITY.md"]) entries.push([`js/ledger/${f}`, path.join(root, "docs/static", f), 0o644]);
const outFile = path.join(root, "release", `adventurers-ledger-${version}-5etools-page.zip`);
console.log(`Page for a 5etools site: ${path.relative(root, outFile)} (${await writeZip(outFile, "", entries)} files)`);
