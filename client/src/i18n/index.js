// Tiny i18n layer. Add a language by creating a dictionary file (see en.js) and registering it here.
import {createContext, useContext} from "react";
import en from "./en.js";

export const LANGUAGES = {en: {label: "English", dict: en}};
export const DEFAULT_LANG = "en";

let current = DEFAULT_LANG;

export function setLanguage (lang) {
	if (LANGUAGES[lang]) current = lang;
}

export function getLanguage () {
	return current;
}

/** Translate a key; {name} placeholders are replaced from params. Falls back to English, then the key. */
export function t (key, params) {
	const dict = LANGUAGES[current]?.dict || en;
	let s = dict[key] ?? en[key];
	if (s == null) return params?.fallback ?? key;
	if (typeof s === "function") return s(params || {});
	if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] != null ? String(params[k]) : m));
	return s;
}

const STORAGE_KEY = "ledger.lang";

/** Language to start with: the saved choice, else the browser's preference, else English. */
export function initialLanguage () {
	try {
		const saved = localStorage.getItem(STORAGE_KEY);
		if (saved && LANGUAGES[saved]) return saved;
	} catch { /* storage unavailable */ }
	for (const l of navigator.languages || []) {
		const base = String(l).toLowerCase().split("-")[0];
		if (LANGUAGES[base]) return base;
	}
	return DEFAULT_LANG;
}

export function saveLanguage (lang) {
	try {
		localStorage.setItem(STORAGE_KEY, lang);
	} catch { /* storage unavailable */ }
}

export const I18nContext = createContext({lang: DEFAULT_LANG, t, setLang: () => {}});

export function useLang () {
	const {lang, setLang} = useContext(I18nContext);
	return [lang, setLang];
}

export function useT () {
	return useContext(I18nContext).t;
}
