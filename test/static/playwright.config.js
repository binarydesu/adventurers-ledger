import {defineConfig} from "@playwright/test";

const port = process.env.E2E_PORT || "8098";
export default defineConfig({
	testDir: ".",
	timeout: 30_000,
	workers: 2,
	reporter: [["list"]],
	outputDir: "../../test-results/static",
	use: {
		baseURL: `http://127.0.0.1:${port}`,
		// PW_BROWSER=webkit or firefox. The CI runs this edition, the hosted edition and the phone walks of the server in these too.
		browserName: process.env.PW_BROWSER || "chromium",
		channel: process.env.PW_CHANNEL || undefined,
		screenshot: "only-on-failure",
		trace: "retain-on-failure",
	},
	webServer: {
		command: "node test/static/site-server.mjs",
		cwd: "../..",
		url: `http://127.0.0.1:${port}/ledger.html`,
		reuseExistingServer: false,
		timeout: 30_000,
	},
});
