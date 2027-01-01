// The page for a new character, and its field for the file of a character.

/**
 * Loads a file on the page for a new character. The roster has file fields too, and after a change of the address it can
 * still be there for a moment. So this waits for the page.
 * @param file What `setInputFiles` of Playwright takes.
 */
export async function chooseCharacterFile (page, file) {
	await page.getByRole("heading", {name: "Create a character"}).waitFor();
	await page.locator("input[type=file]").setInputFiles(file);
}
