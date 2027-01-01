// Renders 5etools "entries" (strings with {@tag} markup and typed entry objects) as React elements.
// Never uses innerHTML: all data (including homebrew) is rendered as text nodes.
import {DataImage} from "./DataImage.jsx";
import {Fragment, createContext, useContext, useEffect, useMemo, useRef, useState} from "react";
import {EntryRef, PageRef, SiteRef, inSite} from "./SiteRefs.jsx";
import {DieIcon} from "./ui.jsx";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {CriticalDamage} from "./CriticalDamage.jsx";
import {criticalDice} from "@shared/dice.js";
import {tagDisplayText, entKey, parseUid, stripTags} from "@shared/util.js";
import {FIVETOOLS_PAGES, diceExpr, safeHttpUrl, siteLink, tagEntry, tokenize} from "@shared/tags.js";
import {cellsOf, cutText, lineAt, readRollTable} from "@shared/roll-table.js";
import {nextTrail} from "../lib/ref-trail.js";
import {withNumbers} from "@shared/engine/text-numbers.js";
import {getClassFeature, getSubclassFeature, getEntity} from "@shared/engine/data-index.js";

const ENTITY_TAGS = {
	__proto__: null, spell: "spell", item: "item", feat: "feat", condition: "condition", status: "condition", race: "race", background: "background",
	optfeature: "optionalfeature", class: "class"
};
/** A text for the dice log. The rolls of an NPC with a name for the players do not have its real name (npc-names.js). */
const masked = (ctx, text) => (ctx?.mask ? cutText(ctx.mask(text), 80) : text);

/** Shift rolls with advantage, Ctrl with disadvantage. */
function modeOfKeys (e) {
	if (e.shiftKey) return "advantage";
	return e.ctrlKey ? "disadvantage" : "normal";
}

/** The last critical hit of an action with an attack roll: {critical, setCritical}. Without a scope, no text has a button for it. */
const Critical = createContext(null);

/** The damage of the hit in the texts: what stands before a saving throw. Null for an action without an attack roll. */
function damageOfHit (entries) {
	const text = JSON.stringify(entries ?? "");
	return text.includes("{@hit ") ? [...text.split("{@dc ")[0].matchAll(/\{@damage ([^}|]+)/g)].map(([, dice]) => dice) : null;
}

/** The texts of one action of a monster. After an attack roll with a 20, the damage of the hit has a button for the critical hit. */
export function ActionEntries ({entries, ctx}) {
	const [critical, setCritical] = useState(null); // the id of the roll
	const scope = useMemo(() => ({critical, setCritical, damage: damageOfHit(entries)}), [critical, entries]);
	return <Critical.Provider value={scope.damage ? scope : null}><Entries entries={entries} ctx={ctx} /></Critical.Provider>;
}

function CriticalTag ({dice, expression, ctx}) {
	const t = useT();
	const {roll, criticalRule} = useApp();
	const scope = useContext(Critical);
	if (!scope?.critical || !expression || !scope.damage.includes(dice)) return null;
	return <CriticalDamage key={scope.critical} rolls={[{dice: expression}]} rule={criticalRule} onRoll={() => roll({
		expression: criticalDice(expression, {rule: criticalRule}), label: masked(ctx, t("sheet.criticalOf", {name: ctx?.label || expression})), kind: "damage",
		secret: ctx?.secret,
	})} />;
}

function RollableTag ({text, expression, ctx, kind}) {
	const t = useT();
	const {roll} = useApp();
	const scope = useContext(Critical);
	if (!expression) return <span>{text}</span>;
	return <button type="button" className="rd__roller" title={t("entries.roll", {dice: expression})} onClick={async e => {
		e.stopPropagation();
		const entry = await roll({
			expression, label: masked(ctx, ctx?.label || text), kind, secret: ctx?.secret,
			mode: modeOfKeys(e)
		});
		if (kind === "attack" && entry) scope?.setCritical(entry.result.natural === 20 ? entry.id : null);
	}}>{text}</button>;
}

