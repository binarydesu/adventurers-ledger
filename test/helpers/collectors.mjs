// The collectors of the rules engine without an evaluation, for the tests of one of them.
import {createCollectors} from "../../shared/engine/collect/collectors.js";
import {rulesOf} from "../../shared/engine/collect/rules.js";

export const collectorsFor = (char, idx) => createCollectors(rulesOf(char, idx));
