// The name, the picture and the description of a character, in the builder and on the sheet.
import {useApp} from "../lib/app.jsx";
import {useT} from "../i18n/index.js";
import {DiceButton, DieIcon} from "./ui.jsx";
import {PortraitPicker} from "./portrait/Portrait.jsx";
import {randomName, generateBackstory} from "@shared/engine/generators.js";

export function DetailsEditor ({id, char, update, result}) {
	const t = useT();
	const {idx, session} = useApp();
	const d = char.details || {};
	const setD = (k, v) => update({...char, details: {...d, [k]: v}});
	const textFields = ["alignment", "age", "height", "weight", "eyes", "skin", "hair", "faith"];
	const longFields = ["personality", "ideals", "bonds", "flaws", "appearance", "backstory", "allies", "notes"];
	return <>
		<div className="row mb">
			<div className="field grow"><label htmlFor="d-name">{t("details.name")}</label>
				<div className="row">
					<input id="d-name" type="text" className="grow" maxLength={80} value={char.name || ""}
						onChange={e => update({...char, name: e.target.value})} />
					<DiceButton title={t("details.randomName")} onClick={() => {
						const n = randomName(idx, {species: result.sheet.species?.name});
						if (n) update({...char, name: n.slice(0, 80)});
					}} />
				</div>
			</div>
			<div className="field"><label>{t("details.portrait")}</label>
				<PortraitPicker id={id} char={char} classes={(result?.sheet?.classes || []).map(c => c.name).join(" / ")}
					species={result?.sheet?.species?.name} size={72} onChange={fields => update({...char, ...fields})} />
			</div>
		</div>
		<div className="row mb">{textFields.map(k => <div key={k} className="field">
			<label htmlFor={`d-${k}`}>{t(`details.${k}`)}</label>
			<input id={`d-${k}`} type="text" maxLength={500} value={d[k] || ""} onChange={e => setD(k, e.target.value)} style={{width: 130}} />
		</div>)}</div>
		<div className="row mb">
			<button className="btn btn-sm" onClick={() => {
				const bg = idx.backgrounds.get(char.background?.key);
				const gen = generateBackstory(idx, {
					className: result.sheet.classes[0]?.name, backgroundName: result.sheet.background?.name, speciesName: result.sheet.species?.name,
					name: char.name, bg
				});
				const next = {...d};
				for (const [k, v] of Object.entries(gen.details)) if (!next[k] || k === "backstory") next[k] = String(v).slice(0, k === "backstory"
					? 20000
					: 500);
				update({...char, details: next});
			}}><DieIcon /> {t("details.backstoryGen")}</button>
			{session?.fivetoolsUrl ? <a className="small" href={`${session.fivetoolsUrl.replace(/\/?$/, "/")}lifegen.html`} target="_blank"
				rel="noopener noreferrer">{t("details.lifegenLink")}</a> : null}
		</div>
		{longFields.map(k => <div key={k} className="field">
			<label htmlFor={`d-${k}`}>{t(`details.${k}`)}</label>
			<textarea id={`d-${k}`} maxLength={k === "backstory" || k === "notes" || k === "appearance" || k === "allies" ? 20000 : 500} value={d[k] || ""}
				onChange={e => setD(k, e.target.value)} rows={k === "backstory" ? 8 : 2} />
		</div>)}
	</>;
}
