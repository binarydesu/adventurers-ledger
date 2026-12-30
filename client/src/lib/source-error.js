/** The text for an error of hosted-source.js. Its `code` names a text in `en.js`. */
export const errorText = (t, e) => (typeof e.code === "string" ? t(`source.error.${e.code}`) : e.message);
