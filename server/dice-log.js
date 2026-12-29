// Routes for the dice log of a party.
import {strField, textOf} from "./api-fields.js";
import {HttpError, readJson, sendJson} from "./http.js";
import {newId} from "./store.js";
import {DiceError, rollDice} from "../shared/dice.js";
import {lineText} from "../shared/roll-table.js";

const LOG_MAX = 200;

export function registerDiceLog (router, deps, helpers) {
	const {store, live} = deps;
	const {limit, getParty} = helpers;

	const visibleLog = (party, role, user) => party.log.filter(e => !e.secret || role === "dm" || e.userId === user.id);

	router.add("GET", "/api/parties/:id/log", async ctx => {
		const {party, role} = getParty(ctx, ctx.params.id);
		sendJson(ctx.res, 200, {log: visibleLog(party, role, ctx.user)});
	});

	router.add("POST", "/api/parties/:id/rolls", async ctx => {
		getParty(ctx, ctx.params.id); // reject early
		limit(`roll:${ctx.user.id}`, 60, 60e3);
		const body = await readJson(ctx.req, 200 * 1024); // a roll on a table comes with all its lines
		const {party, role} = getParty(ctx, ctx.params.id);
		let characterName = null;
		if (body.characterId) {
			const m = party.members.find(x => x.characterId === body.characterId && (x.userId === ctx.user.id || role === "dm"));
			if (!m) throw new HttpError(403, "forbidden", "Not your character");
			characterName = store.characters.get(m.characterId)?.data.name || null;
		}
		let result;
		try {
			result = rollDice(textOf(body.expression), {mode: ["advantage", "disadvantage"].includes(body.mode) ? body.mode : "normal"});
		} catch (e) {
			if (e instanceof DiceError) throw new HttpError(400, "bad_dice", e.message);
			throw e;
		}
		const entry = {
			id: newId(),
			at: new Date().toISOString(),
			userId: ctx.user.id,
			username: ctx.user.username,
			characterId: body.characterId || null,
			characterName: role === "dm" && body.asName ? strField(body.asName, 60, "asName") : characterName,
			label: strField(body.label, 80, "label"),
			text: lineText(body.lines, result.total),
			kind: ["attack", "damage", "check", "save", "initiative", "other"].includes(body.kind) ? body.kind : "other",
			secret: role === "dm" && body.secret === true,
			result,
		};
		party.log.push(entry);
		if (party.log.length > LOG_MAX) party.log = party.log.slice(-LOG_MAX);
		await store.parties.put(party);
		if (entry.secret) {
			// Secret rolls only go to the DM's streams.
			live.publishEach(party.id, "roll", c => (c.userId === party.dmId ? entry : undefined));
		} else live.publish(party.id, "roll", entry);
		sendJson(ctx.res, 201, {roll: entry});
	});

	// A secret roll goes to the players. It keeps its time and its place in the log.
	router.add("POST", "/api/parties/:id/rolls/:rollId/show", async ctx => {
		const {party} = getParty(ctx, ctx.params.id, {dm: true});
		limit(`rollshow:${ctx.user.id}`, 60, 60e3);
		const entry = party.log.find(e => e.id === ctx.params.rollId);
		if (!entry) throw new HttpError(404, "not_found", "This roll is no longer in the log");
		if (entry.secret) {
			entry.secret = false;
			await store.parties.put(party);
			live.publish(party.id, "roll", entry);
		}
		sendJson(ctx.res, 200, {roll: entry});
	});
}
