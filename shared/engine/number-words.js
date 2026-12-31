// The numbers that a text writes as words.
import {lc} from "../util.js";

const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const NUMBERS = new Map(NUMBER_WORDS.map((w, i) => [w, i + 1]));

/** "eight" or "8" as a number. An unknown word gives 0. */
export const numberOf = word => NUMBERS.get(lc(word)) || (/^\d+$/.test(word || "") ? Number(word) : 0);
