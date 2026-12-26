// Statblock-style display of 5etools entities (spell, item, feat, species, background, class, ...).
import {DataImage} from "./DataImage.jsx";
import {useMemo, useState} from "react";
import {Entries, RenderString, FIVETOOLS_PAGES, safeHttpUrl} from "./Entries.jsx";
import {useT} from "../i18n/index.js";
import {Modal, SourceBadge} from "./ui.jsx";
import {useApp} from "../lib/app.jsx";
import {spellLevelSchool, spellTime, spellRange, spellComponents, spellDuration, itemTypeLine, damageType} from "../lib/format.js";
import {speedText} from "../lib/speed.js";
import {picturesFor} from "../lib/pictures.js";
import {stripTags} from "@shared/util.js";

/** These entries live from their picture, so it is large. An item, a feat or a spell has a small one. */
const LARGE = new Set(["race", "subrace", "class", "subclass", "background"]);

/** The picture of an entry. A click shows it in full size, and small pictures below it change it. */
export function EntityImage ({kind, entity, size}) {
	const t = useT();
	const {idx} = useApp();
	const [at, setAt] = useState(0);
	const [failed, setFailed] = useState(() => new Set());
	const [full, setFull] = useState(false);
	const found = useMemo(() => picturesFor(idx, kind, entity), [idx, kind, entity]);
	const paths = found.paths.filter(p => !failed.has(p));
	if (!paths.length) return null;
	const path = paths[Math.min(at, paths.length - 1)];
	const fail = p => setFailed(old => new Set(old).add(p));
	const label = t("picture.open", {name: entity.name});
	const large = !size && LARGE.has(kind);
	const many = large && paths.length > 1;
	return <figure className={`picture picture--${size || (large ? "large" : "small")}${many ? " picture--many" : ""}`}>
		<button type="button" className="plain-btn picture__open" aria-label={label} title={label} onClick={() => setFull(true)}><DataImage loading="lazy" path={path} onError={() => fail(path)} /></button>
		{many ? <span className="picture__more">{paths.map((p, i) => <button key={p} type="button" className="plain-btn" aria-pressed={p === path} aria-label={t("picture.number", {n: i + 1})} onClick={() => setAt(i)}><DataImage loading="lazy" path={p} onError={() => fail(p)} /></button>)}</span> : null}
		{large && found.of ? <figcaption className="small muted">{t("picture.of", {name: found.of.name, source: found.of.source})}</figcaption> : null}
		{full ? <Modal title={entity.name} variant="picture" onClose={() => setFull(false)}><DataImage path={path} /></Modal> : null}
	</figure>;
}

function prereqText (prereqs) {
	if (!Array.isArray(prereqs) || !prereqs.length) return null;
	return prereqs.map(p => {
		const parts = [];
		if (p.level) parts.push(`Level ${typeof p.level === "number" ? p.level : p.level.level}${p.level.class ? ` ${p.level.class.name}` : ""}`);
		if (p.ability) parts.push(p.ability.map(a => Object.entries(a).map(([k, v]) => `${k.toUpperCase()} ${v}+`).join(" and ")).join(" or "));
		if (p.race) parts.push(p.race.map(r => r.name + (r.subrace ? ` (${r.subrace})` : "")).join(" or "));
		if (p.spellcasting || p.spellcasting2020) parts.push("Spellcasting feature");
		if (p.proficiency) parts.push(p.proficiency.map(pr => Object.entries(pr).map(([k, v]) => `${v} ${k} proficiency`).join(", ")).join(" or "));
		if (p.feat) parts.push(p.feat.map(f => stripTags(`{@feat ${f}}`)).join(", "));
		if (p.background) parts.push(p.background.map(b => b.name).join(" or "));
		if (p.other) parts.push(stripTags(p.other));
		if (p.otherSummary?.entry) parts.push(stripTags(p.otherSummary.entry));
		if (p.spell) parts.push(p.spell.map(s => (typeof s === "string" ? stripTags(`{@spell ${s.split("#")[0]}}`) : s.entrySummary || s.entry || "spell")).join(", "));
		if (p.pact) parts.push(`Pact of the ${p.pact}`);
		if (p.patron) parts.push(`${p.patron} patron`);
		return parts.join(", ");
	}).filter(Boolean).join("; or ");
}

