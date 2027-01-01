// The Spells tab of the sheet. All boxes use one table template, so that their columns line up. The rules (level
// groups, origins of granted spells, spells to prepare) are in @shared/engine/spell-list.js.
import {Fragment, useMemo, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {FilterList, spellColumns, spellFilterDefs, spellRow} from "../FilterList.jsx";
import {SourceBadge, Modal, Hint} from "../ui.jsx";
import {EntityView} from "../EntityView.jsx";
import {bookTitle, spellLevelLabel, spellMaterial, spellTime, isConcentration, isRitual} from "../../lib/format.js";
import {CastDialog, useCast} from "./CastDialog.jsx";
import {RollBonus} from "../RollBonus.jsx";
import {castingText} from "./reason-text.js";
import {SpellPoints} from "./SpellPoints.jsx";
import {PactCounter, SlotCounter, slotLevels} from "./SpellSlots.jsx";
import {d20Expr} from "@shared/dice.js";
import {newState} from "@shared/character.js";
import {setConcentration} from "@shared/engine/concentration.js";
import {SPELL_CHIPS, castingTimes, passesChips, spellBoxes, preparableSpells} from "@shared/engine/spell-list.js";
import {togglePrepared} from "@shared/engine/decisions.js";

/**
 * The properties of a spell, each in its own fixed place: C concentration, R ritual, M material. C starts or ends the
 * concentration on this spell. R is a mark. The hint of M names the material, and a click opens the spell, because a
 * touch screen shows no hint.
 */
function SpellProps ({sp, concentrating, onConcentrate, onShow, t}) {
	const text = spellMaterial(sp);
	const material = text ? t("sheet.materialOf", {text}) : t("sheet.material");
	const empty = <span className="spell-prop spell-prop--none" aria-hidden="true" />;
	return <span className="spell-props">
		{isConcentration(sp)
			? <Hint text={t(concentrating ? "sheet.concentrationStop" : "sheet.concentrationStart")}>
				<button type="button" className={`spell-prop spell-prop--c${concentrating ? " on" : ""}`} aria-pressed={concentrating}
					aria-label={t("sheet.concentrateOn", {name: sp.name})} onClick={onConcentrate}>C</button>
			</Hint>
			: empty}
		{isRitual(sp)
			? <Hint text={t("sheet.ritual")}><span className="spell-prop spell-prop--r" role="img" aria-label={t("sheet.ritual")}>R</span></Hint>
			: empty}
		{sp.components?.m
			? <Hint text={material}>
				<button type="button" className="spell-prop spell-prop--m" aria-haspopup="dialog" aria-label={`${sp.name}: ${material}`}
					onClick={onShow}>M</button>
			</Hint>
			: empty}
	</span>;
}

/** "Action", "Bonus action", "Reaction" or a short longer time. The title has the full text with its condition. */
function CastingTime ({sp, t, idx}) {
	return <span className="cast" title={spellTime(sp, idx)}>
		{castingTimes(sp).map((c, i) => <Fragment key={i}>
			{i ? ` ${t("sheet.time.or")} ` : null}
			<span className={`cast__time cast__time--${c.type}`}>{t(`sheet.time.${c.type}`, {n: c.number, unit: c.unit})}</span>
		</Fragment>)}
	</span>;
}

function usageText (t, usage) {
	let {id} = usage;
	if (id === "charge" && usage.count !== 1) id = "charges";
	if (id === "resource" && !usage.resource) id = "points";
	return t(`sheet.use.${id}`, usage);
}

/** Where a granted spell comes from, and how the character uses it. */
function SpellOrigin ({row, t}) {
	const notes = [...row.usage.map(u => usageText(t, u)), ...(row.castLevel ? [t("sheet.castAt", {level: row.castLevel})] : [])].join(", ");
	const kind = row.from.type ? t(`sheet.fromType.${row.from.type}`) : "";
	// The spellbook of a wizard has no name of its own.
	const name = row.from.name || kind;
	return <span className="spell-from" data-origin={row.from.type} title={`${row.from.name && kind ? `${kind}: ` : ""}${name} · ${notes}`}>
		<b className="spell-from__name">{name}</b> · <span className="spell-from__use">{notes}</span>
	</span>;
}

/**
 * The attack roll of a spell, and the numbers that the head of the box does not give: another spellcasting
 * ability has another save DC and spell attack. A spell with an unknown ability has no numbers.
 */
function SpellNumbers ({sp, row, roll, modeOf, mods, t}) {
	const attack = Boolean(sp.spellAttack?.length) && row.attack != null;
	const save = Boolean(sp.savingThrow?.length) && row.differs && row.dc != null;
	if (!attack && !save) return null;
	return <span className={`spell-nums${row.differs ? " spell-nums--differs" : ""}`}>
		{attack ? <button type="button" className="btn btn-xs" aria-label={t("sheet.spellAttackRoll", {name: sp.name})}
			onClick={e => roll({
				expression: d20Expr(row.attackDice ?? row.attack), label: `${sp.name} (spell attack)`, kind: "attack", tags: ["spellAttack"], mode: modeOf(e)
			})}><RollBonus value={row.attackDice ?? row.attack} mods={mods} tags={["spellAttack"]} /></button> : null}
		{save ? <span className="spell-nums__dc">{t("sheet.dcShort", {dc: row.dc})}</span> : null}
		{row.differs ? <span className="spell-nums__ability">{row.ability.toUpperCase()}</span> : null}
	</span>;
}

/**
 * One table with the level groups of a box. `show` says which of the optional columns the tab needs. It is the
 * same for every box, so that all tables have the same columns.
 */
function SpellTable ({groups, block = null, show, concentration, onShow, onConcentrate, onCast, roll, modeOf, mods, t, idx}) {
	if (!groups.length) return null;
	const columns = [
		...(show.cast ? [{id: "cast", label: t("cast.column")}] : []),
		{id: "name", label: t("sheet.spellName")},
		{id: "time", label: t("sheet.spellTimeCol")},
		{id: "props", label: t("sheet.spellProps")},
		...(show.roll ? [{id: "roll", label: t("sheet.spellRoll")}] : []),
		...(show.from ? [{id: "from", label: t("sheet.spellFrom")}] : []),
		{id: "source", label: t("filter.source")},
	];
	return <table className={`table spell-table${show.cast ? " spell-table--cast" : ""}`}>
		<colgroup>{columns.map(c => <col key={c.id} className={`spell-col-${c.id}`} />)}</colgroup>
		<thead><tr>{columns.map(c => <th key={c.id} className={`col-${c.id}`}>{c.label}</th>)}</tr></thead>
		{groups.map(g => <tbody key={g.level}>
			<tr className="spell-table__group">
				<th colSpan={columns.length} scope="rowgroup">{g.level ? spellLevelLabel(g.level) : t("sheet.cantrips")}</th>
			</tr>
			{g.rows.map(row => {
				const sp = idx.spells.get(row.key);
				return <tr key={row.id} data-spell={row.key} className={`spell-table__row${concentration === row.key ? " spell-table__on" : ""}`}>
					{show.cast ? <td className="col-cast">
						<button type="button" className="btn btn-xs spell-cast" aria-haspopup="dialog" aria-label={t("cast.title", {spell: sp.name})}
							onClick={() => onCast(row, block)}>{t("cast.button")}</button>
					</td> : null}
					<td className="col-name spell-table__name">
						<div className="spell-cell"><button type="button" className="rd__ref" onClick={() => onShow(sp)}>{sp.name}</button></div>
					</td>
					<td className="col-time"><CastingTime sp={sp} t={t} idx={idx} /></td>
					<td className="col-props">
						<SpellProps sp={sp} concentrating={concentration === row.key} onConcentrate={() => onConcentrate(row.key)}
							onShow={() => onShow(sp)} t={t} />
					</td>
					{show.roll ? <td className="col-roll"><SpellNumbers sp={sp} row={row} roll={roll} modeOf={modeOf} mods={mods} t={t} /></td> : null}
					{show.from ? <td className="col-from">{row.from ? <SpellOrigin row={row} t={t} /> : null}</td> : null}
					<td className="col-source"><SourceBadge source={sp.source} /></td>
				</tr>;
			})}
		</tbody>)}
	</table>;
}

/** Spells that the character has by the rules, but that the data does not have. The list says why. */
function MissingSpells ({spells, t}) {
	if (!spells.length) return null;
	const blocked = [...new Set(spells.filter(s => s.blocked).map(s => s.source))];
	return <div className="panel spell-box" data-testid="missing-spells">
		<div className="panel__head"><h3 className="panel__title">{t("sheet.missingSpells")}</h3></div>
		<div className="panel__body">
			<p className="small muted">
				{t("sheet.missingSpellsHint")}
				{blocked.length ? ` ${t("sheet.missingSpellsBlocked", {sources: blocked.join(", ")})}` : ""}
			</p>
			<ul className="list-plain">{spells.map(s => <li key={`${s.key}|${s.from.name}`}>
				<span className="grow"><b>{s.name}</b> <span className="small"><SpellOrigin row={s} t={t} /></span></span>
				<SourceBadge source={s.source} />
			</li>)}</ul>
		</div>
	</div>;
}

/**
 * All spells that a caster could prepare after the next long rest, with a switch for each one. The switches work at
 * any time: the dialog only names the rule. `onToggle` and `editHref` are null on a sheet that the viewer cannot
 * edit.
 */
function SpellbookDialog ({book, editHref, onToggle, onClose, t, idx}) {
	const {setPopover} = useApp();
	const editable = Boolean(onToggle);
	// What was prepared when the list opened, to say when more than one spell was replaced.
	const [first] = useState(() => book.value);
	const replaced = first.filter(key => !book.value.includes(key)).length;
	const full = book.count >= book.limit;
	const rows = useMemo(() => book.rows.map(entry => {
		const sp = idx.spells.get(entry.key);
		const status = [...(entry.prepared ? ["prepared"] : []), ...(entry.always != null ? ["always"] : [])];
		const row = spellRow(sp, entry.key, {values: {status: status.length ? status : ["open"]}});
		return {...row, marks: status.length ? <span className="spellbook__marks">
			{entry.always != null ? <span className="pill pill--always" title={entry.always}>{t("sheet.alwaysPrepared")}</span> : null}
			{entry.prepared && !editable ? <span className="pill pill--ok">{t("sheet.prepared")}</span> : null}
		</span> : null, prepared: entry.prepared, always: entry.always != null};
	}), [book, idx, t, editable]);
	const filters = useMemo(() => {
		const options = [["prepared", t("sheet.prepared")], ["always", t("sheet.alwaysPrepared")], ["open", t("sheet.notPrepared")]]
			.filter(([value]) => rows.some(r => r.values.status.includes(value))).map(([value, label]) => ({value, label}));
		return [...(options.length ? [{id: "status", label: t("sheet.preparedStatus"), options}] : []), ...spellFilterDefs(rows, t)];
	}, [rows, t]);
	return <Modal title={bookTitle(book, t)} named onClose={onClose} variant="picker">
		<div className="picker__limits spellbook__head">
			<p>{t(editable ? "sheet.spellbookSwitches" : "sheet.spellbookHint")}{editHref ? <> <a href={editHref}>{t("sheet.spellbookEdit")}</a></> : null}</p>
			{book.rule === "one" ? <p className="spellbook__one">{t("sheet.spellbookOne")}</p> : null}
			{editable && book.rule === "one" && replaced > 1
				? <p className="alert alert-warning spellbook__replaced" role="alert">{t("sheet.spellbookReplaced", {n: replaced})}</p>
				: null}
			<p className="small muted">
				<b className="spellbook__count" role="status">{t("sheet.spellbookCount", {count: book.count, limit: book.limit})}</b>
				{editable && full
					? ` · ${t("sheet.spellbookFull")}`
					: ""} · {book.fromBook ? t("sheet.spellbookFromBook") : t("sheet.spellbookUpTo", {level: spellLevelLabel(book.maxLevel)})}
			</p>
		</div>
		<FilterList kind="spell" rows={rows} columns={spellColumns(t)} filters={filters} initialSort="level"
			emptyText={rows.length ? undefined : t("sheet.spellbookEmpty")}
			onShow={r => setPopover(r.entity)}
			renderDetail={r => <EntityView kind="spell" entity={r.entity.entity} />}
			action={editable ? {
				label: r => t(r.prepared ? "sheet.preparedOn" : "sheet.prepare"),
				active: r => r.prepared,
				disabled: r => !r.prepared && full,
				hidden: r => r.always,
				onClick: r => onToggle(r.key),
			} : undefined} />
	</Modal>;
}

export function SpellsTab ({char, sheet, result, setState, update, policy, roll, attacks, modeOf, canCast, t, idx, editHref}) {
	const {setPopover} = useApp();
	const [openBook, setOpenBook] = useState(null);
	const [chips, setChips] = useState(() => new Set());
	const casting = useCast({char, sheet, idx, setState});
	const sc = sheet.spellcasting;
	const st = char.state || newState();
	const {boxes, other} = useMemo(() => spellBoxes(result, idx), [result, idx]);
	const books = useMemo(() => result.sheet.spellcasting.classes.map(b => preparableSpells(result, idx, b.classKey)).filter(Boolean), [result, idx]);
	const rows = [...boxes.flatMap(b => b.groups), ...(other?.groups || [])].flatMap(g => g.rows);
	const table = {
		show: {
			cast: canCast,
			roll: rows.some(r => {
				const sp = idx.spells.get(r.key);
				return (sp.spellAttack?.length && r.attack != null) || (sp.savingThrow?.length && r.differs);
			}),
			from: rows.some(r => r.from),
		},
		mods: sheet.rollMods,
		concentration: st.concentration,
		onShow: sp => setPopover({kind: "spell", entity: sp}),
		onConcentrate: key => setState(s => {
			setConcentration(s, s.concentration === key ? null : key);
		}),
		onCast: casting.open,
		roll, modeOf, t, idx,
	};
	if (!sc.classes.length && !other && !sc.missing.length) return <p className="muted">{t("builder.spellsNone")}</p>;
	// Only the filters that keep some of the spells and drop others.
	const offered = SPELL_CHIPS.filter(c => {
		const passes = rows.filter(r => passesChips(idx.spells.get(r.key), new Set([c]))).length;
		return chips.has(c) || (passes > 0 && passes < rows.length);
	});
	const narrow = groups => (chips.size
		? groups.map(g => ({...g, rows: g.rows.filter(r => passesChips(idx.spells.get(r.key), chips))})).filter(g => g.rows.length)
		: groups);
	const shownBoxes = boxes.map(b => ({...b, groups: narrow(b.groups)}));
	const shownOther = other ? narrow(other.groups) : [];
	const nothing = chips.size > 0 && !shownOther.length && !shownBoxes.some(b => b.groups.length);
	const book = books.find(b => b.classKey === openBook);
	const inForm = castingText(sheet.form, t);
	return <div className="spells-tab">
		{inForm ? <p className="alert alert-info" role="note">{inForm}</p> : null}
		{st.concentration ? <div className="alert alert-info concentration-banner" data-testid="concentration-banner" role="status">
			<span className="grow">{t("sheet.concentratingOn")} <b>{idx.spells.get(st.concentration)?.name || st.concentration}</b></span>
			<button type="button" className="btn btn-xs" onClick={() => setState(s => {
				setConcentration(s, null);
			})}>{t("sheet.concentrationEnd")}</button>
		</div> : null}
		{books.length ? <div className="row wrap spellbook-bar">
			{books.map(b => <button key={b.classKey} type="button" className="btn" aria-haspopup="dialog" title={t("sheet.spellbookHelp")}
				onClick={() => setOpenBook(b.classKey)}>{bookTitle(b, t)}</button>)}
		</div> : null}
		{casting.cast ? <CastDialog key={casting.cast.open} cast={casting.cast} char={char} sheet={sheet} idx={idx} setState={setState} roll={roll}
			attacks={attacks} modeOf={modeOf} onDone={casting.finish} onClose={casting.close} /> : null}
		{book ? <SpellbookDialog key={book.classKey} book={book} editHref={editHref} onToggle={update ? key => {
			const next = togglePrepared(char, idx, book, key, {sourcePolicy: policy});
			if (next) update(next.char);
		} : null} onClose={() => setOpenBook(null)} t={t} idx={idx} /> : null}
		<p className="small muted">{t("sheet.spellLegend")}{table.show.from ? ` ${t("sheet.spellLegendFrom")}` : ""}</p>
		{sc.points ? <SpellPoints casting={sc} state={st} setState={setState} /> : slotLevels(sc).length ? <div className="panel">
			<div className="panel__head"><h3 className="panel__title">{t("sheet.slots")}</h3></div>
			<div className="panel__body"><ul className="list-plain">
				{slotLevels(sc).map(level => <li key={level}>
					<span className="grow">{spellLevelLabel(level)}</span>
					<SlotCounter casting={sc} level={level} state={st} setState={setState} />
				</li>)}
			</ul></div>
		</div> : null}
		{sc.pact ? <div className="panel">
			<div className="panel__body row">
				<span className="grow">{t("sheet.pactSlots", {level: sc.pact.level})}</span>
				<PactCounter casting={sc} state={st} setState={setState} />
			</div>
		</div> : null}
		{offered.length ? <div className="chips spell-chips" role="group" aria-label={t("sheet.spellChips")}>
			{offered.map(c => <button key={c} type="button" className={`chip${chips.has(c) ? " on" : ""}`} aria-pressed={chips.has(c)}
				onClick={() => setChips(before => {
					const next = new Set(before);
					if (!next.delete(c)) next.add(c);
					return next;
				})}>{t(`sheet.chip.${c}`)}</button>)}
			{chips.size ? <button type="button" className="btn btn-xs" onClick={() => setChips(new Set())}>{t("sheet.chip.clear")}</button> : null}
		</div> : null}
		{nothing ? <p className="alert alert-info" role="status">{t("sheet.chip.empty")}</p> : null}
		{shownBoxes.map(({block: b, groups}) => <div key={b.classKey} className="panel spell-box">
			<div className="panel__head"><h3 className="panel__title">{b.className}</h3>
				{b.ability ? <span className="small">
					{t("sheet.spellDc")}{" "}
					<b>{b.dc}</b> · {t("sheet.spellAttack")}{" "}
					<button className="rollable"
						onClick={e => roll({
							expression: d20Expr(b.attackDice ?? b.attack), label: `${b.className} spell attack`, kind: "attack", tags: ["spellAttack"],
							mode: modeOf(e)
						})}><b>
							<RollBonus value={b.attackDice ?? b.attack} mods={sheet.rollMods} tags={["spellAttack"]} />
						</b></button> · {b.ability.toUpperCase()}
				</span> : null}
			</div>
			<div className="panel__body">
				<SpellTable groups={groups} block={b} {...table} />
				{b.spellbook.length ? <p className="small muted">{t("pool.spellbook", {cls: b.className})}: {b.spellbook.length}</p> : null}
			</div>
		</div>)}
		{shownOther.length ? <div className="panel spell-box">
			<div className="panel__head"><h3 className="panel__title">{t("sheet.otherSpells")}</h3></div>
			<div className="panel__body">
				<SpellTable groups={shownOther} {...table} />
			</div>
		</div> : null}
		<MissingSpells spells={sc.missing} t={t} />
	</div>;
}
