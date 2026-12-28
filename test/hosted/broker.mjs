import os from "node:os";

/**
 * The part of the public broker of PeerJS that the app uses. The page has the real library, and the connection between the
 * browsers is real too. So the tests need no internet and see when a new version of PeerJS works in another way.
 */
const peers = new Map();
/** WebKit hides the address of the computer behind a name in the local network. A computer for tests cannot look it up. */
const HOST = Object.values(os.networkInterfaces()).flat().find(a => a.family === "IPv4" && !a.internal)?.address || "127.0.0.1";
const withAddress = text => text.replace(/[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}\.local/g, HOST);

export async function useBroker (context) {
	await context.route("https://0.peerjs.com/**", route => route.fulfill({body: `peer-${Math.random().toString(36).slice(2)}`, headers: {"Access-Control-Allow-Origin": "*"}}));
	await context.routeWebSocket("wss://0.peerjs.com/**", socket => {
		const id = new URL(socket.url()).searchParams.get("id");
		if (peers.has(id)) return void socket.send(JSON.stringify({type: "ID-TAKEN"}));
		peers.set(id, socket);
		socket.onClose(() => peers.delete(id));
		socket.onMessage(text => {
			const message = JSON.parse(context.browser().browserType().name() === "webkit" ? withAddress(text) : text);
			if (message.dst) peers.get(message.dst)?.send(JSON.stringify({...message, src: id}));
		});
		socket.send(JSON.stringify({type: "OPEN"}));
	});
}
