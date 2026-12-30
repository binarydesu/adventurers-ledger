import {withAddress} from "../helpers/mdns.mjs";

/**
 * The part of the public broker of PeerJS that the app uses. The page has the real library, and the connection between the
 * browsers is real too. So the tests need no internet and see when a new version of PeerJS works in another way.
 */
const peers = new Map();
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
