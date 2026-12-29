/** A day and a time in the language of the browser. */
export const showTime = at => new Date(at).toLocaleString([], {dateStyle: "medium", timeStyle: "short"});
