// Which edition this is. The build replaces the mode, so the pages of the other editions are not in the files.
const MODE = import.meta.env?.MODE;

/** A page of a 5etools site (`npm run build:static`). The site has the header, the menu, the night mode, the homebrew and the tools. */
export const IN_SITE = MODE === "static";

/** A page of its own on any web server (`npm run build:hosted`). The user chooses the 5etools data in the app. */
export const HOSTED = MODE === "hosted";

/** No Ledger server: no accounts, no admin page, and parties over a direct connection. */
export const STATIC = IN_SITE || HOSTED;

/** The name of this edition, as in the forms on GitHub. */
export const EDITION = HOSTED ? "hosted" : IN_SITE ? "static" : "server";

/** The state of the code, such as "837bfc4", when this build is the test page beside the real page. See test-page.js. */
export const TEST_PAGE = (HOSTED && import.meta.env?.VITE_TEST_PAGE) || "";

/** Whether this build has the demo: a hosted edition that was built with WITH_DEMO=1. The normal build has no game content. */
export const HAS_DEMO = HOSTED && Boolean(import.meta.env?.WITH_DEMO);

/**
 * Whether this page shows the demo: the hosted edition with the free rules. It is the same page with "?demo" in its
 * address, so that nothing of the demo is in the page before. See demo.js. Always false in the worker of the data build.
 */
export const DEMO = HAS_DEMO && new URLSearchParams(globalThis.location?.search).has("demo");
