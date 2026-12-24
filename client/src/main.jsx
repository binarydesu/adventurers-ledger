import {StrictMode, useMemo, useState} from "react";
import {createRoot} from "react-dom/client";
import {AppProvider} from "./lib/app.jsx";
import {I18nContext, t, setLanguage, initialLanguage, saveLanguage} from "./i18n/index.js";
import {STATIC} from "./lib/edition.js";
import {App} from "./App.jsx";
import {ErrorBoundary} from "./components/ErrorBoundary.jsx";
import "./styles.css";

function Root () {
	const [lang, setLangState] = useState(() => {
		const l = initialLanguage();
		setLanguage(l);
		document.documentElement.lang = l;
		return l;
	});
	const value = useMemo(() => ({
		lang,
		// A new function per language makes every translated component render again.
		t: (key, params) => t(key, params),
		setLang: next => {
			setLanguage(next);
			saveLanguage(next);
			document.documentElement.lang = next;
			setLangState(next);
		},
	}), [lang]);
	return <I18nContext.Provider value={value}>
		<ErrorBoundary>
			<AppProvider>
				<App />
			</AppProvider>
		</ErrorBoundary>
	</I18nContext.Provider>;
}

createRoot(document.getElementById("root")).render(
	<StrictMode>
		<Root />
	</StrictMode>,
);

// Service worker: installable app + offline app shell. Only in production builds and secure contexts.
// In the static edition, the service worker of the 5etools site is in charge. The hosted edition has none.
if (!STATIC && "serviceWorker" in navigator && import.meta.env.PROD && window.isSecureContext) {
	window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
