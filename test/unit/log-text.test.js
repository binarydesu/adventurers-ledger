// Texts from outside in the log of the server.
import {test} from "node:test";
import assert from "node:assert/strict";
import {oneLine, quoted} from "../../server/http.js";

test("a text for the log stays on one line", () => {
	assert.equal(quoted("a\"b"), "\"a\\\"b\"");
	assert.equal(oneLine("say \"hi\"\nnow"), "say \"hi\"\\nnow");
});
