// Renders 5etools "entries" (strings with {@tag} markup and typed entry objects) as React elements.
// Never uses innerHTML: all data (including homebrew) is rendered as text nodes.
import {DataImage} from "./DataImage.jsx";
import {Fragment, createContext, useContext, useEffect, useMemo, useRef, useState} from "react";
import {DieIcon} from "./ui.jsx";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {tagDisplayText, entKey, parseUid, stripTags} from "@shared/util.js";
import {cellsOf, cutText, lineAt, readRollTable} from "@shared/roll-table.js";
import {nextTrail} from "../lib/ref-trail.js";
import {getClassFeature, getSubclassFeature, getEntity} from "@shared/engine/data-index.js";

const ENTITY_TAGS = {__proto__: null, spell: "spell", item: "item", feat: "feat", condition: "condition", status: "condition", race: "race", background: "background", optfeature: "optionalfeature", class: "class"};
const DEFAULT_SOURCE = {__proto__: null, spell: "PHB", item: "PHB", feat: "PHB", condition: "PHB", status: "PHB", race: "PHB", background: "PHB", optfeature: "PHB", class: "PHB", creature: "MM"};
export const FIVETOOLS_PAGES = {__proto__: null, spell: "spells.html", item: "items.html", creature: "bestiary.html", condition: "conditionsdiseases.html", status: "conditionsdiseases.html", disease: "conditionsdiseases.html", feat: "feats.html", race: "races.html", background: "backgrounds.html", class: "classes.html", optfeature: "optionalfeatures.html", variantrule: "variantrules.html", action: "actions.html", deity: "deities.html", language: "languages.html", sense: "senses.html", skill: "skills.html", itemMastery: "itemmastery.html"};

/** Split a string into text and tag tokens, handling nested tags. */
function tokenize (str) {
	const out = [];
	let depth = 0;
	let cur = "";
	for (let i = 0; i < str.length; ++i) {
		const ch = str[i];
		if (ch === "{" && str[i + 1] === "@") {
			if (depth === 0 && cur) {
				out.push(cur);
				cur = "";
			}
			depth++;
			cur += ch;
		} else if (ch === "}" && depth > 0) {
			cur += ch;
			depth--;
			if (depth === 0) {
				out.push(cur);
				cur = "";
			}
		} else cur += ch;
	}
	if (cur) out.push(cur);
	return out;
}

export function safeHttpUrl (u) {
	try {
		const url = new URL(u);
		return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
	} catch {
		return null;
	}
}

/** A text for the dice log. The rolls of an NPC with a name for the players do not have its real name (npc-names.js). */
const masked = (ctx, text) => (ctx?.mask ? cutText(ctx.mask(text), 80) : text);

function RollableTag ({text, expression, ctx, kind}) {
	const {roll} = useApp();
	if (!expression) return <span>{text}</span>;
	return <button type="button" className="rd__roller" title={`Roll ${expression}`} onClick={e => {
		e.stopPropagation();
		roll({expression, label: masked(ctx, ctx?.label || text), kind, secret: ctx?.secret, mode: e.shiftKey ? "advantage" : e.ctrlKey ? "disadvantage" : "normal"});
	}}>{text}</button>;
}

function diceExpr (s) {
	const cleaned = String(s).replace(/\s+/g, "").replace(/−/g, "-").replace(/×/g, "*");
	return /^[0-9d+\-]+$/.test(cleaned) && /d/.test(cleaned) ? cleaned : null;
}

