import {test} from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {fixtureIndex} from "../helpers/helpers.mjs";
import {DataLoader, IMAGE_PATH_RE} from "../../server/data/loader.js";
import {buildCompendium} from "../../server/data/compendium.js";
import {DataService} from "../../server/datasvc.js";

const HOST = "https://pictures.example";
const image = url => ({type: "image", href: {type: "external", url}});
const service = () => new DataService({store: {}, cfg: {maxHomebrewMb: 5}, log: () => {}});
const file = extra => JSON.stringify({_meta: {sources: [{json: "PicBrew", full: "Picture Brew"}]}, ...extra});

test("homebrew pictures: from picture lists, from the entry and from the text, on allowed hosts only", async () => {
	const {dir} = await fixtureIndex();
	const race = (name, rest = {}) => ({name, source: "PicBrew", size: ["M"], speed: 30, entries: ["x"], ...rest});
	const {data, count} = service().validateHomebrew(file({
		race: [race("Listed"), race("Inline", {fluff: {images: [image(`${HOST}/in%20line.PNG#x`)]}}), race("Foreign", {fluff: {images: [image("https://elsewhere.example/a.png")]}}),
			race("Script", {fluff: {images: [image(`${HOST}/a.svg`), image("javascript:alert(1)//a.png"), image("https://user:pw@pictures.example/a.png")]}}), race("Text", {entries: [image(`${HOST}/text.webp`)]})],
		subrace: [{name: "Red", source: "PicBrew", raceName: "Listed", raceSource: "PicBrew", fluff: {images: [image(`${HOST}/red.jpg`)]}}],
		monster: [{name: "Moss Toad", source: "PicBrew", type: "beast", hp: {average: 1}, tokenHref: {type: "external", url: `${HOST}/toad.webp`}}],
		raceFluff: [{name: "Listed", source: "PicBrew", entries: ["A very long story."], images: [image(`${HOST}/listed.webp`)]}, {name: "Testling", source: "TST", images: [image(`${HOST}/evil.webp`)]}, {name: "Empty", source: "PicBrew"}],
	}));
	assert.equal(count, 7, "pictures are no entries");
	assert.deepEqual(data.raceFluff, [{name: "Listed", source: "PicBrew", images: [image(`${HOST}/listed.webp`)]}], "no story, no foreign source");
	const res = await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "P", data}], () => {}, {imageHosts: [HOST, "https://*.example.org", "nonsense"]});
	const {images} = JSON.parse(res.json);
	const urls = new Map(res.imageUrls);
	const url = k => (images[`race|${k}|picbrew`] || []).map(p => urls.get(p));
	assert.deepEqual(url("listed"), [`${HOST}/listed.webp`]);
	assert.deepEqual(url("inline"), [`${HOST}/in%20line.PNG`]);
	assert.deepEqual(url("listed (red)"), [`${HOST}/red.jpg`]);
	assert.deepEqual([url("foreign"), url("script")], [[], []]);
	assert.deepEqual(images["race|testling|tst"], ["races/TST/Testling.png"]);
	assert.equal(urls.get(res.monsterIndex.find(m => m.k === "moss toad|picbrew").token), `${HOST}/toad.webp`);
	assert.deepEqual([...urls.values()].sort(), ["in%20line.PNG", "listed.webp", "red.jpg", "text.webp", "toad.webp"].map(f => `${HOST}/${f}`).sort());
	for (const p of urls.keys()) {
		assert.match(p, IMAGE_PATH_RE);
		assert.ok(res.imagePaths.includes(p), `${p} is served`);
	}
	assert.ok(!res.imagePaths.some(p => p.includes("example")));
	// Without an allowed host, nothing is served.
	const none = await buildCompendium(new DataLoader({dir}), [{id: "b1", name: "P", data: service().validateHomebrew(file({race: [race("Inline", {fluff: {images: [image(`${HOST}/a.png`)]}})]})).data}], () => {});
	assert.deepEqual(none.imageUrls, []);
});

test("homebrew pictures: the server fetches only a picture, and follows no redirect", async () => {
	const seen = [];
	const srv = http.createServer((req, res) => {
		seen.push(req.headers);
		if (req.url === "/ok.png") return res.writeHead(200, {"Content-Type": "image/png"}).end("PIC");
		if (req.url === "/move.png") return res.writeHead(302, {Location: "/ok.png"}).end();
		if (req.url === "/page.png") return res.writeHead(200, {"Content-Type": "text/html"}).end("<script>");
		return res.writeHead(404).end();
	});
	await new Promise(done => srv.listen(0, "127.0.0.1", done));
	try {
		const data = service();
		const base = `http://127.0.0.1:${srv.address().port}`;
		data.loader = {loadImage: async p => ({buf: Buffer.from(p), type: "image/png"})};
		data.compendium = {imageUrls: new Map(["ok", "move", "page", "none"].map(n => [`brew/${n}.png`, `${base}/${n}.png`]))};
		assert.equal((await data.loadImage("brew/ok.png")).buf.toString(), "PIC");
		assert.equal(seen[0].authorization, undefined);
		for (const n of ["move", "page", "none"]) await assert.rejects(data.loadImage(`brew/${n}.png`), n);
		assert.equal((await data.loadImage("races/a.png")).buf.toString(), "races/a.png", "other pictures come from the data source");
	} finally {
		srv.close();
	}
});
