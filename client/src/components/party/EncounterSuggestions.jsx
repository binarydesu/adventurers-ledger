// Fights that fit the group, from the monsters of the data.
import {useMemo, useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {allowedMonsters} from "../../lib/monster-list.js";
import {DieIcon, SourceBadge} from "../ui.jsx";
import {coreMonsters, suggestEncounters, suggestionPool, xpTable, SHAPES} from "@shared/engine/encounter.js";
import {ruleFor} from "@shared/engine/rule-differences.js";

const capital = s => s[0].toUpperCase() + s.slice(1);

/** A list to choose from with its name. `any` is the text of the choice for no limit. */
function Choice ({label, value, onChange, options, any}) {
	return <label className="init-field"><span>{label}</span><select value={value} onChange={e => onChange(e.target.value)}>
		{any ? <option value="">{any}</option> : null}{options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
	</select></label>;
}

/** One suggestion: its monsters, what it gives, and the button that takes it. */
function Suggestion ({suggestion: s, hasMonsters, onUse, onRead, t}) {
	return <li>
		<div className="enc-suggest__what">
			<div>{s.monsters.map((m, i) => <span key={m.k}>
				{i ? ", " : ""}{m.count}× <button type="button" className="rd__ref" onClick={() => onRead(m)}>{m.name}</button>{" "}
				<span className="small muted">{t("enc.cr", {cr: m.cr})}</span>{" "}<SourceBadge source={m.source} />
			</span>)}</div>
			<div className="small muted">
				{t(`enc.shape.${s.shape}`)} · {t("enc.xp", {xp: s.result.xp.toLocaleString()})}
				{s.result.benchmark.deadly ? ` · ${t("enc.butDeadly", {rating: t(`enc.rating.${s.result.rating}`)})}` : ""}
			</div>
		</div>
		<button type="button" className="btn btn-sm" onClick={() => onUse(s.monsters)}>{t(hasMonsters ? "enc.replace" : "enc.use")}</button>
	</li>;
}

/** Suggestions for the group. The choice of difficulty and theme stays while the panel is open. */
export function Suggestions ({entries, levels, party, tables, hasMonsters, onUse, onRead, t}) {
	const {idx} = useApp();
	const names = ruleFor(party.ruleset, "difficulties");
	const [difficulty, setDifficulty] = useState(names[1]);
	const [shape, setShape] = useState("");
	const [type, setType] = useState("");
	const [place, setPlace] = useState("");
	const [books, setBooks] = useState("core");
	const [found, setFound] = useState(null);
	// The sources of the party are for the players, so the DM can use all monsters, as on the initiative list.
	// Most suggestions come from the core books: the adventures have many monsters that fit only one place.
	const policy = JSON.stringify(party.sourcePolicy || null);
	const byBooks = useMemo(() => new Map([
		["core", coreMonsters(entries, {ruleset: party.ruleset, bookOf: source => idx?.sourceById.get(source.toLowerCase())})],
		["party", allowedMonsters(entries, JSON.parse(policy))],
		["all", entries],
	].filter(([, list], i, all) => list.length && (i === all.length - 1 || list.length < entries.length))), [entries, idx, policy, party.ruleset]);
	const from = byBooks.has(books) ? books : "all";
	const pool = useMemo(() => suggestionPool(byBooks.get(from) || [], {
		ruleset: party.ruleset, xpOf: xpTable(tables), yearOf: source => idx?.sourceById.get(source.toLowerCase())?.edition,
	}), [byBooks, from, party.ruleset, tables, idx]);
	const lists = useMemo(() => {
		const sorted = values => [...new Set(values)].filter(Boolean).sort();
		return {
			types: sorted(pool.flatMap(m => [m.type].flat())),
			places: sorted(pool.flatMap(m => m.places || []).filter(p => p !== "any").map(p => p.split(",")[0])),
		};
	}, [pool]);
	const suggest = () => setFound(suggestEncounters({
		pool, levels, tables, ruleset: party.ruleset, difficulty, shape: shape || null, type: type || null, place: place || null,
	}));
	const named = values => values.map(x => [x, capital(x)]);
	const results = () => {
		if (!found) return null;
		if (!found.length) return <p className="small muted">{t("enc.noneFound")}</p>;
		return <ul className="list-plain enc-suggest__list">{found.map(s => (
			<Suggestion key={s.monsters.map(m => `${m.count}${m.k}`).join()} suggestion={s} hasMonsters={hasMonsters} onUse={onUse} onRead={onRead} t={t} />
		))}</ul>;
	};
	return <div className="enc-suggest">
		<div className="row wrap gen__form">
			<Choice label={t("enc.difficulty")} value={difficulty} onChange={setDifficulty} options={names.map(x => [x, t(`enc.rating.${x}`)])} />
			<Choice label={t("enc.shape")} value={shape} onChange={setShape} options={SHAPES.map(x => [x, t(`enc.shape.${x}`)])} any={t("enc.any")} />
			<Choice label={t("enc.type")} value={type} onChange={setType} options={named(lists.types)} any={t("enc.any")} />
			{lists.places.length ? <Choice label={t("enc.place")} value={place} onChange={setPlace} options={named(lists.places)} any={t("enc.any")} /> : null}
			{byBooks.size > 1 ? <Choice label={t("enc.books")} value={from} onChange={setBooks}
				options={[...byBooks.keys()].map(x => [x, t(`enc.books.${x}`)])} /> : null}
			<button type="button" className="btn btn-dice" onClick={suggest}><DieIcon /> {found ? t("enc.others") : t("enc.find")}</button>
		</div>
		{results()}
	</div>;
}