const FEAT_CATEGORY_NAMES = {__proto__: null, O: "Origin", G: "General", FS: "Fighting Style", EB: "Epic Boon", D: "Dragonmark"};

function profList (arr) {
	if (!Array.isArray(arr)) return null;
	return arr.map(o => Object.entries(o).map(([k, v]) => {
		if (k === "choose") {
			const from = (v.from || []).map(x => (typeof x === "string" ? x.split("|")[0] : profList([x]))).join(", ");
			return `choose ${v.count || 1} from ${from}`;
		}
		// 2024 custom background: {anyFromCategory: {category: ["O"], count: 1}} -> "1 Origin feat of your choice"
		if (k === "anyFromCategory" && v && typeof v === "object") {
			const cats = [].concat(v.category || []).map(c => FEAT_CATEGORY_NAMES[c] || c).join(" or ");
			return `${v.count || 1} ${cats} feat of your choice`;
		}
		if (k.startsWith("any")) {
			const what = k.replace(/^any/, "").replace(/([A-Z])/g, " $1").trim().toLowerCase();
			const n = typeof v === "number" ? v : 1;
			return `${n} ${what}${n === 1 ? "" : "s"} of your choice`.replace(/ys of/, "ies of");
		}
		if (v === true) return k.split("|")[0];
		if (v && typeof v === "object") return `${k.split("|")[0]} (${Object.entries(v).map(([a, b]) => `${a}: ${b}`).join(", ")})`;
		return `${k.split("|")[0]} (${v})`;
	}).join(", ")).join("; or ");
}

function abilityText (arr) {
	if (!Array.isArray(arr) || !arr.length) return null;
	return arr.map(a => {
		const parts = [];
		for (const ab of ["str", "dex", "con", "int", "wis", "cha"]) if (a[ab]) parts.push(`${ab.toUpperCase()} +${a[ab]}`);
		if (a.choose?.weighted) parts.push(`${a.choose.weighted.weights.map(w => `+${w}`).join("/")} among ${a.choose.weighted.from.map(x => x.toUpperCase()).join(", ")}`);
		else if (a.choose) parts.push(`+${a.choose.amount || 1} to ${a.choose.count || 1} of ${(a.choose.from || []).map(x => x.toUpperCase()).join(", ")}`);
		return parts.join(", ");
	}).join("; or ");
}

/**
 * A link to the entry on the operator's own 5etools website. Homebrew has none: that website does not know the
 * files of this app. An own item has none either.
 */
function WebsiteLink ({kind, entity}) {
	const t = useT();
	const {idx, session} = useApp();
	const page = FIVETOOLS_PAGES[kind === "baseitem" ? "item" : kind === "subrace" ? "race" : kind];
	const source = String(entity.source || "").toLowerCase();
	const official = idx?.bundle?.sources?.some(s => String(s.id).toLowerCase() === source && !s.homebrew);
	if (!session?.fivetoolsUrl || !page || !official) return null;
	const href = safeHttpUrl(`${session.fivetoolsUrl.replace(/\/?$/, "/")}${page}#${encodeURIComponent(`${entity.name}_${source}`.toLowerCase())}`);
	return href ? <a className="stats__web" href={href} target="_blank" rel="noopener noreferrer" aria-label={t("website.openEntry", {name: entity.name})} title={t("website.openEntry", {name: entity.name})}>{"5etools \u2197"}</a> : null;
}

