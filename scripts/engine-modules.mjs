// Writes docs/engine/MODULES.md: each module that a program can use without the app, with the comment at its top and
// the names that it exports.
//
//   node scripts/engine-modules.mjs
import fs from "node:fs";
import {fileURLToPath} from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FOLDERS = ["shared", "server/data"];

/** The comment at the top of a file, as one paragraph. A file can have imports before it. */
function taskOf (source) {
	const out = [];
	let isImporting = false;
	for (const line of source.split("\n")) {
		if (line.startsWith("//")) {
			const text = line.slice(2).trim();
			if (!text && out.length) break;
			if (text) out.push(text);
		} else if (out.length) break;
		else if (line.startsWith("import ")) isImporting = !line.includes(" from ");
		else if (isImporting) isImporting = !line.includes(" from ");
		else if (line.trim()) break;
	}
	return out.join(" ");
}

function exportsOf (source) {
	const named = [...source.matchAll(/^export (?:async )?(?:function\*?|const|let|class) +([A-Za-z0-9_$]+)/gm)].map(m => m[1]);
	const listed = [...source.matchAll(/^export \{([^}]*)\}/gm)].flatMap(m => m[1].split(",").map(name => name.trim().split(" as ").pop()));
	return [...new Set([...named, ...listed.filter(Boolean)])];
}

const filesOf = folder => fs.readdirSync(`${ROOT}${folder}`, {recursive: true})
	.map(name => `${folder}/${name.replaceAll("\\", "/")}`)
	.filter(name => name.endsWith(".js"))
	.sort();

const folderOf = file => file.slice(0, file.lastIndexOf("/"));

const files = FOLDERS.flatMap(filesOf);
const folders = [...new Set(files.map(folderOf))].sort();
const sections = folders.map(folder => {
	const entries = files.filter(file => folderOf(file) === folder).map(file => {
		const source = fs.readFileSync(`${ROOT}${file}`, "utf8");
		const task = taskOf(source).replaceAll("<", "&lt;");
		const names = exportsOf(source).map(name => `\`${name}\``).join(", ");
		return `### ${file.slice(folder.length + 1)}\n\n${task ? `${task}\n\n` : ""}Exports: ${names || "none"}\n`;
	});
	return `## ${folder}\n\n${entries.join("\n")}`;
});

const HEAD = `# Modules

\`scripts/engine-modules.mjs\` writes this page from the code. Do not change it by hand. The text of a module is the comment
at the top of its file.
`;
fs.writeFileSync(`${ROOT}docs/engine/MODULES.md`, `${HEAD}\n${sections.join("\n")}`);
console.log(`${files.length} modules`);
