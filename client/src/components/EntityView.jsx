// Statblock-style display of 5etools entities (spell, item, feat, species, background, class, ...).
import {EntryText} from "@edition";
import {DataImage} from "./DataImage.jsx";
import {useMemo, useState} from "react";
import {Entries, RenderString} from "./Entries.jsx";
import {FIVETOOLS_PAGES, siteLink} from "@shared/tags.js";
import {useT} from "../i18n/index.js";
import {Modal, SourceBadge} from "./ui.jsx";
import {useApp} from "../lib/app.jsx";
import {itemRulesText} from "../lib/item-rules-text.js";
import {spellLevelSchool, spellTime, spellRange, spellComponents, spellDuration, itemTypeLine, damageType} from "../lib/format.js";
import {speedText} from "../lib/speed.js";
import {picturesFor} from "../lib/pictures.js";
import {displayName} from "@shared/util.js";
import {featCategoryName, prerequisiteText} from "@shared/prerequisite.js";
import {anyOfYourChoice} from "@shared/engine/proficiency-words.js";
import {otherLanguages} from "@shared/engine/other-languages.js";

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
		<button type="button" className="plain-btn picture__open" aria-label={label} title={label} onClick={() => setFull(true)}>
			<DataImage loading="lazy" path={path} onError={() => fail(path)} />
		</button>
		{many ? <span className="picture__more">{paths.map((p, i) => <button key={p} type="button" className="plain-btn" aria-pressed={p === path}
			aria-label={t("picture.number", {n: i + 1})} onClick={() => setAt(i)}>
			<DataImage loading="lazy" path={p} onError={() => fail(p)} />
		</button>)}</span> : null}
		{large && found.of ? <figcaption className="small muted">
			{t("picture.of", {name: found.of.name})} <SourceBadge source={found.of.source} />
		</figcaption> : null}
		{full ? <Modal title={entity.name} named variant="picture" onClose={() => setFull(false)}><DataImage path={path} /></Modal> : null}
	</figure>;
}

/** A name of the game, which the data stores in small letters with its book: "animal handling" -> "Animal Handling". */
const gameName = key => displayName(key.split("|")[0]);
const otherWords = names => names.join(", ") || "another language";

/**
 * `field`: skill, tool, language or feat. It gives the word of "any". `others` are the names of the "other" languages, as
 * the text gives them.
 */
function profList (arr, field, others = []) {
	if (!Array.isArray(arr)) return null;
	return arr.map(o => Object.entries(o).map(([k, v]) => {
		if (k === "choose") {
			const name = x => (x === "other" && field === "language" ? otherWords(others) : gameName(x));
			const from = (v.from || []).map(x => (typeof x === "string" ? name(x) : profList([x], field))).join(", ");
			return `choose ${v.count || 1} from ${from}`;
		}
		// 2024 custom background: {anyFromCategory: {category: ["O"], count: 1}} -> "1 Origin feat of your choice"
		if (k === "anyFromCategory" && v && typeof v === "object") {
			const cats = [].concat(v.category || []).map(featCategoryName).join(" or ");
			return `${v.count || 1} ${cats} feat of your choice`;
		}
		if (k === "other" && field === "language") return otherWords(others);
		if (k.startsWith("any")) return anyOfYourChoice(k, v, field);
		if (v === true) return gameName(k);
		if (v && typeof v === "object") return `${gameName(k)} (${Object.entries(v).map(([a, b]) => `${a}: ${b}`).join(", ")})`;
		return `${gameName(k)} (${v})`;
	}).join(", ")).join("; or ");
}

