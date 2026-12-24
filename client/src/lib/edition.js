// Which edition this is. The build replaces the mode, so the code of the other editions is not in the files.
const MODE = import.meta.env?.MODE;

/**
 * True without a Ledger server: in the static edition (`npm run build:static`) and in the hosted edition
 * (`npm run build:hosted`). Then the app has no accounts and no admin page, and a party plays over a direct connection.
 */
export const STATIC = MODE === "static" || MODE === "hosted";

/**
 * True in the static edition, a page inside a 5etools site. The site has the header, the night mode, the tools and the
 * homebrew. The other editions bring these parts themselves.
 */
export const IN_SITE = MODE === "static";

/** True in the hosted edition: a page of its own. The user selects the data source on it. */
export const HOSTED = STATIC && !IN_SITE;
