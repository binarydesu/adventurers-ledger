// The documents that belong to a DM and to no party. Each kind has its own collection in both stores (server/store.js and
// client/src/backend/static/store.js) and its own list in both kinds of backup. A new kind needs a line here, its routes
// (as in server/roll-tables.js) and a name in the summaries of the two backups in the client. `parse` checks the `data` of a
// document. The stored form is {id, ownerId, version, createdAt, updatedAt, data}.
import {NPC_LIMITS, parseNpc} from "./npc/npc.js";
import {DM_TABLE_LIMITS, parseDmTable} from "./dm-tables.js";

export const DM_DOCS = [
	{key: "npcs", word: "NPC", max: NPC_LIMITS.npcs, parse: parseNpc},
	{key: "rollTables", word: "roll table", max: DM_TABLE_LIMITS.tables, parse: parseDmTable},
];
