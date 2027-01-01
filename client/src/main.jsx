import "./lib/test-page.js";
import {StrictMode, useMemo, useState} from "react";
import {createRoot} from "react-dom/client";
import {AppProvider} from "./lib/app.jsx";
import {I18nContext, t, setLanguage, initialLanguage, saveLanguage} from "./i18n/index.js";
import {DEMO, IN_SITE, STATIC} from "./lib/edition.js";
import {markDmScreen} from "./lib/dm-screen.js";
import {startKeeping} from "./lib/keep-data.js";
import {startStateCopy} from "./lib/state-copy.js";
import {App} from "./App.jsx";
import {loadRest} from "./lib/parts.jsx";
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

if (STATIC && !DEMO) startKeeping();
if (IN_SITE) startStateCopy();
markDmScreen();

createRoot(document.getElementById("root")).render(
	<StrictMode>
		<Root />
	</StrictMode>,
);

window.addEventListener("load", loadRest);

// Service worker: installable app + offline app shell. Only in production builds and secure contexts.
// On a page of a 5etools site, the service worker of that site is in charge. The hosted edition has a worker of its own
// (client/hosted-sw.js), and it can lie in any folder.
if (!IN_SITE && "serviceWorker" in navigator && import.meta.env.PROD && window.isSecureContext) {
	// A browser can wait with its own look for a new worker.
	window.addEventListener("load", () => navigator.serviceWorker.register(STATIC ? "sw.js" : "/sw.js")
		.then(r => STATIC && r.active && r.update())
		.catch(() => {}));
}
