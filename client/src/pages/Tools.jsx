import {useMemo, useState} from "react";
import {DieIcon} from "../components/ui.jsx";
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {randomName, generateBackstory} from "@shared/engine/generators.js";
import {entKey} from "@shared/util.js";

const EXTERNAL = [
	["donjon: Fantasy Name Generator", "https://donjon.bin.sh/fantasy/name/"],
	["donjon: Random NPC Generator", "https://donjon.bin.sh/fantasy/npc/"],
	["donjon: Fantasy Town Generator", "https://donjon.bin.sh/fantasy/town/"],
];

export function ToolsPage () {
	const t = useT();
	const {idx, session} = useApp();
	const tables = idx.bundle.names || [];
	const [species, setSpecies] = useState(tables[0]?.name || "Human");
	const [names, setNames] = useState([]);
	const [bs, setBs] = useState({cls: "", bg: "", sp: "", text: ""});
	const classes = useMemo(() => [...new Set([...idx.classes.values()].filter(c => !c.isSidekick).map(c => c.name))].sort(), [idx]);
	const backgrounds = useMemo(() => [...idx.backgrounds.values()].filter(b => !b._versionOf).sort((a, b) => a.name.localeCompare(b.name)), [idx]);
	const rollNames = () => setNames(Array.from({length: 10}, () => randomName(idx, {species})).filter(Boolean));
	return <div>
		<h2 className="section-title">{t("tools.title")}</h2>
		<div className="row" style={{alignItems: "flex-start"}}>
			<div className="panel grow"><div className="panel__head"><h3 className="panel__title">{t("tools.names")}</h3></div><div className="panel__body">
				<div className="row mb">
					<label className="row small">
						{t("tools.namesFor")}{" "}
						<select value={species} onChange={e => setSpecies(e.target.value)}>
							{tables.map(n => <option key={n.name + n.source} value={n.name}>{n.name} ({n.source})</option>)}
						</select>
					</label>
					<button className="btn btn-primary btn-sm" onClick={rollNames}><DieIcon /> {t("tools.generate")}</button>
				</div>
				<ul className="rd__list">{names.map((n, i) => <li key={i}>{n}</li>)}</ul>
			</div></div>
			<div className="panel grow"><div className="panel__head"><h3 className="panel__title">{t("tools.backstory")}</h3></div><div className="panel__body">
				<div className="row mb">
					<select value={bs.cls} onChange={e => setBs({...bs, cls: e.target.value})}>
						<option value="">{t("tools.class")}</option>{classes.map(c => <option key={c} value={c}>{c}</option>)}
					</select>
					<select value={bs.bg} onChange={e => setBs({...bs, bg: e.target.value})}>
						<option value="">{t("tools.background")}</option>
						{backgrounds.map(b => <option key={entKey(b.name, b.source)} value={entKey(b.name, b.source)}>{b.name} ({b.source})</option>)}
					</select>
					<button className="btn btn-primary btn-sm" onClick={() => {
						const bg = idx.backgrounds.get(bs.bg);
						const g = generateBackstory(idx, {className: bs.cls || "adventurer", backgroundName: bg?.name || "", bg});
						const traits = ["personality", "ideals", "bonds", "flaws"].filter(k => g.details[k]).map(k => `${t(`details.${k}`)}: ${g.details[k]}`);
						setBs({...bs, text: [g.text, ...traits].join("\n\n")});
					}}><DieIcon /> {t("tools.generate")}</button>
				</div>
				<p style={{whiteSpace: "pre-wrap"}}>{bs.text}</p>
				{session?.fivetoolsUrl
					? <a className="small" href={`${session.fivetoolsUrl.replace(/\/?$/, "/")}lifegen.html`} target="_blank" rel="noopener noreferrer">
						{t("details.lifegenLink")}
					</a>
					: null}
			</div></div>
		</div>
		<div className="panel"><div className="panel__head"><h3 className="panel__title">{t("tools.external")}</h3></div><div className="panel__body">
			<p className="small muted">{t("tools.externalNote")}</p>
			<ul className="rd__list">
				{EXTERNAL.map(([label, href]) => <li key={href}><a href={href} target="_blank" rel="noopener noreferrer">{label}</a></li>)}
			</ul>
		</div></div>
	</div>;
}
