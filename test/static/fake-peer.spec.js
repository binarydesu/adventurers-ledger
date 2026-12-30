// The stand-in for PeerJS must not fail where PeerJS works. Else a test of the table fails for no reason of the app.
import {test, expect} from "@playwright/test";

test("a late message for a closed connection does not keep the next player away", async ({page}) => {
	await page.goto("/ledger.html");
	await page.addScriptTag({path: new URL("fake-peer.js", import.meta.url).pathname});
	const opened = await page.evaluate(async () => {
		const ready = peer => new Promise(resolve => peer.on("open", () => resolve(peer)));
		const table = await ready(new globalThis.Peer(`table-${crypto.randomUUID()}`));
		const lines = [];
		table.on("connection", conn => lines.push(conn));
		const visit = async () => {
			const player = await ready(new globalThis.Peer());
			const conn = player.connect(table.id, {serialization: "raw"});
			const open = await Promise.race([
				new Promise(resolve => conn.on("open", () => resolve(true))), new Promise(resolve => setTimeout(() => resolve(false), 8000)),
			]);
			return {player, conn, open};
		};
		const first = await visit();
		lines[0].close();
		await first.player.post(table.id, {
			type: "signal", from: first.player.id, connection: first.conn.id, serialization: "raw",
			candidate: {candidate: "candidate:1 1 udp 2113937151 127.0.0.1 50000 typ host", sdpMid: "0", sdpMLineIndex: 0},
		});
		const second = await visit();
		return [first.open, second.open];
	});
	expect(opened).toEqual([true, true]);
});
