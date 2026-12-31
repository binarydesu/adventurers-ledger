// A monkey test: it presses random buttons in the app and types random values. After each step, it checks rules that must
// always hold. docs/MAINTENANCE.md, "Monkey test", says how to use it. All data are synthetic, and it reaches no other server.
//
//   node test/monkey/run.mjs [--edition static|hosted|server] [--minutes 10] [--seed 123] [--walks 1] [--steps 60] [--workers 3]
//   node test/monkey/run.mjs --replay test-results/monkey/<edition>/<seed>.json [--show]
//
// PW_BROWSER and PW_CHANNEL choose the browser as in the other browser tests. PW_EXECUTABLE is the path of an installed browser.
// FIVETOOLS_DIR tests the static edition with a 5etools copy. The files of such a run have texts of the books: do not share them.
import fs from "node:fs/promises";
import path from "node:path";
import {parseArgs} from "node:util";
import * as playwright from "@playwright/test";
import {problemKey} from "./checks.mjs";
import {EDITIONS, serve} from "./editions.mjs";
import {shorten} from "./shorten.mjs";
import {startOf} from "./start.mjs";
import {sayStep} from "./steps.mjs";
import {walk} from "./walk.mjs";

const RESULTS = path.resolve(import.meta.dirname, "../../test-results/monkey");
const LONGEST = 60; // minutes
const SHORTEN_FOR = 180_000; // ms for one problem

const {values: args} = parseArgs({options: {
	edition: {type: "string", default: "static"}, minutes: {type: "string", default: "5"}, seed: {type: "string"}, walks: {type: "string"},
	steps: {type: "string", default: "60"}, workers: {type: "string", default: "3"}, replay: {type: "string"}, show: {type: "boolean", default: false},
}});

const launch = () => playwright[process.env.PW_BROWSER || "chromium"].launch({
	channel: process.env.PW_CHANNEL || undefined, executablePath: process.env.PW_EXECUTABLE || undefined, headless: !args.show, slowMo: args.show ? 300 : 0,
});

/** Runs `use(server)` with the server of this worker. An edition that keeps the characters on it gets a new one for each walk. */
async function withServer (name, slot, shared, use) {
	if (!EDITIONS[name].fresh) return use(shared);
	const server = await serve(name, slot);
	try {
		return await use(server);
	} finally {
		await server.stop();
	}
}

const describe = ({edition, seed, start, steps, problem, repeats, file, count}) => [
	`${problem.rule}: ${problem.message.slice(0, 600)}`,
	`  Edition ${edition}, seed ${seed}, start ${JSON.stringify(start)}, page ${problem.address}`,
	`  ${count} walks had it. ${repeats ? "It comes again with these steps:" : "It did not come again with the same steps:"}`,
	...steps.map((step, i) => `  ${i + 1}. ${sayStep(step)}`),
	`  Repeat it: node test/monkey/run.mjs --replay ${path.relative(process.cwd(), file)}`,
].join("\n");

async function replay (file) {
	const found = JSON.parse(await fs.readFile(file, "utf8"));
	const browser = await launch(); // first, because a server would stay when there is no browser
	const shared = EDITIONS[found.edition].fresh ? null : await serve(found.edition);
	try {
		const {problem} = await withServer(found.edition, 0, shared, server => walk(browser, server, found));
		console.log(problem ? `${problem.rule}: ${problem.message}` : "No problem with these steps.");
		return problem ? 1 : 0;
	} finally {
		await browser.close();
		await shared?.stop();
	}
}

/** Plays the steps again and leaves out what the problem does not need. */
async function study (found, play) {
	const key = problemKey(found.problem);
	const again = async steps => {
		const {problem, steps: taken} = await play({...found, steps});
		return problem && problemKey(problem) === key ? taken : null;
	};
	if (!found.steps.length || !await again(found.steps)) return {...found, repeats: Boolean(!found.steps.length)};
	const end = Date.now() + SHORTEN_FOR;
	return {...found, repeats: true, steps: await shorten(found.steps, async steps => Boolean(await again(steps)), () => Date.now() < end)};
}

async function wander () {
	const {edition} = args;
	if (!Object.hasOwn(EDITIONS, edition)) throw new Error(`Unknown edition: ${edition}`);
	if (process.env.FIVETOOLS_DIR && edition !== "static") throw new Error("FIVETOOLS_DIR works only with the static edition");
	const [minutes, length, workers] = [args.minutes, args.steps, args.workers].map(Number);
	if (![minutes, length, workers].every(n => n > 0) || minutes > LONGEST) throw new Error(`--minutes (up to ${LONGEST}), --steps and --workers need a number above 0`);
	const out = path.join(RESULTS, edition);
	await fs.rm(out, {recursive: true, force: true});
	await fs.mkdir(out, {recursive: true});
	const first = Number(args.seed ?? Date.now() % 1_000_000_000);
	const end = Date.now() + minutes * 60_000;
	const most = Number(args.walks ?? (args.seed ? 1 : Infinity));
	const browser = await launch(); // first, because a server would stay when there is no browser
	const shared = EDITIONS[edition].fresh ? null : await serve(edition);
	const problems = new Map();
	const places = new Set();
	let [walks, steps, missed] = [0, 0, 0];
	const work = async slot => {
		while (walks < most && Date.now() < end) {
			const seed = first + walks++;
			const start = startOf(seed, EDITIONS[edition]);
			const play = options => withServer(edition, slot, shared, server => walk(browser, server, options));
			const picture = path.join(out, `${seed}.png`);
			const result = await play({seed, start, length, picture});
			steps += result.steps.length;
			missed += result.missed;
			for (const place of result.places) places.add(place);
			if (!result.problem) continue;
			const key = problemKey(result.problem);
			const known = problems.get(key);
			if (known) {
				known.count++;
				await fs.rm(picture, {force: true});
				continue;
			}
			const found = {edition, seed, start, ...result, count: 1, file: path.join(out, `${seed}.json`)};
			problems.set(key, found);
			Object.assign(found, await study(found, play), {count: found.count});
			await fs.writeFile(found.file, JSON.stringify({...found, file: undefined, count: undefined, places: undefined, missed: undefined}, null, "\t"));
			console.log(`\n${describe(found)}`);
		}
	};
	try {
		await Promise.all(Array.from({length: workers}, (_, slot) => work(slot)));
	} finally {
		await browser.close();
		await shared?.stop();
	}
	const summary = `${edition}: ${walks} walks from seed ${first} with ${steps} steps, ${missed} of them without an effect, ${places.size} pages and dialogs, ${problems.size} different problems`;
	console.log(`\n${summary}`);
	const report = [summary, ...[...problems.values()].map(describe), `Pages and dialogs:\n${[...places].sort().join("\n")}`].join("\n\n");
	await fs.writeFile(path.join(out, "report.txt"), `${report}\n`);
	return problems.size ? 1 : 0;
}

process.exitCode = args.replay ? await replay(args.replay) : await wander();
