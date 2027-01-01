// The parts of the pages that the 5etools site gives to the Ledger on its page: the filter of the lists and the texts of the
// entries. The other editions have `own.jsx` in place of this file, with the same exports. When the site lacks a part, for
// example in another version of 5etools, the page has the part of the Ledger itself.
import {useEffect, useLayoutEffect, useRef, useState} from "react";
import {createSiteFilter, hasSiteFilter, hasSiteText, linkOf, rollOf, sameChoice, siteText} from "@source";
import {getEntity} from "@shared/engine/data-index.js";
import {diceExpr} from "@shared/tags.js";
import {RULESETS} from "@shared/engine/rules-version.js";
import {useOwnFilter} from "../components/ListFilter.jsx";
import {Spinner} from "../components/ui.jsx";
import {useApp} from "../lib/app.jsx";
import {rollModeOfKeys} from "../lib/roll-keys.js";
import {useT} from "../i18n/index.js";

const entryOf = row => row.entity?.entity || row.entry || null;

/** An element that the site made, in a box of the page. */
function SiteElement ({element, className}) {
	const box = useRef(null);
	useLayoutEffect(() => {
		box.current.replaceChildren(element);
	}, [element]);
	return <div ref={box} className={`site-part ${className}`} />;
}

/** Make the filter of the site, in the state that the filter of the Ledger has now. `preset` is the choice of the preset. */
async function takeOver (own, {kind, rows, ruleset}) {
	const hasRules = own.groups.some(group => group.id === "rules");
	const site = await createSiteFilter({kind, rows, entryOf, versions: hasRules ? {all: RULESETS, start: ruleset} : null});
	try {
		if (own.presetState) site.set(own.presetState);
		const preset = own.presetState && site.now().active;
		site.set(own.state);
		site.draw();
		return {...site, preset};
	} catch (error) {
		site.close();
		throw error;
	}
}

/** The button of a filter, with the number of groups or values that are active. */
function OpenButton ({count, loading, onClick}) {
	const t = useT();
	const label = count ? `${t("filter.open")} (${count})` : t("filter.open");
	return <button type="button" className={`btn flist__filterbtn${count ? " active" : ""}`} aria-haspopup="dialog" disabled={loading} onClick={onClick}>
		{loading ? <Spinner label={label} /> : label}
	</button>;
}

/** The filter of the site in place of the one of the Ledger. `now` is what it lets through, see site-filter.js. */
function inPlaceOf (own, site, now, button) {
	const count = Object.keys(now.active).length + (now.rules ? 1 : 0);
	const atStart = sameChoice(now.rules || {}, own.startState.rules || {});
	return {
		...own, view: now, rules: now.rules, picked: Object.keys(now.active).length + (atStart ? 0 : 1),
		// The ranges above the list stay with the filter of the Ledger.
		passes: row => now.passes(row) && own.passesRanges(row),
		atPreset: Boolean(site.preset) && sameChoice(now.active, site.preset), atAll: !count,
		toStart: () => site.set(own.startState), toPreset: () => site.set(own.presetState), toAll: () => site.set(), toAllRules: site.allRules,
		button: () => button(count), summary: <SiteElement element={site.summary} className="flist__pills" />,
	};
}

/**
 * The filter of the site for a list. Until the first click on "Filter", the filter of the Ledger does the work, because the
 * one of the site needs all entries of its page first.
 */
function useSiteFilter (own, options) {
	const [site, setSite] = useState(null);
	const [now, setNow] = useState(null);
	const [step, setStep] = useState("own"); // "own", "loading", "site" or "failed"
	const made = useRef(null);
	const gone = useRef(false);
	useEffect(() => {
		gone.current = false;
		return () => {
			gone.current = true;
			made.current?.close();
			made.current = null;
		};
	}, []);
	const {rows} = options;
	useEffect(() => site?.add(rows), [site, rows]);

	const open = async () => {
		if (site) return void site.show();
		setStep("loading");
		try {
			const next = await takeOver(own, options);
			if (gone.current) return void next.close();
			made.current = next;
			next.listen(() => setNow(next.now()));
			setNow(next.now());
			setSite(next);
			setStep("site");
			next.show();
		} catch {
			if (!gone.current) setStep("failed");
		}
	};
	const button = count => <OpenButton count={count} loading={step === "loading"} onClick={open} />;
	if (step === "failed") return {...own, button: shown => own.button(shown, {startsOpen: true})};
	if (site) return inPlaceOf(own, site, now, button);
	return {...own, button: () => (own.hasGroups ? button(own.count) : null)};
}

/** See `useOwnFilter` for the interface. */
export function useListFilter (options) {
	const own = useOwnFilter(options);
	const site = useSiteFilter(own, options);
	// The scripts of the site can run after the first list shows.
	return hasSiteFilter(options.kind) ? site : own;
}

/** The entry as the page of the site shows it. A roll goes to the dice log of the party, and a link opens the window of the Ledger. */
function SiteText ({element, name, secret}) {
	const {idx, roll, setPopover} = useApp();
	const onClick = e => {
		const dice = rollOf(e.target);
		const link = linkOf(e.target);
		const entity = link && getEntity(idx, link.kind, `${link.name}|${link.source}`);
		if (dice && diceExpr(dice.expression)) roll({expression: dice.expression, kind: dice.kind, label: name, secret, mode: rollModeOfKeys(e) ?? "normal"});
		else if (entity) {
			link.leave(e);
			setPopover({kind: link.kind, entity, secret});
		} else return;
		e.preventDefault();
		e.stopPropagation();
	};
	return <div onClickCapture={onClick}><SiteElement element={element} className="site-text" /></div>;
}

/**
 * The text of an entry of the rules data, as the site shows it. `more` stands below it. An entry that a player made, a text
 * with the numbers of a character (`about`) and an entry that the site does not have show `children`.
 */
export function EntryText ({kind, entity, secret, about, more, children}) {
	const {idx} = useApp();
	const fromData = !about && hasSiteText(kind) && getEntity(idx, kind, `${entity.name}|${entity.source}`.toLowerCase()) === entity;
	const [found, setFound] = useState({entity: null, element: null});
	useEffect(() => {
		if (!fromData) return undefined;
		let over = false;
		siteText(kind, entity).then(element => over || setFound({entity, element}));
		return () => {
			over = true;
		};
	}, [fromData, kind, entity]);
	if (!fromData || (found.entity === entity && !found.element)) return children;
	return <>
		{found.entity === entity ? <SiteText element={found.element} name={entity.name} secret={secret} /> : null}
		{more}
	</>;
}

/** Whether a window of the site, such as its filter, has the keyboard. */
export const otherWindowOpen = () => Boolean(globalThis.UiUtil?.isAnyModalOpen?.());
