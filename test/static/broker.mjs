// What the two test servers of the editions without a server share: the file types and the broker of fake-peer.js.
export const TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json"};

/** The broker of fake-peer.js: it passes the messages between the browsers on. */
const peers = new Map();
export async function broker (req, res, id) {
	if (req.method === "POST") {
		let text = "";
		for await (const chunk of req) text += chunk;
		const to = peers.get(id);
		to?.write(`data: ${text}\n\n`);
		res.writeHead(to ? 204 : 404);
		return res.end();
	}
	// An event source connects again after an error status, so "taken" is a message.
	res.writeHead(200, {"Content-Type": "text/event-stream", "Cache-Control": "no-store"});
	if (peers.has(id)) return void res.write("data: {\"type\":\"taken\"}\n\n");
	peers.set(id, res);
	res.on("close", () => peers.get(id) === res && peers.delete(id));
	res.write("data: {\"type\":\"open\"}\n\n");
}