function Tag ({tag, body, ctx}) {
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
			return <RollableTag text={text} expression={expr} ctx={ctx} kind={tag === "damage" ? "damage" : "other"} />;
		}
		case "hit": case "d20": {
			const n = Number(String(parts[0]).replace(/\s|\+/g, "").replace(/−/, "-"));
			const t = parts[1] || (n >= 0 ? `+${n}` : String(n));
			return <RollableTag text={t} expression={Number.isFinite(n) ? `1d20${n >= 0 ? "+" : ""}${n}` : null} ctx={ctx} kind="attack" />;
		}
		case "dc": return <span>DC {parts[1] || parts[0]}</span>;
		case "chance": return <span>{parts[1] || `${parts[0]} percent`}</span>;
		case "recharge": return <span>(Recharge {parts[0] || 6}{parts[0] && parts[0] !== "6" ? "–6" : ""})</span>;
		case "link": {
			const url = safeHttpUrl(parts[1]);
			return url ? <a href={url} target="_blank" rel="noopener noreferrer">{parts[0]}</a> : <span>{parts[0]}</span>;
		}
		case "filter": return <span>{parts[0]}</span>;
		case "classFeature": case "subclassFeature": {
			const f = tag === "classFeature" ? getClassFeature(idx, body) : getSubclassFeature(idx, body);
			return f ? <button type="button" className="rd__ref" onClick={() => setPopover({kind: "feature", entity: f, secret: ctx?.secret})}>{text}</button> : <span>{text}</span>;
		}
		default: {
			const kind = ENTITY_TAGS[tag];
			if (kind && idx) {
				const {key} = parseUid(body, DEFAULT_SOURCE[tag] || "PHB");
				const ent = getEntity(idx, kind, key) || (kind === "item" ? idx.baseitems.get(key) : null);
				if (ent) return <button type="button" className="rd__ref" onClick={e => {
					e.stopPropagation();
					setPopover({kind, entity: ent, secret: ctx?.secret});
				}}>{text}</button>;
			}
			const page = kind === "spell" && ctx?.own ? null : FIVETOOLS_PAGES[tag];
			const base = session?.fivetoolsUrl;
			if (page && base) {
				const {name, source} = parseUid(body, DEFAULT_SOURCE[tag] || "PHB");
				const href = safeHttpUrl(`${base.replace(/\/?$/, "/")}${page}#${encodeURIComponent(`${name}_${source}`.toLowerCase())}`);
				if (href) return <a href={href} target="_blank" rel="noopener noreferrer">{text}</a>;
			}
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
		return <figure className="rd__image"><DataImage loading="lazy" path={href.path} alt={entry.title || ""} />{entry.title ? <figcaption>{entry.title}</figcaption> : null}</figure>;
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
		const made = await roll({expression, label: name, kind: "other", secret: ctx?.secret, lines: lines.filter(Boolean).map(x => (ctx?.mask ? {...x, text: ctx.mask(x.text)} : x))});
		if (made) setLast({table, id: made.id, total: made.result.total, at: lineAt(lines, made.result.total)});
	};
	const head = (label, i) => (rollTable && i === 0
		? <button type="button" className="btn btn-xs rd__table-die" aria-label={t("dice.rollOn", {name, die: rollTable.die})} title={t("dice.rollOn", {name, die: rollTable.die})} onClick={onRoll}><DieIcon size={14} /> {rollTable.die}</button>
		: <RenderString str={String(label)} ctx={ctx} />);
	return <>
		<table className="rd__table">
			{table.caption ? <caption><RenderString str={table.caption} ctx={ctx} /></caption> : null}
			{table.colLabels ? <thead><tr>{table.colLabels.map((l, i) => <th key={i}>{head(l, i)}</th>)}</tr></thead> : null}
			<tbody>{(table.rows || []).map((row, i) => <tr key={i} {...(hit?.at === i ? {ref: line, className: "rd__hit", "aria-current": "true"} : {})}>{cellsOf(row).map((c, j) => <td key={j}><Cell cell={c} ctx={ctx} /></td>)}</tr>)}</tbody>
		</table>
		{rollTable ? <p className="only-heard" role="status">{hit ? <span key={hit.id}>{t("dice.result", {total: hit.total, text: rollTable.lines[hit.at]?.text || ""})}</span> : null}</p> : null}
	</>;
}

/** The features around an entry that a reference has opened, from outside to inside. */
const Trail = createContext([]);

function NamedFeature ({feature, depth, ctx}) {
	const trail = nextTrail(useContext(Trail), feature);
	if (!trail) return <p>{feature.name}</p>;
	return <Trail.Provider value={trail}><Entry entry={{type: "entries", name: feature.name, entries: feature.entries}} depth={Math.max(1, depth)} ctx={ctx} /></Trail.Provider>;
}