/** The number of the character for the formula before it: "= 14", or dice to roll. */
function SheetNumber ({number, ctx}) {
	const t = useT();
	const isRoll = /^\d+d\d+/.test(number);
	return <span className="rd__number" title={t("entries.sheetNumber")}>{/^[+-]/.test(number) ? "" : "= "}{isRoll
		? <RollableTag text={number} expression={number.replace(/\s/g, "")} ctx={ctx} kind="other" />
		: number}</span>;
}

function Tag ({tag, body, ctx}) {
	const t = useT();
	const {idx, setPopover, session} = useApp();
	const parts = body.split("|");
	const text = tagDisplayText(tag, body);
	switch (tag) {
		case "b": case "bold": return <b><RenderString str={body} ctx={ctx} /></b>;
		case "i": case "italic": return <i><RenderString str={body} ctx={ctx} /></i>;
		case "u": return <u><RenderString str={body} ctx={ctx} /></u>;
		case "s": case "strike": return <s><RenderString str={body} ctx={ctx} /></s>;
		case "sup": return <sup>{body}</sup>;
		case "sub": return <sub>{body}</sub>;
		case "code": case "kbd": return <code>{body}</code>;
		case "note": return <i className="rd__note"><RenderString str={body} ctx={ctx} /></i>;
		case "dice": case "damage": case "autodice": {
			const expr = diceExpr(parts[0]);
			return <>
				<RollableTag text={text} expression={expr} ctx={ctx} kind={tag === "damage" ? "damage" : "other"} />
				{tag === "damage" ? <CriticalTag dice={parts[0]} expression={expr} ctx={ctx} /> : null}
			</>;
		}
		case "hit": case "d20": {
			const n = Number(String(parts[0]).replace(/\s|\+/g, "").replace(/−/, "-"));
			const shown = parts[1] || (n >= 0 ? `+${n}` : String(n));
			return <RollableTag text={shown} expression={Number.isFinite(n) ? `1d20${n >= 0 ? "+" : ""}${n}` : null} ctx={ctx} kind="attack" />;
		}
		case "dc": return <span>{t("common.dc", {dc: parts[1] || parts[0]})}</span>;
		// A number of the character that "withNumbers" has put behind its formula.
		case "sheetNumber": return <SheetNumber number={body} ctx={ctx} />;
		case "chance": return <span>{parts[1] || t("entries.percent", {n: parts[0]})}</span>;
		case "recharge": return <span>{t("entries.recharge", {dice: `${parts[0] || 6}${parts[0] && parts[0] !== "6" ? "–6" : ""}`})}</span>;
		case "link": {
			const url = safeHttpUrl(parts[1]);
			return url ? <a href={url} target="_blank" rel="noopener noreferrer">{parts[0]}</a> : <span>{parts[0]}</span>;
		}
		case "filter": return <span>{parts[0]}</span>;
		case "classFeature": case "subclassFeature": {
			const f = tag === "classFeature" ? getClassFeature(idx, body) : getSubclassFeature(idx, body);
			return f
				? <EntryRef tag={tag} body={body}
					onOpen={() => setPopover({kind: "feature", entity: f, secret: ctx?.secret, about: ctx?.about})}>{text}</EntryRef>
				: <span>{text}</span>;
		}
		default: {
			const kind = ENTITY_TAGS[tag];
			if (kind && idx) {
				const {key} = tagEntry(tag, body);
				const ent = getEntity(idx, kind, key) || (kind === "item" ? idx.baseitems.get(key) : null);
				if (ent) return <EntryRef tag={tag} body={body} onOpen={() => setPopover({kind, entity: ent, secret: ctx?.secret})}>{text}</EntryRef>;
			}
			const page = kind === "spell" && ctx?.own ? null : FIVETOOLS_PAGES[tag];
			const base = session?.fivetoolsUrl;
			if (page && base) {
				const href = siteLink(base, page, tagEntry(tag, body));
				if (href) return <PageRef tag={tag} body={body} href={href}>{text}</PageRef>;
			}
			if (inSite(tag, body)) return <SiteRef tag={tag} body={body} name={text}>{text}</SiteRef>;
			return <span className={tag === "creature" ? "rd__creature" : undefined}>{text}</span>;
		}
	}
}

