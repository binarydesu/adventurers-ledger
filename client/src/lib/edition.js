/**
 * True in the static edition (`npm run build:static`). It has no server, so it has no accounts, homebrew page or
 * admin page. Homebrew comes from the 5etools site. It has no tools page either, because the 5etools site has these tools. The build replaces the mode, so the pages of the other edition are not in the files.
 */
export const STATIC = import.meta.env?.MODE === "static";
