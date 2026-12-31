import {withAddress} from "../helpers/mdns.mjs";

/**
 * The part of the public broker of PeerJS that the app uses. The page has the real library, and the connection between the
 * browsers is real too. So the tests need no internet and see when a new version of PeerJS works in another way.
 */
const peers = new Map();
const EXPIRE_MS = 5000;

export async function useBroker (context) {
	await context.route("https://0.peerjs.com/**", route => route.fulfill({body: `peer-${Math.random().toString(36).slice(2)}`, headers: {"Access-Control-Allow-Origin": "*"}}));
	await context.routeWebSocket("wss://0.peerjs.com/**", socket => {
		const id = new URL(socket.url()).searchParams.get("id");
		if (peers.has(id)) return void socket.send(JSON.stringify({type: "ID-TAKEN"}));
		peers.set(id, socket);
		socket.onClose(() => peers.delete(id));
		socket.onMessage(text => {
			const message = JSON.parse(context.browser().browserType().name() === "webkit" ? withAddress(text) : text);
			if (!message.dst) return;
			const target = peers.get(message.dst);
			if (target) return void target.send(JSON.stringify({...message, src: id}));
			// The real broker keeps the message for 5 seconds. Then it says that nobody came.
			if (message.type === "OFFER") setTimeout(() => peers.get(id)?.send(JSON.stringify({type: "EXPIRE", src: message.dst, dst: id})), EXPIRE_MS);
		});
		socket.send(JSON.stringify({type: "OPEN"}));
	});
}
