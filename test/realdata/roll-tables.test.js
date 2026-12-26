// The roll tables of the books, against a real 5etools copy: how many of the tables with a die the app can roll on.
//   FIVETOOLS_DIR=/path/to/5etools npm run test:realdata
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {DataLoader} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {ROLL_TEXT_MAX, readRollTable} from "../../shared/roll-table.js";

const dir = process.env.FIVETOOLS_DIR;
const opts = {skip: dir ? false : "FIVETOOLS_DIR is not set"};

/** The tables below a value whose first head has a die in it, also those that the app cannot read. */
function tablesWithDie (value, found = []) {
	if (Array.isArray(value)) for (const v of value) tablesWithDie(v, found);
	else if (value && typeof value === "object") {
		if (value.type === "table" && Array.isArray(value.rows) && /d\d/i.test(String(value.colLabels?.[0]))) found.push(value);
		tablesWithDie(Object.values(value), found);
	}
	return found;
}

/** Check each table that the app can read. Returns the numbers {all, read}. */
function count (tables) {
	const read = tables.map(readRollTable).filter(Boolean);
	for (const {lines, expression} of read) {
		const texts = lines.filter(Boolean).map(l => l.text);
		assert.ok(texts.length && texts.every(text => text.length <= ROLL_TEXT_MAX && !text.includes("{@")), expression);
		// The server takes the lines of a roll in one request of this size.
		assert.ok(JSON.stringify(lines).length < 100_000, expression);
	}
	return {all: tables.length, read: read.length};
}

test("the app can roll on almost every table with a die that it shows", opts, async t => {
	const {json, monsterStats} = await buildCompendium(new DataLoader({dir}), []);
	const shown = count(tablesWithDie([JSON.parse(json), monsterStats]));
	t.diagnostic(`tables in the entries of the app: ${shown.read} of ${shown.all}`);
	assert.ok(shown.all > 300 && shown.read / shown.all > 0.97, JSON.stringify(shown));
});

test("the app can read almost every table with a die in the texts of the books", opts, async t => {
	const texts = [];
	for (const part of ["book", "adventure"]) for (const file of await fs.readdir(path.join(dir, "data", part))) texts.push(JSON.parse(await fs.readFile(path.join(dir, "data", part, file), "utf8")));
	const books = count(tablesWithDie(texts));
	t.diagnostic(`tables in the texts of the books and adventures: ${books.read} of ${books.all}`);
	assert.ok(books.all > 1400 && books.read / books.all > 0.97, JSON.stringify(books));
});
