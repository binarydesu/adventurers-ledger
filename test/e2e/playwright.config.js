import {defineConfig} from "@playwright/test";

const port = process.env.E2E_PORT || "8099";
export default defineConfig({
	testDir: ".",
	timeout: 60_000,
	fullyParallel: false,
	workers: 1,
	reporter: [["list"]],
	use: {
		baseURL: `http://127.0.0.1:${port}`,
		// PW_BROWSER=webkit or firefox. The CI runs the hosted edition and all phone walks in these too.
		browserName: process.env.PW_BROWSER || "chromium",
		channel: process.env.PW_CHANNEL || undefined,
		screenshot: "only-on-failure",
		trace: "retain-on-failure",
	},
	webServer: {
		command: "node test/e2e/start-server.mjs",
		cwd: "../..",
		url: `http://127.0.0.1:${port}/api/health`,
		reuseExistingServer: false,
		timeout: 60_000,
	},
});
