/** The source has some names of parts as a line of their own, without the marks of a heading. */
const PART_LINE = /^(?!Prerequisite|Cantrip)([A-Z][\w'+ -]{4,50})$/gm;

export const withHeadings = text => text.replace(/\r/g, "").replace(/^(\S.*?) +$/gm, "$1").replace(PART_LINE, "### $1");
