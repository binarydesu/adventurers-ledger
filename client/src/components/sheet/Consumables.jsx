// Buttons and fields for what a character uses up: healing potions and the ammunition of a weapon. The rules are in
// @shared/engine/consumables.js. `change(fn)` stores a new character. It is null in a read-only view.
import {useState} from "react";
import {useApp} from "../../lib/app.jsx";
import {useT} from "../../i18n/index.js";
import {NO_AMMO_COUNT, chooseAmmo, drinkPotion} from "@shared/engine/consumables.js";

/** "Use" on a healing potion: it rolls the dice, adds the hit points and takes one potion. */
export function DrinkButton ({item, sheet, roll, change}) {
	const t = useT();
	const {toast} = useApp();
	const [busy, setBusy] = useState(false); // so that a double click drinks one potion
	if (!item.healing || !change || item.qty < 1) return null;
	return <button type="button" className="btn btn-xs btn-primary" disabled={busy} aria-label={t("potion.useOf", {name: item.name})}
		title={t("potion.useHelp", {dice: item.healing})} onClick={async () => {
		setBusy(true);
		const entry = await roll({expression: item.healing, label: item.name, kind: "other"});
		setBusy(false);
		if (!entry) return;
		const n = Math.max(0, entry.result.total);
		change(c => drinkPotion(c, item.id, n, sheet.hp.max) || c);
		toast(t("potion.healed", {name: item.name, n}), "info");
	}}>{t("potion.use")}</button>;
}

/** The ammunition of a ranged attack: what the player shoots, how many are left, and "do not count". */
export function AmmoField ({attack, change}) {
	const t = useT();
	const {ammo} = attack;
	if (!ammo) return null;
	const empty = !ammo.off && ammo.qty < 1;
	const chosen = ammo.options.find(o => o.id === ammo.id);
	return <div className="small attack-ammo">
		{change ? <select value={ammo.off ? NO_AMMO_COUNT : ammo.id || ""} aria-label={t("ammo.of", {name: attack.name})}
			onChange={e => change(c => chooseAmmo(c, attack.id, e.target.value))}>
			{ammo.options.length ? null : <option value="">{t("ammo.none", {name: ammo.name})}</option>}
			{ammo.options.map(o => <option key={o.id} value={o.id}>{o.name} ({o.qty})</option>)}
			<option value={NO_AMMO_COUNT}>{t("ammo.off")}</option>
		</select> : null}
		{!change && chosen ? <span className="muted">{chosen.name} ({chosen.qty})</span> : null}
		{empty ? <span className="attack-ammo__empty" role="status">{"⚠ "}{t("ammo.empty")}</span> : null}
	</div>;
}
