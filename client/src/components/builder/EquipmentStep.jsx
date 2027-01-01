// The builder step "Equipment": the starting equipment of class and background, and the shop.
import {useEffect, useMemo, useRef, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {sourceText} from "../../lib/source-text.js";
import {equipmentLines, equipmentMissing, grantChoices, replaceStartingEquipment, toolPicks, itemRefName,
	humanizeEquipmentType, mergeReloadSizes} from "@shared/engine/equipment.js";
import {getAnyItem} from "@shared/engine/data-index.js";
import {entKey} from "@shared/util.js";
import {ShopPanel} from "./Shop.jsx";
import {ItemPickButton, PackagePickButton} from "./ListPickWindow.jsx";

// A grant with more items than this opens the large window in place of a list of the browser.
const LIST_THRESHOLD = 12;

/**
 * The options that show, as {grant, key}, where the player must name an item and did not. `own` has the tools that the
 * player chose before (see `toolPicks`).
 */
function emptyPicks (idx, source, sel, own, policy) {
	return equipmentLines(source).flatMap(line => {
		const oi = line.options.length === 1 ? 0 : (sel.lines[line.id] ?? 0);
		return (line.options[oi]?.grants || []).map((grant, gi) => ({grant, key: `${line.id}:${oi}:${gi}`}));
	}).filter(({grant, key}) => grant.equipmentTypes && !(sel.picks[key] ?? own[key]?.item) && grantChoices(idx, sel.ruleset, grant, policy).length);
}

/** One thing that an option gives. Where the data allows several items, the player picks one. */
function GrantRow ({grant: g, itemKey: k, sel, setSel, own, step, empty, policy}) {
	const t = useT();
	const {idx} = useApp();
	if (g.gold) return <li>{t("builder.goldOnly", {gp: g.gold / 100})}</li>;
	if (g.special) return <li>{g.special}</li>;
	const count = g.qty > 1 ? `${g.qty}× ` : "";
	if (own[k]?.fixed) {
		return <li>{count}{itemRefName(idx, own[k].item)} <span className="small muted">({t("builder.ownTool", {step: t(`builder.step.${step}`)})})</span></li>;
	}
	const choices = grantChoices(idx, sel.ruleset, g, policy);
	const entries = mergeReloadSizes(idx, choices);
	// An item group picks its first item by default. A type waits for the player.
	const picked = sel.picks[k] ?? own[k]?.item ?? (g.equipmentTypes ? "" : choices[0]);
	const choose = key => setSel({...sel, picks: {...sel.picks, [k]: key}});
	const list = label => <ItemSelects entries={entries} picked={picked} choose={choose} label={label} ruleset={sel.ruleset}
		empty={g.equipmentTypes ? `${t("builder.pickItem")} (${label})${choices.length ? "" : ` – ${t("builder.noItemOfType")}`}` : null} />;
	if (g.equipmentTypes) {
		const type = g.equipmentTypes.map(x => t(`equip.type.${x}`, {fallback: humanizeEquipmentType(x)})).join(t("builder.orItem"));
		const isOpen = empty.some(e => e.key === k);
		return <li data-open={isOpen ? "true" : undefined}>
			{count}
			{list(type)}
			{isOpen ? <> <span className="tag tag-open">{t("choice.openTag")}</span></> : null}
		</li>;
	}
	// An item group such as "Druidic Focus".
	if (choices.length) return <li>{count}{itemRefName(idx, g.ref)}: {list(itemRefName(idx, g.ref))}</li>;
	return <li>{count}{itemRefName(idx, g.ref)}</li>;
}

/**
 * The list of items for one grant. A long one opens in the large window. A weapon that the data has once for each reload number stands in it once, and a
 * second list beside it has the numbers. `empty` is the text of the entry for "nothing picked", or null.
 */
function ItemSelects ({entries, picked, choose, label, ruleset, empty}) {
	const t = useT();
	const {idx} = useApp();
	const current = entries.find(e => e.sizes.some(s => s.key === picked));
	// The entry of a picked weapon has the key of the picked size, so a change of the size keeps it.
	const valueOf = entry => (entry === current ? picked : entry.sizes[0].key);
	// Two books can have an item of the same name. Then the list says the book.
	const names = entries.map(e => e.name);
	const textOf = (entry, n) => (names.indexOf(names[n]) === names.lastIndexOf(names[n])
		? names[n] : `${names[n]} (${sourceText(idx, getAnyItem(idx, entry.sizes[0].key).source)})`);
	const currentText = current ? textOf(current, entries.indexOf(current)) : t("builder.pickItem");
	return <>
		{entries.length > LIST_THRESHOLD
			? <ItemPickButton entries={entries} picked={picked} ruleset={ruleset} text={currentText} label={label}
				onPick={choose} />
			: <select aria-label={label} value={picked} onChange={e => choose(e.target.value)}>
				{empty === null ? null : <option value="">{empty}</option>}
				{entries.map((entry, n) => <option key={entry.sizes[0].key} value={valueOf(entry)}>{textOf(entry, n)}</option>)}
			</select>}
		{current?.sizes.length > 1 ? <>
			{" "}<select aria-label={t("builder.reloadOf", {name: current.name})} value={picked} onChange={e => choose(e.target.value)}>
				{current.sizes.map(s => <option key={s.key} value={s.key}>{t("builder.reloadSize", {n: s.reload})}</option>)}
			</select>
		</> : null}
	</>;
}

function EquipmentLines ({source, sel, setSel, label, own, step, empty, policy}) {
	const t = useT();
	const lines = equipmentLines(source);
	if (!lines.length) return null;
	const chooseOption = (line, i) => setSel({...sel, lines: {...sel.lines, [line.id]: i}});
	return <div className="panel"><div className="panel__head"><h3 className="panel__title">{t("builder.equipmentFrom", {name: label})}</h3></div>
		<div className="panel__body">{lines.map(line => {
			const oi = line.options.length === 1 ? 0 : (sel.lines[line.id] ?? 0);
			return <div key={line.id} className="mb">
				{line.options.length > 1 ? <div className="chips mb">
					{line.options.map((o, i) => <button key={i} type="button" className={`chip${oi === i ? " on" : ""}`} onClick={() => chooseOption(line, i)}>
						{t("builder.option", {label: o.label || i + 1})}
					</button>)}
				</div> : null}
				{line.options.map((o, i) => (oi === i ? <ul key={i} className="rd__list">
					{o.grants.map((g, gi) => <GrantRow key={gi} grant={g} itemKey={`${line.id}:${i}:${gi}`} sel={sel} setSel={setSel} own={own} step={step}
						empty={empty} policy={policy} />)}
				</ul> : null))}
			</div>;
		})}</div>
	</div>;
}

/** The picks and lines of one source for `replaceStartingEquipment`. */
function withDefaults (source, sel, own) {
	// The tools of the character stand in the fields already, so they count without a click.
	const itemsOf = all => Object.fromEntries(Object.entries(own).filter(([, p]) => all || p.fixed).map(([k, p]) => [k, p.item]));
	// Lines with several options use option A unless the player picked another one.
	const lines = Object.fromEntries(equipmentLines(source).map(l => [l.id, sel.lines[l.id] ?? 0]));
	return {picks: {...itemsOf(true), ...sel.picks, ...itemsOf(false)}, lines};
}

/** 2014 custom background: "the equipment package from any background". The list is empty for the others. */
function packagesFor (chosenBg, idx, allowed) {
	if (!chosenBg?._custom || chosenBg.startingEquipment) return [];
	const found = [...idx.backgrounds.values()].filter(b => b.startingEquipment && !b._custom && allowed.includes(b));
	return found.sort((a, b) => a.name.localeCompare(b.name));
}

/** "The equipment package from any background": a list, or the large window when the data has many. */
function PackageField ({packages, picked, onPick}) {
	const t = useT();
	const {idx} = useApp();
	const label = t("choice.backgroundEquipment");
	const options = packages.map(b => ({value: entKey(b.name, b.source), label: b.name, source: b.source}));
	const nameOf = o => `${o.label} (${sourceText(idx, o.source)})`;
	const current = options.find(o => o.value === picked);
	if (options.length > LIST_THRESHOLD) {
		return <div className="field">
			<span className="small muted">{label}</span>
			<PackagePickButton options={options} picked={picked} label={label} text={current ? nameOf(current) : "—"} onPick={onPick} />
		</div>;
	}
	return <div className="field" style={{maxWidth: 420}}>
		<label htmlFor="eq-pkg">{label}</label>
		<select id="eq-pkg" value={picked} onChange={e => onPick(e.target.value)}>
			<option value="">{"—"}</option>
			{options.map(o => <option key={o.value} value={o.value}>{nameOf(o)}</option>)}
		</select>
	</div>;
}

export function EquipmentStep ({ctx}) {
	const t = useT();
	const {idx, toast} = useApp();
	const {char, update, result} = ctx;
	const cls = idx.classes.get(char.levels?.[0]?.class);
	const chosenBg = idx.backgrounds.get(char.background?.key);
	const [pkgFrom, setPkgFrom] = useState("");
	const packages = useMemo(() => packagesFor(chosenBg, idx, ctx.opts.backgrounds), [chosenBg, idx, ctx.opts]);
	const bg = packages.length ? idx.backgrounds.get(pkgFrom) : chosenBg;
	const [selCls, setSelCls] = useState({lines: {}, picks: {}, ruleset: char.ruleset});
	const [selBg, setSelBg] = useState({lines: {}, picks: {}, ruleset: char.ruleset});
	const ownCls = toolPicks(idx, char.ruleset, cls?.startingEquipment, result.choices, "class");
	const ownBg = toolPicks(idx, char.ruleset, bg?.startingEquipment, result.choices, "background");
	const missing = equipmentMissing(char, idx);
	const emptyCls = missing ? emptyPicks(idx, cls?.startingEquipment, selCls, ownCls, ctx.policy) : [];
	const emptyBg = missing ? emptyPicks(idx, bg?.startingEquipment, selBg, ownBg, ctx.policy) : [];
	const add = () => {
		const parts = [[cls, selCls, ownCls], [bg, selBg, ownBg]].filter(([source]) => source?.startingEquipment)
			.map(([source, sel, own]) => [source.startingEquipment, withDefaults(source.startingEquipment, sel, own)]);
		const out = replaceStartingEquipment(char, idx, parts);
		if (out.error) return toast(t("builder.equipmentSpent"), "error");
		update(out.char);
		toast(t("builder.equipmentApplied"), "success");
	};
	// Until the equipment is there, the bar of the page has the button for it.
	const latest = useRef(null);
	latest.current = add;
	const {onMark} = ctx;
	const isOpen = emptyCls.length + emptyBg.length > 0;
	useEffect(() => {
		if (!missing) return undefined;
		onMark({equipment: true, open: isOpen, select: () => latest.current()});
		return () => onMark(null);
	}, [onMark, missing, isOpen]);
	return <>
		<p className="small muted">{t("builder.inventoryHint")}</p>
		{packages.length ? <PackageField packages={packages} picked={pkgFrom} onPick={setPkgFrom} /> : null}
		{cls?.startingEquipment
			? <EquipmentLines source={cls.startingEquipment} sel={selCls} setSel={setSelCls} label={cls.name} own={ownCls} step="class"
				empty={emptyCls} policy={ctx.policy} />
			: null}
		{bg?.startingEquipment
			? <EquipmentLines source={bg.startingEquipment} sel={selBg} setSel={setSelBg} label={bg.name} own={ownBg} step="background"
				empty={emptyBg} policy={ctx.policy} />
			: null}
		{missing ? <p className="small"><span className="tag tag-open">{t("choice.openTag")}</span> {t("builder.equipmentNotAdded")}</p> : null}
		<div className="row" data-open={missing ? "true" : "false"}>
			{missing
				? null
				: <button type="button" className="btn" onClick={add}>{t(char.startingGear ? "builder.equipmentReplace" : "builder.applyEquipment")}</button>}
			<span className="muted small" data-testid="equipment-count">{t("builder.itemCount", {n: (char.inventory || []).length})}</span>
		</div>
		{ctx.canShop ? <div className="mt"><ShopPanel char={char} update={update} policy={ctx.policy} /></div> : null}
	</>;
}
