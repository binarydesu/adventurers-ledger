// The part of a picture window that uploads an own picture. `empty` stands where the picture is without one.
import {useRef, useState} from "react";
import {useT} from "../../i18n/index.js";
import {Icon} from "../ui.jsx";

export function UploadEditor ({portrait, onChange, empty}) {
	const t = useT();
	const input = useRef(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState(null);
	const upload = async e => {
		const file = e.target.files?.[0];
		e.target.value = "";
		if (!file) return;
		setBusy(true);
		setError(null);
		try {
			const {resizeImage} = await import("../../lib/image.js");
			onChange(await resizeImage(file));
		} catch (err) {
			setError(err?.message === "too large" ? t("details.portraitTooLarge") : t("details.portraitInvalid"));
		}
		setBusy(false);
	};
	return <div className="picture-upload">
		{portrait
			? <img className="picture-upload__view" src={portrait} alt={t("picture.kind.portrait")} />
			: empty || <p className="muted">{t("picture.uploadHint")}</p>}
		<div className="row">
			<button type="button" className={`btn${portrait ? "" : " btn-primary"}`} disabled={busy} onClick={() => input.current?.click()}>
				<Icon name="upload" size={16} />{" "}
				{busy ? "…" : t(portrait ? "details.portraitReplace" : "details.portraitUpload")}
			</button>
			{portrait ? <button type="button" className="btn" onClick={() => onChange(null)}>{t("details.portraitRemove")}</button> : null}
		</div>
		<input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={upload} />
		{error ? <div className="small text-danger" role="alert">{error}</div> : null}
	</div>;
}
