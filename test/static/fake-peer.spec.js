// The stand-in for PeerJS must not fail where PeerJS works. Else a test of the table fails for no reason of the app.
import {test, expect} from "@playwright/test";

/** The table closes the connection of its first player while it still works on this message. The next player must get in. */
for (const what of ["description", "candidate"]) {
	test(`a connection that closes in the middle of a ${what} does not keep the next player away`, async ({page}) => {
		await page.goto("/ledger.html");
		await page.addScriptTag({path: new URL("fake-peer.js", import.meta.url).pathname});
		const opened = await page.evaluate(async part => {
			const ready = peer => new Promise(resolve => peer.on("open", () => resolve(peer)));
			const table = await ready(new globalThis.Peer(`table-${crypto.randomUUID()}`));
			let first = null;
			table.on("connection", conn => {
				first ||= conn;
			});
			// This listener comes after the one of the peer, so the work on the message has begun.
			table.source.addEventListener("message", ({data}) => {
				const message = JSON.parse(data);
				if (message.connection === first?.id && message[part]) setTimeout(() => first.close(), 0);
			});
			const visit = async () => {
				const player = await ready(new globalThis.Peer());
				const conn = player.connect(table.id, {serialization: "raw"});
				return Promise.race([
					new Promise(resolve => conn.on("open", () => resolve(true))), new Promise(resolve => setTimeout(() => resolve(false), 5000)),
				]);
			};
			await visit();
			return visit();
		}, what);
		expect(opened).toBe(true);
	});
}