export function Entry ({entry, depth = 0, ctx}) {
	const {idx} = useApp();
	if (entry == null) return null;
	if (typeof entry === "string") return <p><RenderString str={entry} ctx={ctx} /></p>;
	if (typeof entry === "number") return <p>{entry}</p>;
	const name = entry.name ? <RenderString str={entry.name} ctx={ctx} /> : null;
	switch (entry.type) {
		case "entries": case "section": case "variantSub": case "item": case "itemSub": case "itemSpell": case "homebrew": case "wrapper": case "flowBlock": case "flowchart": case "options": {
			const children = entry.entries || entry.items || [];
			if (entry.type === "item" && entry.entry) {
				return <p>{name ? <b className="rd__inline-title">{name}{String(entry.name).endsWith(".") ? " " : ". "}</b> : null}<RenderString str={entry.entry} ctx={ctx} /></p>;
			}
			if (name && depth >= 1 && children.length && typeof children[0] === "string") {
				return <div className="rd__block">
					<p><b className="rd__inline-title">{name}{String(entry.name).endsWith(".") ? " " : ". "}</b><RenderString str={children[0]} ctx={ctx} /></p>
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
				{name ? <h5 className="rd__h rd__h--inset">{entry.type === "variant" ? "Variant: " : ""}{name}</h5> : null}
				{(entry.entries || []).map((e, i) => <Entry key={i} entry={e} depth={depth + 1} ctx={ctx} />)}
			</div>;
		case "quote":
			return <blockquote className="rd__quote">{(entry.entries || []).map((e, i) => <Entry key={i} entry={e} ctx={ctx} />)}{entry.by ? <footer>{"— "}{entry.by}{entry.from ? `, ${entry.from}` : ""}</footer> : null}</blockquote>;
		case "list": {
			const cls = `rd__list${String(entry.style || "").includes("no-bullets") || String(entry.style || "").includes("hang") ? " rd__list--plain" : ""}`;
			return <ul className={cls}>{(entry.items || []).map((it, i) => <li key={i}>{typeof it === "string" ? <RenderString str={it} ctx={ctx} /> : <Entry entry={it} depth={depth + 1} ctx={ctx} />}</li>)}</ul>;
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
		case "abilityDc":
			return <p className="rd__ability-formula"><b>{name} save DC</b> = 8 + your proficiency bonus + your {(entry.attributes || []).join(" or ")} modifier</p>;
		case "abilityAttackMod":
			return <p className="rd__ability-formula"><b>{name} attack modifier</b> = your proficiency bonus + your {(entry.attributes || []).join(" or ")} modifier</p>;
		case "abilityGeneric":
			return <p className="rd__ability-formula">{name ? <b>{name} = </b> : null}<RenderString str={entry.text || ""} ctx={ctx} /></p>;
		case "inline": case "inlineBlock":
			return <span>{(entry.entries || []).map((e, i) => (typeof e === "string" ? <RenderString key={i} str={e} ctx={ctx} /> : <Entry key={i} entry={e} depth={depth} ctx={ctx} />))}</span>;
		case "link": {
			const url = entry.href?.type === "external" ? safeHttpUrl(entry.href.url) : null;
			return url ? <a href={url} target="_blank" rel="noopener noreferrer">{entry.text}</a> : <span>{entry.text}</span>;
		}
		case "hr":
			return <hr />;
		case "code":
			return <pre>{String(entry.preformatted || "")}</pre>;
		case "bonus": return <span>{entry.value >= 0 ? "+" : ""}{entry.value}</span>;
		case "bonusSpeed": return <span>+{entry.value} ft.</span>;
		case "dice": return <span>{(entry.toRoll || []).map(d => `${d.number}d${d.faces}`).join("+")}</span>;
		case "statblock": case "statblockInline":
			return <p><i>{entry.name || entry.tag || "Statblock"}</i></p>;
		default:
			if (entry.entries) return <div className="rd__block">{name ? <h5 className="rd__h rd__h--2">{name}</h5> : null}{entry.entries.map((e, i) => <Entry key={i} entry={e} depth={depth + 1} ctx={ctx} />)}</div>;
			return null;
	}
}

/**
 * `ctx` is {label, secret, own, mask}: what a roll in this text is for, whether only the DM sees it, whether it is a text of
 * an NPC, and what changes the texts of its rolls. In a text of an NPC, a spell that the data does not have is a plain text,
 * and not a link to a page of 5etools without it.
 */
export function Entries ({entries, ctx}) {
	if (!Array.isArray(entries)) return null;
	return <div className="rd">{entries.map((e, i) => <Entry key={i} entry={e} depth={0} ctx={ctx} />)}</div>;
}

export {entKey};