export function RenderString ({str, ctx}) {
	if (typeof str !== "string") return null;
	if (!str.includes("{@")) return str;
	return tokenize(str).map((tok, i) => {
		if (!tok.startsWith("{@")) return <Fragment key={i}>{tok}</Fragment>;
		const m = /^\{@(\w+)\s?([\s\S]*)\}$/.exec(tok);
		if (!m) return <Fragment key={i}>{tok}</Fragment>;
		return <Tag key={i} tag={m[1]} body={m[2]} ctx={ctx} />;
	});
}

function ImageEntry ({entry}) {
	const href = entry.href;
	if (href?.type === "internal" && typeof href.path === "string") {
		return <figure className="rd__image">
			<DataImage loading="lazy" path={href.path} alt={entry.title || ""} />
			{entry.title ? <figcaption>{entry.title}</figcaption> : null}
		</figure>;
	}
	return null;
}

function Cell ({cell, ctx}) {
	if (cell == null) return null;
	if (typeof cell === "string" || typeof cell === "number") return <RenderString str={String(cell)} ctx={ctx} />;
	if (cell.type === "cell") {
		if (cell.roll) return cell.roll.exact != null ? String(cell.roll.exact) : `${cell.roll.min}–${cell.roll.max}`;
		return <Entry entry={cell.entry} ctx={ctx} />;
	}
	if (cell.type === "bonus") return `${cell.value >= 0 ? "+" : ""}${cell.value}`;
	if (cell.type === "bonusSpeed") return cell.value ? `+${cell.value} ft.` : "—";
	if (cell.type === "dice") return (cell.toRoll || []).map(d => `${d.number}d${d.faces}`).join("+");
	return <Entry entry={cell} ctx={ctx} />;
}

/** What the log calls a roll on this table: its caption, or the text that it belongs to and the head of its second column. */
function tableName (table, ctx, t) {
	const head = stripTags(table.colLabels?.[1]);
	return masked(ctx, cutText(stripTags(table.caption) || [ctx?.label, head].filter(Boolean).join(": ") || t("dice.rollTable"), 80));
}

/** A table. With a die in the head of its first column, a click on the die rolls, and the line of the result gets a mark. */
function Table ({table, ctx}) {
	const t = useT();
	const {roll} = useApp();
	const rollTable = useMemo(() => readRollTable(table), [table]);
	const [last, setLast] = useState(null); // the last roll: {table, id, total, at}
	const hit = last?.table === table ? last : null; // the page can show another table in the same place
	const line = useRef(null);
	useEffect(() => {
		line.current?.scrollIntoView({block: "nearest"});
	}, [hit]);
	const name = rollTable ? tableName(table, ctx, t) : null;
	const onRoll = async e => {
		e.stopPropagation();
		const {expression, lines} = rollTable;
		const made = await roll({
			expression, label: name, kind: "other", secret: ctx?.secret,
			lines: lines.filter(Boolean).map(x => (ctx?.mask ? {...x, text: ctx.mask(x.text)} : x))
		});
		if (made) setLast({table, id: made.id, total: made.result.total, at: lineAt(lines, made.result.total)});
	};
	const head = (label, i) => (rollTable && i === 0
		? <button type="button" className="btn btn-xs rd__table-die" aria-label={t("dice.rollOn", {name, die: rollTable.die})}
			title={t("dice.rollOn", {name, die: rollTable.die})} onClick={onRoll}><DieIcon size={14} /> {rollTable.die}</button>
		: <RenderString str={String(label)} ctx={ctx} />);
	return <>
		<div className="rd__table-box">
			<table className="rd__table">
				{table.caption ? <caption><RenderString str={table.caption} ctx={ctx} /></caption> : null}
				{table.colLabels ? <thead><tr>{table.colLabels.map((l, i) => <th key={i}>{head(l, i)}</th>)}</tr></thead> : null}
				<tbody>{(table.rows || []).map((row, i) => <tr key={i} {...(hit?.at === i ? {ref: line, className: "rd__hit", "aria-current": "true"} : {})}>
					{cellsOf(row).map((c, j) => <td key={j}><Cell cell={c} ctx={ctx} /></td>)}
				</tr>)}</tbody>
			</table>
		</div>
		{rollTable ? <p className="only-heard" role="status">{hit
			? <span key={hit.id}>{t("dice.result", {total: hit.total, text: rollTable.lines[hit.at]?.text || ""})}</span>
			: null}</p> : null}
	</>;
}

