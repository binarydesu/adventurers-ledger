// Routes for the rules data and its pictures.
import {IMAGE_PATH_RE} from "./data/loader.js";
import {HttpError, sendJson} from "./http.js";
import {crToNumber} from "../shared/util.js";

export function registerRulesData (router, deps, helpers) {
	const {data, images} = deps;
	const {requireUser, limit} = helpers;

	const compiled = ctx => {
		if (data.compendium) return data.compendium;
		const {error} = data.status;
		if (!error) throw new HttpError(503, "data_unavailable", "Data is still loading");
		// The text of an error can have a folder or an address of the server.
		const hidden = "The server could not load the rules data. An admin sees the reason on the admin page.";
		throw new HttpError(503, "data_unavailable", ctx.user.role === "admin" ? error : hidden);
	};
	/** An answer of the data build: compressed once, and the browser asks again with the ETag. */
	const sendBuilt = (ctx, {json, gzip, etag}) => {
		const headers = {"ETag": etag, "Cache-Control": "private, no-cache", "Vary": "Accept-Encoding"};
		if (ctx.req.headers["if-none-match"] === etag) {
			ctx.res.writeHead(304, headers);
			return ctx.res.end();
		}
		const gz = /\bgzip\b/.test(String(ctx.req.headers["accept-encoding"] || ""));
		ctx.res.writeHead(200, {...headers, "Content-Type": "application/json; charset=utf-8", ...(gz ? {"Content-Encoding": "gzip"} : {})});
		ctx.res.end(gz ? gzip : json);
	};

	router.add("GET", "/api/data/compendium", async ctx => {
		requireUser(ctx);
		sendBuilt(ctx, compiled(ctx));
	});

	router.add("GET", "/api/data/monsters", async ctx => {
		const user = requireUser(ctx);
		limit(`monsters:${user.id}`, 120, 60e3);
		const sp = ctx.url.searchParams;
		// list=1: the whole served bestiary as short rows. The monster browser filters them itself.
		if (sp.get("list") === "1") return sendBuilt(ctx, compiled(ctx).monsterList);
		// k=...&k=...: the entries of a prepared encounter, for the initiative list.
		const keys = sp.getAll("k").slice(0, 30).map(k => k.slice(0, 200));
		if (keys.length) return sendJson(ctx.res, 200, {results: data.monstersByKey(keys)});
		const q = String(sp.get("q") || "").slice(0, 60);
		// Optional filters for Wild Shape forms: type, maxCr, noFly, noSwim.
		const type = String(sp.get("type") || "").toLowerCase();
		const maxCrRaw = String(sp.get("maxCr") || "").slice(0, 8);
		const maxCr = /^\d{1,2}(\/\d)?$/.test(maxCrRaw) ? crToNumber(maxCrRaw) : null;
		const filters = {type: /^[a-z ]{1,30}$/.test(type) ? type : null, maxCr, noFly: sp.get("noFly") === "1", noSwim: sp.get("noSwim") === "1"};
		const max = filters.type || maxCr != null || filters.noFly || filters.noSwim ? 80 : 25;
		sendJson(ctx.res, 200, {results: data.searchMonsters(q, max, filters)});
	});

	// Experience points, encounter budgets and treasure tables, for the pages of the game master.
	router.add("GET", "/api/data/game-tables", async ctx => {
		requireUser(ctx);
		sendBuilt(ctx, compiled(ctx).gameTables);
	});

	// Full stat block of one monster, for companion cards and Wild Shape forms.
	router.add("GET", "/api/data/monster", async ctx => {
		const user = requireUser(ctx);
		limit(`monster:${user.id}`, 300, 60e3);
		const k = String(ctx.url.searchParams.get("k") || "").slice(0, 200);
		compiled(ctx); // without data, nobody knows whether the monster is missing
		const stat = k ? data.getMonsterStat(k) : null;
		if (!stat) throw new HttpError(404, "not_found", "Monster not found");
		sendJson(ctx.res, 200, {monster: stat});
	});

	router.add("GET", "/api/img/*", async ctx => {
		const user = requireUser(ctx);
		let imgPath;
		try {
			imgPath = decodeURIComponent(ctx.params.rest || "");
		} catch {
			throw new HttpError(400, "invalid", "Invalid path");
		}
		if (!IMAGE_PATH_RE.test(imgPath)) throw new HttpError(400, "invalid", "Invalid image path");
		limit(`img:${user.id}`, 600, 60e3);
		// Only pictures that the served data refers to: blocked content keeps its pictures hidden.
		if (!data.imageAllowed(imgPath)) throw new HttpError(404, "not_found", "Image not available");
		const img = await images.get(imgPath);
		if (!img) throw new HttpError(404, "not_found", "Image not available");
		ctx.res.writeHead(200, {"Content-Type": img.type, "Cache-Control": "private, max-age=2592000, immutable", "Content-Length": img.buf.length});
		ctx.res.end(img.buf);
	});
}
