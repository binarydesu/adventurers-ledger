// The spells of a character as cards for paper, in the size of a trading card: the choice of the spells, and the pages.
// A text that is longer than a card goes on to the next one (lib/spell-cards.js). To know where, this part renders a card
// out of sight and measures it. What the player chooses is only for this print.
import {useEffect, useMemo, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import {flushSync} from "react-dom";
import {preparableSpells} from "@shared/engine/spell-list.js";
import {useT} from "../../i18n/index.js";
import {bookTitle, isConcentration, isRitual, spellLevelLabel, spellLevelSchool} from "../../lib/format.js";
import {pagesOf, runsOf, spellBlocks, splitCards} from "../../lib/spell-cards.js";
import {entityFacts} from "../EntityView.jsx";
import {ManyBox} from "../sources/SourceList.jsx";
import {Icon} from "../ui.jsx";

const STYLE_TAGS = {b: "b", i: "i", u: "u", s: "s"};
const Runs = ({runs}) => (runs || []).map((r, i) => [...r.style].reduce((inner, s) => {
	const Tag = STYLE_TAGS[s];
	return <Tag key={i}>{inner}</Tag>;
}, r.style ? r.text : <span key={i}>{r.text}</span>));

function Block ({block: b}) {
	const marks = [
		b.fact ? " spell-card__fact" : "", b.last ? " spell-card__fact--last" : "",
		b.bullet ? " spell-card__text--bullet" : "", b.boxed ? " spell-card__boxed" : ""
	];
	const cls = `spell-card__${b.type}${marks.join("")} spell-card__in${b.indent}`;
	if (b.type === "table") return <table className={cls}>
		{b.head.length ? <thead><tr>{b.head.map((runs, i) => <th key={i}><Runs runs={runs} /></th>)}</tr></thead> : null}
		<tbody>{b.rows.map((row, i) => <tr key={i}>{row.map((runs, j) => <td key={j}><Runs runs={runs} /></td>)}</tr>)}</tbody>
	</table>;
	if (b.type === "heading") return <h4 className={cls}><Runs runs={b.runs} /></h4>;
	return <p className={cls}>{b.title ? <b><Runs runs={b.title} />{b.runs.length ? " " : ""}</b> : null}<Runs runs={b.runs} /></p>;
}

function Card ({name, blocks, part = null}) {
	return <article className="spell-card">
		<header className="spell-card__head"><h3>{name}</h3>{part ? <span className="spell-card__part">{part}</span> : null}</header>
		<div className="spell-card__body"><div>{blocks.map((b, i) => <Block key={i} block={b} />)}</div></div>
	</article>;
}

/** What stands above the text: the level and the school, the marks, and the four facts. */
function factBlocks (spell, t, idx) {
	const marks = [isRitual(spell) ? t("sheet.chip.ritual") : null, isConcentration(spell) ? t("sheet.chip.concentration") : null].filter(Boolean);
	const line = (title, runs) => ({type: "text", indent: 0, title, runs, bullet: false, boxed: false, fact: true});
	const facts = [
		line(null, runsOf(spellLevelSchool(spell), "i").concat(marks.length ? runsOf(` · ${marks.join(" · ")}`, "b") : [])),
		...entityFacts("spell", spell, t, idx).facts.map(([label, value]) => line(runsOf(`${label}:`), runsOf(value))),
	];
	return [...facts.slice(0, -1), {...facts.at(-1), last: true}];
}

/** Renders cards out of sight. `cards(spell)` gives the blocks of each card of a spell. */
function makeRuler (t, idx) {
	const host = document.createElement("div");
	host.className = "spell-cards spell-cards--ruler";
	host.setAttribute("aria-hidden", "true");
	document.body.append(host);
	const root = createRoot(host);
	const fits = (name, blocks, part) => {
		flushSync(() => root.render(<Card name={name} blocks={blocks} part={part} />));
		const body = host.querySelector(".spell-card__body");
		// A table with many columns can be too wide. It then becomes text.
		return body.firstChild.getBoundingClientRect().height <= body.getBoundingClientRect().height && body.scrollWidth <= body.clientWidth;
	};
	return {
		cards (spell) {
			const blocks = [...factBlocks(spell, t, idx), ...spellBlocks(spell)];
			if (fits(spell.name, blocks, null)) return [blocks];
			// The number beside the name takes room too, and two digits need more of it.
			const cards = splitCards(blocks, part => fits(spell.name, part, "9/9"));
			return cards.length < 10 ? cards : splitCards(blocks, part => fits(spell.name, part, "99/99"));
		},
		remove () {
			root.unmount();
			host.remove();
		},
	};
}

/** The cards of the chosen spells, or null while the ruler works. A spell keeps its cards while the page is open. */
function useCards (spells, idx) {
	const t = useT();
	const known = useRef(new Map());
	const [, setDone] = useState(0);
	const missing = spells.filter(s => !known.current.has(s.key));
	const waiting = missing.map(s => s.key).join("\n");
	useEffect(() => {
		if (!missing.length) return undefined;
		let stopped = false;
		(async () => {
			await document.fonts?.ready;
			if (stopped) return;
			const ruler = makeRuler(t, idx);
			try {
				let since = performance.now();
				for (const {key, spell} of missing) {
					if (stopped) return;
					known.current.set(key, ruler.cards(spell));
					// The page stays usable between the spells.
					if (performance.now() - since > 40) {
						await new Promise(resolve => setTimeout(resolve));
						since = performance.now();
					}
				}
			} finally {
				ruler.remove();
			}
			if (!stopped) setDone(n => n + 1);
		})();
		return () => (stopped = true);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- "waiting" is a text with what "missing" has
	}, [waiting]);
	return missing.length ? null : spells.flatMap(({key, spell}) => {
		const cards = known.current.get(key);
		return cards.map((blocks, i) => ({id: `${key}|${i}`, name: spell.name, blocks, part: cards.length > 1 ? `${i + 1}/${cards.length}` : null}));
	});
}

/** The parts of the list: for each class its ready spells and its spellbook, and the spells from other places. */
function sectionsOf (result, idx, spells, t) {
	const seen = new Set(spells.flatMap(s => s.ready.map(r => r.key)));
	return spells.map(({block, ready, book}) => {
		const more = new Map(book.map(r => [r.key, r.spell]));
		// A class without a book has all spells of its list that it could prepare. The sheet has a button for this list.
		const prepares = block && preparableSpells(result, idx, block.classKey);
		for (const {key} of prepares?.rows || []) if (!seen.has(key)) more.set(key, idx.spells.get(key));
		const list = [...more].map(([key, spell]) => ({key, spell})).sort((a, b) => a.spell.level - b.spell.level || a.spell.name.localeCompare(b.spell.name));
		return {
			id: block?.classKey || "other", title: block ? block.className : t("sheet.otherSpells"),
			bookTitle: block ? bookTitle({fromBook: prepares?.fromBook ?? true, className: block.className}, t) : "", ready, book: list
		};
	});
}

/** `spells` is what `sheetSpells` gives. */
export function SpellCards ({result, idx, spells}) {
	const t = useT();
	const sections = useMemo(() => sectionsOf(result, idx, spells, t), [result, idx, spells, t]);
	const [chosen, setChosen] = useState(() => new Set(sections.flatMap(s => s.ready.map(r => r.key))));
	const pick = (keys, on) => setChosen(before => {
		const next = new Set(before);
		for (const key of keys) next[on ? "add" : "delete"](key);
		return next;
	});
	const list = [...new Map(sections.flatMap(s => [...s.ready, ...s.book]).filter(r => chosen.has(r.key)).map(r => [r.key, r])).values()];
	const cards = useCards(list, idx);
	const pages = pagesOf(cards || []);
	const group = (title, rows) => <div>
		<h4><ManyBox list={rows.map(r => ({id: r.key}))} isPicked={r => chosen.has(r.id)} onPick={pick}>{title}</ManyBox></h4>
		{rows.map(({key, spell}) => <label key={key}>
			<input type="checkbox" checked={chosen.has(key)} onChange={e => pick([key], e.target.checked)} />{" "}
			<span>{spell.name} <span className="muted small">{spellLevelLabel(spell.level)}</span></span>
		</label>)}
	</div>;
	return <>
		<div className="no-print spell-cards-choice">
			<div className="row mb">
				<button type="button" className="btn btn-primary" disabled={!cards?.length} onClick={() => window.print()}>
					<Icon name="print" size={16} />{" "}
					{t("cards.print")}
				</button>
				<b role="status">{cards ? t(list.length ? "cards.count" : "cards.none", {cards: cards.length, pages: pages.length}) : t("cards.busy")}</b>
			</div>
			<p className="small muted">{t("cards.hint")}</p>
			<div className="sources-list" role="group" aria-label={t("cards.choose")}>{sections.map(s => <div key={s.id} className="spell-cards-choice__part">
				{s.ready.length ? group(s.title, s.ready) : null}
				{s.book.length ? <details><summary>{s.bookTitle} ({s.book.length})</summary>{group(t("cards.all"), s.book)}</details> : null}
			</div>)}</div>
		</div>
		<div className="spell-cards" data-testid="spell-cards">
			{pages.map((page, i) => <section key={i} className="spell-cards__page">
				{page.map(c => <Card key={c.id} name={c.name} blocks={c.blocks} part={c.part} />)}
			</section>)}
		</div>
	</>;
}
