# Add a language

The interface text is in `client/src/i18n/`. English (`en.js`) is the reference. Game data, for example
spell descriptions, comes from 5etools and stays in the language of your data source.

## Steps

1. Copy `client/src/i18n/en.js` to a new file with the language code as name, for example `de.js`.
2. Translate the values. Do not change the keys.
3. Keep every placeholder in curly brackets, for example `{name}` or `{count}`. You can move a placeholder in the sentence.
4. Register the file in `client/src/i18n/index.js`:

   ```js
   import de from "./de.js";

   export const LANGUAGES = {
   	en: {label: "English", dict: en},
   	de: {label: "Deutsch", dict: de},
   };
   ```

5. Run `npm run test:unit`. The test fails if a key or a placeholder is missing.
6. Run `npm run dev` and check the pages in the browser. Long words can break narrow layouts.

## How the app selects the language

- Server edition: the **Account** page shows a language list when more than one language is registered. The app saves the choice in the browser.
- Static edition and hosted edition: there is no page for the choice.
- Without a saved choice, the app uses the first browser language that it supports. Otherwise it uses English.

## Rules for translators

- Use the official terms of the D&D edition in your language, if they exist. Examples: ability scores, saving throws, spell slots.
- Translate the meaning, not word for word.
- Missing keys fall back to English. A partial translation works, but the test reports it.
