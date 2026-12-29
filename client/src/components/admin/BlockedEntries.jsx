// The single entries that the server blocks, like the 5etools block list.
import {useMemo, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {sourceOf} from "@shared/engine/data-index.js";

/** The search for entries to block shows this many hits. */
const MAX_HITS = 40;

const ENTITY_KINDS = [
	["class", "classes"], ["subclass", "subclasses"], ["race", "races"], ["background", "backgrounds"], ["feat", "feats"],
	["optionalfeature", "optionalfeatures"], ["spell", "spells"], ["item", "items"], ["baseitem", "baseitems"], ["magicvariant", "magicvariants"],
];

const keyOf = e => `${e.kind}|${e.name.toLowerCase()}|${String(e.source).toLowerCase()}`;

/** The entries of the data whose name has `query`, at most MAX_HITS. */
function searchEntries (idx, query) {
	const q = query.trim().toLowerCase();
	if (!idx || q.length < 2) return [];
	const out = [];
	for (const [kind, prop] of ENTITY_KINDS) {
		for (const e of idx[prop]?.values?.() || []) {
			if (!e?.name || !e.name.toLowerCase().includes(q) || e._versionOf) continue;
			// A magic variant is blocked as an item. Homebrew can have an item of the same name.
			const hit = {kind: kind === "magicvariant" ? "item" : kind, name: e.name, source: sourceOf(kind, e)};
			const same = o => o.kind === "item" && o.name.toLowerCase() === hit.name.toLowerCase()
				&& String(o.source).toLowerCase() === hit.source.toLowerCase();
			if (kind === "magicvariant" && out.some(same)) continue;
			out.push(hit);
			if (out.length >= MAX_HITS) return out;
		}
	}
	return out;
}

/** The search for single entries, and the list of the blocked ones. */
export function BlockedEntries ({policy, setPolicy}) {
	const t = useT();
	const {idx} = useApp();
	const [query, setQuery] = useState("");
	const matches = useMemo(() => searchEntries(idx, query), [idx, query]);
	// Blocked entries stay in the result list (marked), so the rows do not move under the pointer.
	const blockedKeys = useMemo(() => new Set((policy.entities || []).map(e => `${e.kind}|${e.name.toLowerCase()}|${e.source.toLowerCase()}`)), [policy]);
	const openHits = matches.filter(m => !blockedKeys.has(keyOf(m)));
	const blockedHits = matches.filter(m => blockedKeys.has(keyOf(m)));
	const setEntities = entities => setPolicy({...policy, entities});
	const unblock = entries => {
		const gone = new Set(entries.map(keyOf));
		setEntities(policy.entities.filter(e => !gone.has(keyOf(e))));
	};
	const kindOf = e => <span className="small muted">{t(`content.kind.${e.kind}`, {fallback: e.kind})} · {e.source}</span>;
	const hitRow = m => {
		const key = keyOf(m);
		const isBlocked = blockedKeys.has(key);
		const toggle = () => setEntities(isBlocked
			? policy.entities.filter(e => `${e.kind}|${e.name.toLowerCase()}|${e.source.toLowerCase()}` !== key)
			: [...policy.entities, m]);
		return <li key={key}>
			<span className="grow">{m.name} {kindOf(m)}</span>
			<button type="button" className={`btn btn-xs${isBlocked ? " active" : ""}`} aria-pressed={isBlocked} onClick={toggle}>
				{isBlocked ? t("content.blocked") : t("content.block")}
			</button>
		</li>;
	};
	return <>
		<h3 className="section-title mt">{t("content.entities")}</h3>
		<p className="small muted">{t("content.entitiesHint")}</p>
		<input type="search" placeholder={t("content.searchEntities")} value={query} onChange={e => setQuery(e.target.value)} style={{maxWidth: 320}} />
		{matches.length ? <div className="row mt wrap">
			<button type="button" className="btn btn-xs" disabled={!openHits.length} onClick={() => setEntities([...policy.entities, ...openHits])}>
				{t("content.blockShown", {n: openHits.length})}
			</button>
			<button type="button" className="btn btn-xs" disabled={!blockedHits.length} onClick={() => unblock(blockedHits)}>
				{t("content.unblockShown", {n: blockedHits.length})}
			</button>
			{matches.length >= MAX_HITS ? <span className="small muted">{t("content.firstHits", {n: MAX_HITS})}</span> : null}
		</div> : null}
		{matches.length ? <ul className="list-plain mt">{matches.map(hitRow)}</ul> : null}
		{policy.entities.length > 1 ? <div className="row mt">
			<button type="button" className="btn btn-xs" onClick={() => unblock(policy.entities)}>
				{t("content.unblockAll", {n: policy.entities.length})}
			</button>
		</div> : null}
		{policy.entities.length ? <ul className="list-plain mt">{policy.entities.map((e, i) => <li key={`${e.kind}|${e.name}|${e.source}`}>
			<span className="grow"><b>{e.name}</b> {kindOf(e)}</span>
			<button type="button" className="btn btn-xs" onClick={() => setEntities(policy.entities.filter((_, j) => j !== i))}>{t("content.unblock")}</button>
		</li>)}</ul> : <p className="small muted mt">{t("content.noEntities")}</p>}
	</>;
}
