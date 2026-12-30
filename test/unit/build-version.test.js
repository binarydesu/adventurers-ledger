// The version that the last line of each page shows.
import {test} from "node:test";
import assert from "node:assert/strict";
import {buildVersion} from "../../scripts/build-version.mjs";

/** A stand-in for git: the commit of HEAD, and the tags on it. */
const git = (tags = "") => args => (args[0] === "tag" ? tags : "abc1234\n");

test("a state that is no release names its commit", () => {
	assert.equal(buildVersion("0.11.0", {git: git(), env: {}}), "0.11.0 (abc1234)");
	assert.equal(buildVersion("0.11.0", {git: git("v0.10.1\n"), env: {}}), "0.11.0 (abc1234)", "the tag of another version");
});

test("a release has only its number: by its tag, or because the release workflow builds it", () => {
	assert.equal(buildVersion("0.11.0", {git: git("v0.11.0\n"), env: {}}), "0.11.0");
	assert.equal(buildVersion("0.11.0", {git: git(), env: {LEDGER_RELEASE: "1"}}), "0.11.0");
});

test("without git, for example in the Docker build or from a zip, only the number is there", () => {
	const none = () => {
		throw new Error("not a git repository");
	};
	assert.equal(buildVersion("0.11.0", {git: none, env: {}}), "0.11.0");
});
