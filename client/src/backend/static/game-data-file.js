// What the hosted edition adds to "Save all to a file": the homebrew of this browser and the address of the rules data.
// The login of the address never goes into a file. A file can come from anybody, so an address in it is only an offer.

/** More text than this stays out. A browser cannot read a JSON file of any size. */
export const MAX_HOMEBREW_CHARS = 80 * 1024 * 1024;

const isBrewFile = file => typeof file?.name === "string" && typeof file.text === "string";

/** `browser` has the functions of hosted-source.js and data-files.js: currentChoice, cleanAddress, readBrews, brewIds, takeBrews. */
export function gameDataFile (browser) {
	const addressToSave = () => {
		const choice = browser.currentChoice();
		if (choice?.kind !== "url") return {};
		return {address: {url: choice.url, images: choice.images || null, login: Boolean(choice.login)}};
	};

	const homebrewToSave = async () => {
		const brews = await browser.readBrews();
		if (!brews.length) return {};
		const size = brews.reduce((sum, brew) => sum + brew.text.length, 0);
		if (size > MAX_HOMEBREW_CHARS) return {homebrewTooLarge: true};
		return {homebrew: brews.map(({name, text}) => ({name, text}))};
	};

	const addressToOffer = address => {
		if (browser.currentChoice() || typeof address?.url !== "string") return null;
		try {
			const images = typeof address.images === "string" ? browser.cleanAddress(address.images) : "";
			return {url: browser.cleanAddress(address.url), images, login: address.login === true};
		} catch {
			return null;
		}
	};

	return {
		readAddress: addressToSave,
		readHomebrew: homebrewToSave,
		read: async () => ({...addressToSave(), ...await homebrewToSave()}),

		/** A text that changes when a homebrew file comes or goes. Empty without homebrew. */
		brewMark: async () => (await browser.brewIds()).join(","),

		/**
		 * Add the homebrew of a file. Gives {added, failed, address, mustRestart}: the number of new files, the messages of
		 * the ones that did not work, the address that the user can take, and whether the open page still lacks the new files.
		 */
		async take (data) {
			const files = Array.isArray(data?.homebrew) ? data.homebrew.filter(isBrewFile) : [];
			const before = (await browser.brewIds()).length;
			const failed = files.length ? await browser.takeBrews(files) : [];
			const added = (await browser.brewIds()).length - before;
			return {added, failed, address: addressToOffer(data?.address), mustRestart: added > 0 && Boolean(browser.currentChoice())};
		},
	};
}