/** The entries with the numbers of the character, when the text is about one. */
const numbered = (entries, ctx) => (ctx?.about ? withNumbers(entries, ctx.about) : entries);

/** The features around an entry that a reference has opened, from outside to inside. */
const Trail = createContext([]);

function NamedFeature ({feature, depth, ctx}) {
	const trail = nextTrail(useContext(Trail), feature);
	const entries = useMemo(() => numbered(feature.entries, ctx), [feature, ctx?.about]); // eslint-disable-line react-hooks/exhaustive-deps
	if (!trail) return <p>{feature.name}</p>;
	return <Trail.Provider value={trail}>
		<Entry entry={{type: "entries", name: feature.name, entries}} depth={Math.max(1, depth)} ctx={ctx} />
	</Trail.Provider>;
}

/** What separates a name from the text behind it. A name such as "Feat:" or "Ready?" needs no period. */
const afterName = name => (/[.:!?]$/.test(String(name)) ? " " : ". ");

export function Entry ({entry, depth = 0, ctx}) {
	const t = useT();
	const {idx} = useApp();
	if (entry == null) return null;
	if (typeof entry === "string") return <p><RenderString str={entry} ctx={ctx} /></p>;
	if (typeof entry === "number") return <p>{entry}</p>;
	const name = entry.name ? <RenderString str={entry.name} ctx={ctx} /> : null;
	switch (entry.type) {
		case "entries": case "section": case "variantSub": case "item": case "itemSub": case "itemSpell":
		case "homebrew": case "wrapper": case "flowBlock": case "flowchart": case "options": {
			const children = entry.entries || entry.items || [];
			if (entry.type === "item" && entry.entry) {
				return <p>
					{name ? <b className="rd__inline-title">{name}{afterName(entry.name)}</b> : null}
					<RenderString str={entry.entry} ctx={ctx} />
				</p>;
			}
			if (name && depth >= 1 && children.length && typeof children[0] === "string") {
				return <div className="rd__block">
					<p><b className="rd__inline-title">{name}{afterName(entry.name)}</b><RenderString str={children[0]} ctx={ctx} /></p>
					{children.slice(1).map((e, i) => <Entry key={i} entry={e} depth={depth + 1} ctx={ctx} />)}
				</div>;
			}
			return <div className="rd__block">
				{name ? (depth === 0 ? <h4 className="rd__h rd__h--1">{name}</h4> : <h5 className="rd__h rd__h--2">{name}</h5>) : null}
				{children.map((e, i) => <Entry key={i} entry={e} depth={depth + 1} ctx={ctx} />)}
			</div>;
		}
		case "inset": case "insetReadaloud": case "variant": case "variantInner":
			return <div className={`rd__inset${entry.type === "insetReadaloud" ? " rd__inset--readaloud" : ""}`}>
				{name ? <h5 className="rd__h rd__h--inset">{entry.type === "variant" ? t("entries.variant", {name}) : name}</h5> : null}
				{(entry.entries || []).map((e, i) => <Entry key={i} entry={e} depth={depth + 1} ctx={ctx} />)}
			</div>;
		case "quote":
			return <blockquote className="rd__quote">
				{(entry.entries || []).map((e, i) => <Entry key={i} entry={e} ctx={ctx} />)}
				{entry.by ? <footer>{"— "}{entry.by}{entry.from ? `, ${entry.from}` : ""}</footer> : null}
			</blockquote>;
		case "list": {
			const cls = `rd__list${String(entry.style || "").includes("no-bullets") || String(entry.style || "").includes("hang") ? " rd__list--plain" : ""}`;
			const item = it => (typeof it === "string" ? <RenderString str={it} ctx={ctx} /> : <Entry entry={it} depth={depth + 1} ctx={ctx} />);
			return <ul className={cls}>{(entry.items || []).map((it, i) => <li key={i}>{item(it)}</li>)}</ul>;
		}
		case "table":
			return <Table table={entry} ctx={ctx} />;
		case "tableGroup":
			return <>{(entry.tables || []).map((tb, i) => <Table key={i} table={tb} ctx={ctx} />)}</>;
		case "image":
			return <ImageEntry entry={entry} />;
		case "gallery":
			return <div className="rd__gallery">{(entry.images || []).slice(0, 4).map((im, i) => <ImageEntry key={i} entry={im} />)}</div>;
		case "refClassFeature": case "refSubclassFeature": {
			const f = entry.type === "refClassFeature" ? getClassFeature(idx, entry.classFeature) : getSubclassFeature(idx, entry.subclassFeature);
			if (!f) return null;
			return <NamedFeature feature={f} depth={depth} ctx={ctx} />;
		}
		case "refOptionalfeature": {
			const {key} = parseUid(entry.optionalfeature, "PHB");
			const f = idx?.optionalfeatures.get(key);
			if (!f) return <p>{tagDisplayText("optfeature", entry.optionalfeature)}</p>;
			return <NamedFeature feature={f} depth={depth} ctx={ctx} />;
		}
		case "abilityDc": case "abilityAttackMod": {
			const name = stripTags(entry.name);
			const abilities = (entry.attributes || []).join(t("entries.or"));
			const [title, formula] = entry.type === "abilityDc"
				? [t("entries.saveDc", {name}), t("entries.saveDc.is", {abilities})]
				: [t("entries.attackMod", {name}), t("entries.attackMod.is", {abilities})];
			return <p className="rd__ability-formula">
				<b>{title}</b> = {formula}
				{entry.value === undefined ? null : <>{" "}<SheetNumber number={String(entry.value)} /></>}
			</p>;
		}
		case "abilityGeneric":
			return <p className="rd__ability-formula">{name ? <b>{name} = </b> : null}<RenderString str={entry.text || ""} ctx={ctx} /></p>;
		case "inline": case "inlineBlock":
			return <span>{(entry.entries || []).map((e, i) => (typeof e === "string" ? <RenderString key={i} str={e} ctx={ctx} /> : <Entry key={i} entry={e}
				depth={depth} ctx={ctx} />))}</span>;
		case "link": {
			const url = entry.href?.type === "external" ? safeHttpUrl(entry.href.url) : null;
			return url ? <a href={url} target="_blank" rel="noopener noreferrer">{entry.text}</a> : <span>{entry.text}</span>;
		}
		case "hr":
			return <hr />;
		case "code":
			return <pre>{String(entry.preformatted || "")}</pre>;
		case "bonus": return <span>{entry.value >= 0 ? "+" : ""}{entry.value}</span>;
		case "bonusSpeed": return <span>+{t("common.feet", {n: entry.value})}</span>;
		case "dice": return <span>{(entry.toRoll || []).map(d => `${d.number}d${d.faces}`).join("+")}</span>;
		case "statblock": case "statblockInline":
			return <p><i>{entry.name || entry.tag || t("entries.statblock")}</i></p>;
		default:
			if (entry.entries) return <div className="rd__block">
				{name ? <h5 className="rd__h rd__h--2">{name}</h5> : null}
				{entry.entries.map((e, i) => <Entry key={i} entry={e} depth={depth + 1} ctx={ctx} />)}
			</div>;
			return null;
	}
}

/**
 * `ctx` is {label, secret, own, mask, about}: what a roll in this text is for, whether only the DM sees it, whether it is a text of
 * an NPC, and what changes the texts of its rolls. In a text of an NPC, a spell that the data does not have is a plain text,
 * and not a link to a page of 5etools without it. `about` comes from `aboutFeature`: the character whose numbers the text shows.
 */
export function Entries ({entries: raw, ctx}) {
	const about = ctx?.about;
	const entries = useMemo(() => numbered(raw, {about}), [raw, about]);
	if (!Array.isArray(entries)) return null;
	return <div className="rd">{entries.map((e, i) => <Entry key={i} entry={e} depth={0} ctx={ctx} />)}</div>;
}

export {entKey};
