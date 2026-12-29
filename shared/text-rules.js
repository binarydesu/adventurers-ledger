// The characters that a text of the user may have. Names, titles and dates are one line: they take no control characters
// and no characters that change the direction of the text. A longer text may also have tabs, line breaks and the marks for
// a word that goes from right to left. All checks of names and notes use these functions.
const CONTROL = "\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f";
const MARKS = "\\u0080-\\u009f\\u202a-\\u202e\\u2066-\\u2069";
const LINE_MARKS = `${MARKS}\\u200e\\u200f`;
const all = set => new RegExp(`[${set}]`, "g");
const [LINE_RE, TEXT_RE] = [`${CONTROL}\\t\\n\\r${LINE_MARKS}`, CONTROL + MARKS].map(all);
const [LINE_MARKS_RE, TEXT_MARKS_RE] = [LINE_MARKS, MARKS].map(all);

export const isLine = text => text.search(LINE_RE) < 0;
export const isText = text => text.search(TEXT_RE) < 0;

/** A line without all these characters, for a text that somebody pasted. A line break becomes a space. */
export const cleanLine = text => text.replace(LINE_RE, c => (/\s/.test(c) ? " " : ""));

/** Without the characters that nobody sees. NPCs and encounters of an older version can have them, and still load. */
export const lineWithoutMarks = text => text.replace(LINE_MARKS_RE, "");
export const textWithoutMarks = text => text.replace(TEXT_MARKS_RE, "");

/** The shortest code that lets a person register. */
export const MIN_REGISTRATION_CODE = 8;