/** The short facts of an entry: {sub: line below the name, facts: [[label, text]]}. */
export function entityFacts (kind, e) {
	const meta = [];
	let sub = null;
	if (kind === "spell") {
		sub = spellLevelSchool(e) + (e.meta?.ritual ? " (ritual)" : "");
		meta.push(["Casting Time", spellTime(e)], ["Range", spellRange(e)], ["Components", spellComponents(e)], ["Duration", spellDuration(e)]);
	} else if (kind === "item" || kind === "baseitem") {
		sub = itemTypeLine(e);
		if (e.dmg1) meta.push(["Damage", `${e.dmg1}${e.dmg2 ? ` (${e.dmg2} versatile)` : ""} ${damageType(e.dmgType)}`]);
		if (e.ac) meta.push(["Armor Class", String(e.ac) + (e.bonusAc ? ` (${e.bonusAc})` : "")]);
		if (e.property?.length) meta.push(["Properties", e.property.map(p => String(typeof p === "string" ? p : p.uid).split("|")[0]).join(", ")]);
		if (e.mastery?.length) meta.push(["Mastery", e.mastery.map(m => String(m).split("|")[0]).join(", ")]);
		if (e.range) meta.push(["Range", e.range]);
		if (e.weight) meta.push(["Weight", `${e.weight} lb.`]);
		if (e.value) meta.push(["Value", `${e.value >= 100 ? `${e.value / 100} gp` : `${e.value} cp`}`]);
	} else if (kind === "feat" || kind === "optionalfeature") {
		const pre = prereqText(e.prerequisite);
		if (e.category) sub = {__proto__: null, O: "Origin feat", G: "General feat", FS: "Fighting Style feat", EB: "Epic Boon feat"}[e.category] || `${e.category} feat`;
		if (pre) meta.push(["Prerequisite", pre]);
		if (e.ability) meta.push(["Ability", abilityText(e.ability)]);
	} else if (kind === "race" || kind === "subrace") {
		meta.push(["Size", (e.size || []).join(" or ")], ["Speed", speedText(e.speed)]);
		if (e.darkvision) meta.push(["Darkvision", `${e.darkvision} ft.`]);
		if (e.ability) meta.push(["Ability Scores", abilityText(e.ability)]);
		if (e.skillProficiencies) meta.push(["Skills", profList(e.skillProficiencies)]);
		if (e.languageProficiencies) meta.push(["Languages", profList(e.languageProficiencies)]);
	} else if (kind === "background") {
		if (e.ability) meta.push(["Ability Scores", abilityText(e.ability)]);
		if (e.feats) meta.push(["Feat", profList(e.feats)]);
		if (e.skillProficiencies) meta.push(["Skills", profList(e.skillProficiencies)]);
		if (e.toolProficiencies) meta.push(["Tools", profList(e.toolProficiencies)]);
		if (e.languageProficiencies) meta.push(["Languages", profList(e.languageProficiencies)]);
	} else if (kind === "class") {
		meta.push(["Hit Die", `d${e.hd?.faces || 8}`], ["Saving Throws", (e.proficiency || []).map(x => x.toUpperCase()).join(", ")]);
		if (e.spellcastingAbility) meta.push(["Spellcasting", e.spellcastingAbility.toUpperCase()]);
	}
	return {sub, facts: meta.filter(m => m[1])};
}

export function EntityView ({kind, entity, extra, secret}) {
	if (!entity) return null;
	const e = entity;
	const {sub, facts} = entityFacts(kind, e);
	const entries = kind === "spell" && e.entriesHigherLevel ? [...(e.entries || []), ...e.entriesHigherLevel] : e.entries;
	return <div className="stats">
		<div className="stats__name"><span>{e.name}</span><span className="src"><SourceBadge source={e.source} /><WebsiteLink kind={kind} entity={e} /></span></div>
		{sub ? <div className="stats__sub">{sub}</div> : null}
		{facts.length ? <dl className="stats__meta">{facts.map(([k, v]) => [<dt key={`${k}t`}>{k}</dt>, <dd key={`${k}d`}><RenderString str={String(v)} /></dd>])}</dl> : null}
		{extra}
		<EntityImage key={`${e.name}|${e.source}`} kind={kind} entity={e} />
		<Entries entries={entries || []} ctx={{label: e.name, secret}} />
	</div>;
}

export function EntityPopover () {
	const t = useT();
	const {popover, setPopover} = useApp();
	if (!popover) return null;
	// `secret`: it comes from a stat block with secret rolls, for example a spell of a monster.
	const {kind, entity, secret} = popover;
	return <Modal title={entity.name} onClose={() => setPopover(null)}>
		{secret ? <p className="small muted">{t("comp.secret.text")}</p> : null}
		{kind === "feature" ? <Entries entries={entity.entries} ctx={{label: entity.name, secret}} /> : <EntityView kind={kind} entity={entity} secret={secret} />}
	</Modal>;
}
