// Health check for containers and start scripts: GET /api/health on the local server.
// Exit code 0 = healthy, 1 = not healthy.

import http from "node:http";
import https from "node:https";

const port = Number(process.env.PORT) || 8080;
const bind = process.env.HOST;
const host = !bind || bind === "0.0.0.0" || bind === "::" ? "127.0.0.1" : bind;
const tls = Boolean(process.env.TLS_CERT_FILE && process.env.TLS_KEY_FILE);

// With built-in TLS the certificate is often self-signed and issued for a host name, not 127.0.0.1.
// This request only reads the public health status of our own process, so it skips verification.
const req = (tls ? https : http).get({host, port, path: "/api/health", timeout: 4000, rejectUnauthorized: !tls}, res => {
	res.resume();
	process.exit(res.statusCode === 200 ? 0 : 1);
});
req.on("timeout", () => req.destroy(new Error("timeout")));
req.on("error", () => process.exit(1));
