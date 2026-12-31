// The field for the invite of a party. The server gives a short code, and the static edition a link.
import {STATIC} from "../../lib/edition.js";
import {useT} from "../../i18n/index.js";

export const inviteLabel = t => t(STATIC ? "table.invite" : "party.inviteCode");

export function InviteInput ({value, onChange, ...rest}) {
	const t = useT();
	if (STATIC) return <input type="text" maxLength={9000} value={value} placeholder={t("table.invite")} onChange={e => onChange(e.target.value)} {...rest} />;
	return <input type="text" maxLength={8} value={value} style={{textTransform: "uppercase", letterSpacing: 2}}
		onChange={e => onChange(e.target.value.toUpperCase())} {...rest} />;
}
