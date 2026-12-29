// The linter finds errors, not questions of style. It runs with `npm run lint` and in the CI. CONTRIBUTING.md has the style.
import js from "@eslint/js";
import hooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default [
	{ignores: ["**/dist*/**", "release/**", "runtime/**", "test-results/**", "playwright-report/**", "storage*/**", ".claude/**", "client/src/foundry/plutonium-macro.js"]},
	js.configs.recommended,
	{
		files: ["**/*.{js,jsx,mjs}"],
		languageOptions: {
			ecmaVersion: "latest",
			sourceType: "module",
			parserOptions: {ecmaFeatures: {jsx: true}},
			globals: {...globals.browser, ...globals.node, ...globals.serviceworker, __BUILD__: "readonly"},
		},
		rules: {
			// Texts from other people are checked for control characters on purpose.
			"no-control-regex": "off",
			"no-unused-vars": ["error", {args: "after-used", argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true, caughtErrors: "none"}],
		},
	},
	{
		// Only the client has hooks. In other code, a name such as "useCount" is a plain function.
		files: ["client/src/**/*.{js,jsx}"],
		plugins: {"react-hooks": hooks},
		rules: {"react-hooks/rules-of-hooks": "error", "react-hooks/exhaustive-deps": "error"},
	},
	{
		// eslint-suppressions.json has the functions that were longer before. This list only gets shorter.
		files: ["client/src/**", "server/**", "shared/**", "scripts/**"],
		rules: {"max-lines-per-function": ["error", {max: 150, skipBlankLines: true, skipComments: true}]},
	},
	{
		// The same list has the lines that were longer before. A file of texts or drawings has no limit.
		files: ["client/src/**", "server/**", "shared/**", "scripts/**"],
		ignores: ["client/src/i18n/*.js", "client/src/lib/{avatar,crest}-art.js"],
		rules: {"max-len": ["error", {code: 160, tabWidth: 4, ignoreUrls: true, ignoreRegExpLiterals: true}]},
	},
	{
		// A global of the 5etools site.
		files: ["test/static/**"],
		languageOptions: {globals: {StorageUtil: "readonly"}},
	},
];
