// Character sheet with play mode (HP, slots, resources, conditions, rests) and dice rolling.
import {useCallback, useEffect, useRef, useState} from "react";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {useCharacter} from "../lib/character.js";
import {newCharacterId} from "../lib/new-character.js";
import {NoticeLine} from "../components/NoticeLine.jsx";
import {BlockedParts} from "../components/sources/BlockedParts.jsx";
import {SaveConflicts} from "../components/SaveConflicts.jsx";
import {useMissedEvents, usePartyEvents} from "../lib/live.js";
import {usePartyFight} from "../lib/party-fight.js";
import {useOwnTurns} from "../lib/own-turns.js";
import {isGated} from "../components/party/Levels.jsx";
import {PageWait} from "../components/ui.jsx";
import {SpellsTab} from "../components/sheet/SpellsTab.jsx";
import {NotAppliedBanner} from "../components/sources/Findings.jsx";
import {DetailsEditor} from "../components/DetailsEditor.jsx";
import {JournalTab} from "../components/sheet/Journal.jsx";
import {FavoritesProvider} from "../components/sheet/Favorites.jsx";
import {ActionsPanel} from "../components/sheet/ActionsPanel.jsx";
import {newState} from "@shared/character.js";
import {useNarrow} from "../lib/narrow.js";
import {AbilityCards, SheetTabs, TabPanel} from "../components/sheet/SheetTop.jsx";
import {ConcentrationCheck} from "../components/sheet/ConcentrationCheck.jsx";
import {RestDialog} from "../components/sheet/RestDialog.jsx";
import {FightLine} from "../components/sheet/FightLine.jsx";
import {OnYou} from "../components/sheet/OnYou.jsx";
import {durationsFor} from "@shared/engine/duration-of.js";
import {replaceState, samePlayState} from "@shared/engine/rest.js";
import {keepTimers} from "@shared/engine/timers.js";
import {currentHp} from "../lib/hp-input.js";
import {CompanionsTab, WildShapePanel} from "../components/sheet/lazy-parts.js";
import {MoneyPanel} from "../components/Coins.jsx";
import {SheetHead} from "../components/sheet/SheetHead.jsx";
import {RollModeBar} from "../components/sheet/RollModeBar.jsx";
import {PartySignalBanner, RestUndoBanner} from "../components/sheet/SheetBanners.jsx";
import {SheetVitals} from "../components/sheet/Vitals.jsx";
import {SkillsPanel} from "../components/sheet/SkillsPanel.jsx";
import {SourcesProvider} from "../components/sheet/SourceName.jsx";
import {ResourcesPanel} from "../components/sheet/ResourcesPanel.jsx";
import {FeaturesTab} from "../components/sheet/FeaturesTab.jsx";
import {InventoryTab} from "../components/sheet/InventoryTab.jsx";
import {SettingsTab} from "../components/sheet/SettingsTab.jsx";
import {useCritical} from "../components/CriticalDamage.jsx";
import {attackRolls, sheetRolls} from "../components/sheet/sheet-rolls.js";
import {usePartySignal} from "../components/sheet/party-signal.js";
import {useRestUndo} from "../components/sheet/rest-undo.js";

function withState (char, fn) {
	const state = structuredClone(char.state || newState());
	fn(state);
	return {...char, state};
}

/** The character after a change, with the time for what is new on it. `sheet` has the values from before the change. */
function withTimers (before, after, {sheet, idx}) {
	if (!after.state || after.state === before.state) return after;
	const durations = durationsFor({effects: after.effects, states: sheet.states, spells: idx.spells});
	return withState(after, state => keepTimers(before.state || newState(), state, durations));
}

/** The tab "Details" of a viewer who cannot change them. */
function DetailsText ({details}) {
	const t = useT();
	return <div className="panel panel__body">
		{Object.entries(details || {}).map(([k, v]) => (v ? <p key={k}><b>{t(`details.${k}`)}:</b> {v}</p> : null))}
	</div>;
}

/** Tells the dice who rolls, and for which party, while the sheet of this character is open. */
function useSheetRollTarget (C) {
	const {setRollTarget} = useApp();
	const criticalRule = C.policy.variants?.critical || null;
	useEffect(() => {
		if (!C.doc) return undefined;
		setRollTarget({
			partyId: C.doc.partyId || null,
			partyName: C.party?.name,
			dm: C.party?.role === "dm",
			characterId: C.doc.access === "owner" ? C.doc.id : null,
			characterName: C.doc.data.name,
			criticalRule,
		});
		return () => setRollTarget(null);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- the document is a new object after each change
	}, [C.doc?.id, C.doc?.partyId, C.party?.name, C.party?.role, C.doc?.data?.name, criticalRule, setRollTarget]);
}

