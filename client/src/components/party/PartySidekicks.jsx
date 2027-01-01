// The sidekicks of a party on its page "Group", one row each below the characters. The DM says there who may use one.
import {useState} from "react";
import {useT} from "../../i18n/index.js";
import {EVERYBODY} from "@shared/npc/sidekick-share.js";
import {changeHp} from "@shared/hp-change.js";
import {HpBar} from "../HpBar.jsx";
import {HpField} from "../HpField.jsx";
import {MonsterModal, MonsterView} from "../MonsterStat.jsx";
import {Token} from "../Token.jsx";
import {Bonus, Icon, Modal} from "../ui.jsx";

/** The players of a party: [{id, name}]. One with two characters is one player. The DM can have a character and is none. */
function playersOf ({members, dmId}) {
	const names = new Map();
	for (const m of members) if (m.userId !== dmId) names.set(m.userId, {
		id: m.userId, name: m.player, characters: [...(names.get(m.userId)?.characters || []), m.name]
	});
	return [...names.values()].map(p => ({id: p.id, name: `${p.name} (${p.characters.join(", ")})`}));
}

function Row ({card, isDm, players, closed, sidekicks, onOpen}) {
	const t = useT();
	const {id, name, hp, hpMax} = card;
	return <article className="crew-row" aria-label={name}>
		<span className="crew-face"><Icon name="users" size={24} /><Token path={card.token} /></span>
		<div className="crew-who">
			<button type="button" className="rd__ref crew-who__name" aria-haspopup="dialog" aria-label={t("side.open", {name})} onClick={onOpen}>{name}</button>
			<div className="small muted crew-who__sub">{t("side.classLevel", {name: card.sidekick.name, n: card.sidekick.level})}</div>
			{isDm && card.playersName ? <div className="small muted crew-who__sub">{t("side.playersSee", {name: card.playersName})}</div> : null}
		</div>
		<div className="crew-hp">
			{hpMax == null ? <span className="small muted">{t("side.noHp")}</span> : <>
				<span className="crew-hp__field">
					<HpField value={hp} who={name} label={t("init.hpField", {name})} title={t("init.hpHint")} disabled={closed} onApply={op => {
						if (changeHp(card, hpMax, op) === null) return false;
						sidekicks.changeHp(id, op);
						return true;
					}} />{" "}
					<span className="small muted">/ {hpMax}</span>
					{card.tempHp ? <span className="crew-hp__temp" title={t("party.tempHp")}>+{card.tempHp}</span> : null}
				</span>
				<HpBar cur={hp} max={hpMax} temp={card.tempHp} />
			</>}
		</div>
		<dl className="crew-stats" style={{"--stats": 2}}>
			<div title={t("party.stat.ac")}><dt>{t("party.short.ac")}</dt><dd>{card.ac ?? "–"}</dd></div>
			<div title={t("party.stat.initiative")}><dt>{t("party.short.initiative")}</dt><dd><Bonus value={card.init} /></dd></div>
		</dl>
		<div className="crew-more small">{isDm ? <label className="crew-share">
			{t("side.sharedWith")}{" "}
			<select aria-label={t("side.sharedWithOf", {name})} value={card.sharedWith || ""} onChange={e => sidekicks.share(id, e.target.value || null)}>
				<option value="">{t("side.nobody")}</option>
				<option value={EVERYBODY}>{t("side.allPlayers")}</option>
				{players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
			</select>
		</label> : null}</div>
	</article>;
}

/** `sidekicks` comes from `useSidekicks`. `closed`: the table of the DM is away, so nothing can change. */
export function PartySidekicks ({party, sidekicks, closed = false}) {
	const t = useT();
	const [open, setOpen] = useState(null);
	const {list} = sidekicks;
	if (!list?.length) return null;
	const isDm = party.role === "dm";
	const players = isDm ? playersOf(party) : [];
	// A sidekick that the DM does not share any more also leaves the dialog.
	const shown = list.find(x => x.id === open);
	return <section aria-label={t("side.list")}>
		<h3 className="section-title">{t("side.list")}</h3>
		<div className="crew crew--sidekicks">{list.map(card => <Row key={card.id} card={card} isDm={isDm} players={players} closed={closed}
			sidekicks={sidekicks} onOpen={() => setOpen(card.id)} />)}</div>
		{isDm ? <p className="small muted">{t("side.shareHint")}</p> : null}
		{shown && isDm ? <MonsterModal npcId={shown.id} name={shown.name} forDm onClose={() => setOpen(null)} /> : null}
		{shown && !isDm ? <Modal title={shown.name} named onClose={() => setOpen(null)} wide><MonsterView stat={shown.stat} t={t} /></Modal> : null}
	</section>;
}