function abilityText (arr) {
	if (!Array.isArray(arr) || !arr.length) return null;
	return arr.map(a => {
		const parts = [];
		for (const ab of ["str", "dex", "con", "int", "wis", "cha"]) if (a[ab]) parts.push(`${ab.toUpperCase()} +${a[ab]}`);
		const names = list => list.map(x => x.toUpperCase()).join(", ");
		if (a.choose?.weighted) {
			const {weights, from} = a.choose.weighted;
			parts.push(`${weights.map(w => `+${w}`).join("/")} among ${names(from)}`);
		} else if (a.choose) {
			parts.push(`+${a.choose.amount || 1} to ${a.choose.count || 1} of ${names(a.choose.from || [])}`);
		}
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
	const href = siteLink(session.fivetoolsUrl, page, entity);
	return href ? <a className="stats__web" href={href} target="_blank" rel="noopener noreferrer" aria-label={t("website.openEntry", {name: entity.name})}
		title={t("website.openEntry", {name: entity.name})}>{"5etools \u2197"}</a> : null;
}

/** The short facts of an entry: {sub: line below the name, facts: [[label, text]]}. `idx` is the data. */
export function entityFacts (kind, e, t, idx) {
	const meta = [];
	let sub = null;
	if (kind === "spell") {
		sub = spellLevelSchool(e) + (e.meta?.ritual ? " (ritual)" : "");
		meta.push([
			t("fact.castingTime"), spellTime(e, idx)
		], [t("fact.range"), spellRange(e)], [t("fact.components"), spellComponents(e)], [t("fact.duration"), spellDuration(e)]);
	} else if (kind === "item" || kind === "baseitem") {
		sub = itemTypeLine(e);
		if (e.dmg1) meta.push([t("fact.damage"), `${e.dmg1}${e.dmg2 ? ` (${e.dmg2} versatile)` : ""} ${damageType(e.dmgType)}`]);
		if (e.ac) meta.push([t("fact.ac"), String(e.ac) + (e.bonusAc ? ` (${e.bonusAc})` : "")]);
		if (e.property?.length) meta.push([t("fact.properties"), e.property.map(p => String(typeof p === "string" ? p : p.uid).split("|")[0]).join(", ")]);
		if (e.mastery?.length) meta.push([t("fact.mastery"), e.mastery.map(m => String(m).split("|")[0]).join(", ")]);
		if (e.range) meta.push([t("fact.range"), e.range]);
		if (e.rules) meta.push([t("fact.magic"), itemRulesText(e.rules, t).join(" · ")]);
		if (e.weight) meta.push([t("fact.weight"), `${e.weight} lb.`]);
		if (e.value) meta.push([t("fact.value"), `${e.value >= 100 ? `${e.value / 100} gp` : `${e.value} cp`}`]);
	} else if (kind === "feat" || kind === "optionalfeature") {
		const pre = prerequisiteText(e.prerequisite);
		if (e.category) sub = `${featCategoryName(e.category)} feat`;
		if (pre) meta.push([t("fact.prerequisite"), pre]);
		if (e.ability) meta.push([t("fact.ability"), abilityText(e.ability)]);
	} else if (kind === "race" || kind === "subrace") {
		meta.push([t("fact.size"), (e.size || []).join(" or ")], [t("fact.speed"), speedText(e.speed)]);
		if (e.darkvision) meta.push([t("fact.darkvision"), `${e.darkvision} ft.`]);
		if (e.ability) meta.push([t("fact.abilityScores"), abilityText(e.ability)]);
		if (e.skillProficiencies) meta.push([t("fact.skills"), profList(e.skillProficiencies, "skill")]);
		if (e.languageProficiencies) meta.push([t("fact.languages"), profList(e.languageProficiencies, "language", otherLanguages(e))]);
	} else if (kind === "background") {
		if (e.ability) meta.push([t("fact.abilityScores"), abilityText(e.ability)]);
		if (e.feats) meta.push([t("fact.feat"), profList(e.feats, "feat")]);
		if (e.skillProficiencies) meta.push([t("fact.skills"), profList(e.skillProficiencies, "skill")]);
		if (e.toolProficiencies) meta.push([t("fact.tools"), profList(e.toolProficiencies, "tool")]);
		if (e.languageProficiencies) meta.push([t("fact.languages"), profList(e.languageProficiencies, "language", otherLanguages(e))]);
	} else if (kind === "class") {
		// A reskinned class (for example the World of Warcraft "Druid") says which class it is based on.
		if (e.reskinOf?.length) meta.push([t("fact.variantOf"), String(e.reskinOf[0]).split("|")[0]]);
		meta.push([t("fact.hitDie"), `d${e.hd?.faces || 8}`], [t("fact.savingThrows"), (e.proficiency || []).map(x => x.toUpperCase()).join(", ")]);
		if (e.spellcastingAbility) meta.push([t("fact.spellcasting"), e.spellcastingAbility.toUpperCase()]);
	}
	return {sub, facts: meta.filter(m => m[1])};
}

export function EntityView ({kind, entity, extra, secret, about}) {
	const t = useT();
	const {idx} = useApp();
	if (!entity) return null;
	const e = entity;
	const {sub, facts} = entityFacts(kind, e, t, idx);
	const entries = kind === "spell" && e.entriesHigherLevel ? [...(e.entries || []), ...e.entriesHigherLevel] : e.entries;
	const image = <EntityImage key={`${e.name}|${e.source}`} kind={kind} entity={e} />;
	const link = <WebsiteLink kind={kind} entity={e} />;
	return <EntryText kind={kind} entity={e} secret={secret} about={about} more={<>{link}{extra}{image}</>}><div className="stats stats--rules">
		<div className="stats__name">
			<span>{e.name}</span>
			<span className="src"><SourceBadge source={e.source} />{link}</span>
		</div>
		{sub ? <div className="stats__sub">{sub}</div> : null}
		{facts.length ? <dl className="stats__meta">{facts.map(([k, v]) => [<dt key={`${k}t`}>{k}</dt>, <dd key={`${k}d`}>
			<RenderString str={String(v)} />
		</dd>])}</dl> : null}
		{extra}
		{image}
		<Entries entries={entries || []} ctx={{label: e.name, secret, about}} />
	</div></EntryText>;
}

export function EntityPopover () {
	const t = useT();
	const {popover, setPopover} = useApp();
	if (!popover) return null;
	// `about`: the character whose numbers the text shows. `secret`: it comes from a stat block with secret rolls, for example a spell of a monster.
	const {kind, entity, secret, about} = popover;
	return <Modal title={entity.name} named onClose={() => setPopover(null)}>
		{secret ? <p className="small muted">{t("comp.secret.text")}</p> : null}
		{kind === "feature" ? <div className="stats stats--rules">
			<Entries entries={entity.entries} ctx={{label: entity.name, secret, about}} />
		</div> : <EntityView kind={kind} entity={entity}
			secret={secret} about={about} />}
	</Modal>;
}
