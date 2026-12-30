// Looks for patterns that can hang with a text from homebrew. It runs in a worker, because nothing can stop a pattern
// that hangs. It collects each pattern that the readers of texts use, makes texts that fit it, and repeats words in them.
// The worker names each pattern before it tries it, so the last name is the one of the pattern that hangs.
import path from "node:path";
import {isMainThread, parentPort, Worker, workerData} from "node:worker_threads";
import {sampleOf} from "./pattern-sample.mjs";
import {loadReaders, READERS} from "./text-readers.mjs";

/** Each pattern gets texts with this number of its alternatives. */
const CHOICES = 6;
/** A sentence that is longer than the limit of each reader. A pattern that gets all of it has no limit. */
const LONG_TEXT = 3000;
/** What homebrew can give to a pattern without a limit. */
const NO_LIMIT = 20_000;
const MAX_WORDS = 2;

/** Notes the patterns that run, with the length of the longest text of each one. */
class PatternWatch {
	constructor () {
		this.found = new Map(); // key -> {key, source, flags, length}
		this.seen = new WeakMap(); // the same by the pattern itself, because a key takes time
	}

	/** Runs `work` and notes its patterns. */
	watch (work) {
		const {exec} = RegExp.prototype;
		const note = (pattern, text) => this.#note(pattern, String(text));
		let isNoting = false;
		RegExp.prototype.exec = function (text) {
			if (!isNoting) {
				isNoting = true;
				note(this, text);
				isNoting = false;
			}
			return exec.call(this, text);
		};
		try {
			work();
		} finally {
			RegExp.prototype.exec = exec;
		}
	}

	#note (pattern, text) {
		const known = this.seen.get(pattern) || this.#add(pattern);
		known.length = Math.max(known.length, text.length);
	}

	/** A pattern that a function makes anew each time counts once. */
	#add (pattern) {
		const {source, flags} = pattern;
		const key = `/${source}/${flags}`;
		if (!this.found.has(key)) this.found.set(key, {key, source, flags, length: 0});
		this.seen.set(pattern, this.found.get(key));
		return this.found.get(key);
	}
}

const samplesOf = ({source}) => [...new Set(Array.from({length: CHOICES}, (_, choice) => sampleOf(source, choice)))];

/** Gives a text to all readers. */
function readAll (readers, text) {
	const entries = [text];
	const one = {name: "Gift", origin: "class", classKey: "c", entries, feature: {name: "Gift", entries}, classes: () => []};
	for (const read of Object.values(READERS)) read(readers, one, () => null);
}

/** The samples of a pattern, and one of them with many words behind it: this shows how much text the pattern gets. */
function textsFor (pattern) {
	const samples = samplesOf(pattern);
	return [...samples, `${samples[0]} ${"word ".repeat(LONG_TEXT / 5)}`];
}

/** All patterns of the readers. A text that fits one pattern leads to the patterns that run after it. */
function patternsOf (readers) {
	const watch = new PatternWatch();
	const [knownKeys, knownTexts] = [new Set(), new Set()];
	let texts = ["You can walk."];
	while (texts.length) {
		watch.watch(() => texts.forEach(text => readAll(readers, text)));
		texts.forEach(text => knownTexts.add(text));
		const added = [...watch.found.values()].filter(({key}) => !knownKeys.has(key));
		added.forEach(({key}) => knownKeys.add(key));
		texts = [...new Set(added.flatMap(textsFor))].filter(text => !knownTexts.has(text));
	}
	return [...watch.found.values()];
}

const repeatTo = (chunk, length) => chunk.repeat(Math.max(2, Math.floor(length / chunk.length)));

/** The texts in which the sample, or one or two words of it, come again and again. The text then ends as the sample, or it misses the last letter. */
function* pumpedTexts (sample, length) {
	yield repeatTo(`${sample.slice(0, -1)} `, length);
	const words = sample.split(/(?<= )/);
	for (let start = 0; start < words.length; start++) {
		for (let count = 1; count <= MAX_WORDS && start + count <= words.length; count++) {
			const chunk = `${words.slice(start, start + count).join("").trimEnd()} `;
			const text = words.slice(0, start).join("") + repeatTo(chunk, length - sample.length) + words.slice(start + count).join("");
			yield text;
			yield text.slice(0, -1);
		}
	}
}

/** Tries a pattern with all its texts. */
function tryPattern ({source, flags, length: seen}) {
	const length = seen < LONG_TEXT ? seen : NO_LIMIT;
	const pattern = new RegExp(source, flags.replace(/[gy]/g, ""));
	for (const sample of samplesOf({source})) for (const text of pumpedTexts(sample, length)) pattern.test(text);
}

if (!isMainThread && workerData?.isPatternCheck) {
	const patterns = workerData.patterns || patternsOf(await loadReaders(path.resolve(import.meta.dirname, "../..")));
	for (const pattern of patterns) {
		parentPort.postMessage({key: pattern.key});
		tryPattern(pattern);
	}
	parentPort.postMessage({count: patterns.length});
}

/**
 * Tries the patterns of all readers, or `patterns` as [{key, source, flags, length}]. Gives {count, slow}: the number of
 * patterns, and the first one that needs more than `limit` milliseconds, or null.
 */
export function findSlowPattern ({patterns = null, limit}) {
	return new Promise((resolve, reject) => {
		const worker = new Worker(new URL(import.meta.url), {workerData: {isPatternCheck: true, patterns}});
		let timer;
		const end = result => {
			clearTimeout(timer);
			worker.terminate();
			resolve(result);
		};
		worker.on("error", reject);
		worker.on("message", ({key, count}) => {
			clearTimeout(timer);
			if (count !== undefined) return end({count, slow: null});
			timer = setTimeout(() => end({count: null, slow: key}), limit);
		});
	});
}