export function SheetPage ({id}) {
	const t = useT();
	const {idx, roll: rollDice, pushRoll, toast} = useApp();
	const C = useCharacter(id);
	useEffect(() => newCharacterId.done(id), [id]);
	const narrow = useNarrow();
	const [chosenTab, setTab] = useState("main");
	const [restKind, setRestKind] = useState(null); // "short" or "long" while the dialog of a rest is open
	const [restUndo, setRestUndo] = useRestUndo(id);
	// Advantage/disadvantage without modifier keys (touch screens); Shift and Ctrl (Cmd on a Mac) still work with a mouse.
	const [rollMode, setRollMode] = useState("normal");
	const [ignoreConditions, setIgnoreConditions] = useState(false); // for the next roll only

	// A change after a roll of the server needs the character of that moment, not the one of the click.
	const latest = useRef(null);
	latest.current = C.char;
	// A change of the whole character that can wait for a roll. The read-only views do not get it.
	const updateChar = C.update;
	const facts = useRef(null);
	facts.current = {sheet: C.result?.sheet, idx};
	const change = useCallback(fn => {
		latest.current = withTimers(latest.current, fn(latest.current), facts.current);
		updateChar(latest.current);
	}, [updateChar]);
	const {critical, rolled} = useCritical();

	useSheetRollTarget(C);

	const ownPartyId = C.readOnly ? null : C.doc?.partyId || null;
	const fight = usePartyFight(ownPartyId);
	const setState = fn => {
		if (!C.canEditState) return;
		latest.current = withTimers(latest.current, withState(latest.current, fn), facts.current);
		C.update(latest.current, {kind: "state"});
	};
	const turns = useOwnTurns({
		id, init: fight.init, inParty: Boolean(ownPartyId), state: C.char?.state, setState: C.result && C.canEditState && !C.readOnly ? setState : null,
	});
	const partySignal = usePartySignal(id, C.party);
	const connected = usePartyEvents(C.doc?.partyId, {
		signal: partySignal.receive,
		party: e => {
			if (e.gone) toast(t("table.gone", {party: e.gone}));
			if (!e.deleted) C.reloadParty();
		},
		roll: e => pushRoll(e, C.doc.partyId),
		character: e => {
			if (e.id === id) C.changedTo(e.version);
		},
	});
	// The sheet knows its party only after the first answer. What the DM changes before that has no event here.
	useMissedEvents(connected, C.reload);

	if (C.error || !C.char || !C.result) return <PageWait error={C.error} retry={C.reload} />;
	const {char} = C;
	// In a Wild Shape form, the page shows the values of the form. A rest and the build need the own ones.
	const {shown: result} = C;
	const sheet = result.sheet;
	const readOnly = C.readOnly;
	const update = next => !readOnly && C.update(withTimers(char, next, {sheet, idx}));
	const onRolled = () => setIgnoreConditions(false);
	const {roll, modeOf, rollSkill} = sheetRolls({sheet, t, rollDice, rollMode, ignoreConditions, onRolled});
	const ownChange = readOnly ? null : change;
	const attacks = attackRolls({roll, modeOf, change: ownChange, critical, rolled, t, rule: sheet.criticalRule});
	const st = char.state || newState();
	const playChar = {...char, state: st}; // for the parts that need the play state also before the first change

	const cur = currentHp(st, sheet.hp.max);
	const {rests} = C.policy.variants || {};
	const {leveling} = C;
	const {signal} = partySignal;
	// A signal of the DM lights the button up as well, as long as the player did not answer it.
	const levelUp = !readOnly && (leveling.ready || (signal?.kind === "level" && !isGated(leveling.rule)));
	const cards = <AbilityCards sheet={sheet} roll={roll} modeOf={modeOf} scoreChange={st.scoreChange} setState={C.canEditState ? setState : null} />;
	const ownTabs = readOnly ? [] : ["journal", "settings"];
	const tabs = ["main", ...(narrow ? ["skills"] : []), "spells", "features", "inventory", "companions", "details", ...ownTabs];
	// A wide window has the skills beside the tabs, so it has no tab for them.
	const tab = tabs.includes(chosenTab) ? chosenTab : "main";
	const hp = st.wildShape?.pool ? {cur: st.wildShape.hp, max: st.wildShape.hpMax} : {cur, max: sheet.hp.max, temp: st.hp.temp};
	const sources = {policy: C.policy, inParty: Boolean(C.party)};
	const ownUpdate = readOnly ? null : update;
	const playState = C.canEditState ? setState : null;
	const undoRest = () => {
		setState(s => replaceState(s, restUndo.before));
		setRestUndo(null);
	};
	const takeRest = after => {
		setState(s => replaceState(s, after));
		setRestUndo({kind: restKind, before: st, after, at: Date.now()});
		if (signal?.kind === restKind) partySignal.dismiss();
		setRestKind(null);
	};
	const mainTab = () => <>
		<WildShapePanel char={playChar} result={result} setState={setState} roll={opts => roll({tags: [opts.kind], ...opts})} modeOf={modeOf}
			canEditState={C.canEditState} sources={sources} />
		<ActionsPanel char={playChar} sheet={sheet} features={result.features} attacks={attacks} update={ownUpdate} change={ownChange} setState={setState}
			canEditState={C.canEditState} turn={readOnly ? null : turns} roll={roll} modeOf={modeOf} idx={idx} />
		<ResourcesPanel char={char} sheet={sheet} setState={setState} features={result.features} idx={idx} />
	</>;
	const tabContent = () => {
		switch (tab) {
			case "skills": return <SkillsPanel sheet={sheet} rollSkill={rollSkill} roll={roll} modeOf={modeOf} />;
			case "main": return mainTab();
			case "spells": return <SpellsTab char={char} sheet={sheet} result={result} setState={setState} update={ownUpdate} policy={C.policy} roll={roll}
				attacks={attacks} modeOf={modeOf} canCast={C.canEditState} t={t} idx={idx} editHref={readOnly ? null : `#/c/${id}/build/spells`} />;
			case "features": return <FeaturesTab char={char} idx={idx} result={result} setState={playState} />;
			case "inventory": return <>
				<MoneyPanel char={char} update={update} readOnly={readOnly} />
				<InventoryTab char={char} sheet={sheet} update={update} change={ownChange} setState={setState} canEditState={C.canEditState}
					readOnly={readOnly} canAdd={C.canAddItems} idx={idx} policy={C.policy} roll={roll} modeOf={modeOf} />
			</>;
			case "companions": return <CompanionsTab char={playChar} result={C.result} update={update} setState={setState} roll={roll} modeOf={modeOf}
				readOnly={readOnly} canEditState={C.canEditState} sources={sources} />;
			case "details": return readOnly ? <DetailsText details={char.details} /> : <DetailsEditor id={id} char={char} update={update} result={C.result} />;
			case "journal": return <JournalTab char={char} update={update} />;
			case "settings": return <SettingsTab char={char} sheet={C.result.sheet} inParty={Boolean(C.doc?.partyId)} update={update} idx={idx} />;
			default: return null;
		}
	};
	return <FavoritesProvider char={char} change={ownChange}><SourcesProvider char={playChar} sheet={sheet} features={result.features} idx={idx}><div>
		<SheetHead id={id} C={C} shownSheet={sheet} idx={idx} setState={setState} update={update} portraitSize={narrow ? 56 : 92}
			levelUp={levelUp} onRest={setRestKind} />
		<RollModeBar mode={rollMode} onMode={setRollMode} conditions={sheet.rollMods.some(m => m.source === "condition")}
			ignoreConditions={ignoreConditions} onIgnoreConditions={setIgnoreConditions} />
		<SaveConflicts C={C} />
		<BlockedParts key={`blocked-${id}`} id={id} char={char} party={C.party} />
		{readOnly ? null : <NotAppliedBanner key={id} id={id} warnings={result.warnings} />}
		{signal && !readOnly
			? <PartySignalBanner key={signal.id} id={id} signal={signal} rests={rests} onDismiss={partySignal.dismiss} onRest={setRestKind} />
			: null}
		{C.canEditState && restUndo && samePlayState(st, restUndo.after)
			? <RestUndoBanner key={`rest-${restUndo.at}`} rest={restUndo} onClose={() => setRestUndo(null)} onUndo={undoRest} />
			: null}
		{restKind && C.canEditState
			? <RestDialog kind={restKind} rests={rests} char={playChar} sheet={C.result.sheet} idx={idx} policy={C.policy} roll={roll}
				onClose={() => setRestKind(null)} onTake={takeRest} />
			: null}
		{result.pending && !readOnly
			? <NoticeLine key={`pending-${id}`} id={`pending.${id}`} mark={`level ${sheet.totalLevel}`} testId="pending-decisions"
				text={t(result.pending > 1 ? "sheet.pendingBanner" : "sheet.pendingBannerOne", {n: result.pending})}
				action={<a className="btn btn-xs" href={`#/c/${id}/build/review`}>{t("sheet.finish")}</a>} />
			: null}
		<SheetVitals char={char} st={st} cur={cur} sheet={sheet} setState={setState} canEdit={C.canEditState} roll={roll} modeOf={modeOf}
			onShortRest={() => setRestKind("short")} idx={idx} policy={C.policy} />
		<OnYou char={playChar} sheet={sheet} idx={idx} policy={C.policy} update={ownUpdate} setState={playState} onNextTurn={turns.count} />
		<ConcentrationCheck char={playChar} sheet={sheet} features={result.features} setState={setState} roll={roll} modeOf={modeOf} idx={idx}
			canEdit={C.canEditState} />
		<div className="sheet-grid">
			{narrow ? cards : <SkillsPanel sheet={sheet} rollSkill={rollSkill} roll={roll} modeOf={modeOf}>{cards}</SkillsPanel>}
			<div>
				<SheetTabs tabs={tabs} tab={tab} onTab={setTab} narrow={narrow} ac={sheet.ac.value} hp={hp} />
				<TabPanel tab={tab}>{tabContent()}</TabPanel>
			</div>
		</div>
		{ownPartyId ? <FightLine partyId={ownPartyId} characterId={id} fight={fight} /> : null}
	</div></SourcesProvider></FavoritesProvider>;
}
