// The public repositories on GitHub that the app links to. `npm run test:links` checks that they are still there.

/** The 5etools mirror: data from 5etools-src, images from 5etools-img (raw files). */
export const GITHUB_SOURCE = {
	url: "https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/",
	imgUrl: "https://raw.githubusercontent.com/5etools-mirror-3/5etools-img/main/",
};

/** The homebrew repository, and the index files that the list of it needs. */
export const HOMEBREW_REPO = "https://raw.githubusercontent.com/TheGiddyLimit/homebrew/master/";
export const HOMEBREW_INDEXES = ["index-meta", "index-props", "index-sources", "index-timestamps"].map(n => `_generated/${n}.json`);
