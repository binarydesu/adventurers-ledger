// The legal notice and the privacy notice of the hosted edition: the values come from the build.
import {test} from "node:test";
import assert from "node:assert/strict";
import {legalPage} from "../../scripts/legal-page.mjs";

const ENV = {LEGAL_NAME: "Ada <Example>", LEGAL_ADDRESS: "Sample Street 1\r\n12345 Sampletown\n", LEGAL_EMAIL: "ada@example.org"};

test("legal page: a build without the values has no page, and a build with a part of them stops", () => {
	assert.equal(legalPage({}), null);
	assert.equal(legalPage({LEGAL_NAME: "", LEGAL_ADDRESS: " ", LEGAL_EMAIL: ""}), null);
	assert.throws(() => legalPage({...ENV, LEGAL_ADDRESS: ""}), /Set LEGAL_ADDRESS too/);
});

test("legal page: the values are text, and each line of the address is a line", () => {
	const html = legalPage(ENV);
	assert.match(html, /Ada &#60;Example&#62;<br>\nSample Street 1<br>\n12345 Sampletown<\/address>/);
	assert.match(html, /<a href="mailto:ada@example\.org">ada@example\.org<\/a>/);
	assert.doesNotMatch(html, /\{\{/);
	for (const id of ["impressum", "datenschutz", "privacy"]) assert.ok(html.includes(`<section id="${id}"`), id);
});
