import {defineConfig} from "@playwright/test";
import {PORT} from "../helpers/server.mjs";

export default defineConfig({
	testDir: ".",
	timeout: 60_000,
	// The tests of one file run one after the other. The files run at the same time, each with a server of its own.
	fullyParallel: false,
	workers: 3,
	reporter: [["list"]],
	use: {
		baseURL: `http://127.0.0.1:${PORT}`,
		// PW_BROWSER=webkit or firefox. The CI runs the hosted edition and all phone walks in these too.
		browserName: process.env.PW_BROWSER || "chromium",
		channel: process.env.PW_CHANNEL || undefined,
		screenshot: "only-on-failure",
		trace: "retain-on-failure",
	},
});
