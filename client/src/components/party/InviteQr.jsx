// The invite link as a QR code, which a player scans with a phone. The picture is made here, so the link goes to no
// other service.
import {useMemo} from "react";
import {qrCode} from "@shared/qr.js";
import {useApp} from "../../lib/app.jsx";
import {downloadFile} from "../../lib/download.js";
import {useT} from "../../i18n/index.js";
import {Modal} from "../ui.jsx";

const BORDER = 4; // modules. The light border that a reader needs.
const PICTURE_SIZE = 640; // px. The least width of the copied picture.

/** The code of `url` as a canvas, black on white also at night. Null when the link is too long for a QR code. */
function drawCode (url) {
	const modules = qrCode(url);
	if (!modules) return null;
	const side = modules.length + 2 * BORDER;
	const scale = Math.ceil(PICTURE_SIZE / side);
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = side * scale;
	const pen = canvas.getContext("2d");
	pen.fillStyle = "#fff";
	pen.fillRect(0, 0, canvas.width, canvas.height);
	pen.fillStyle = "#000";
	modules.forEach((row, y) => row.forEach((dark, x) => {
		if (dark) pen.fillRect((x + BORDER) * scale, (y + BORDER) * scale, scale, scale);
	}));
	return canvas;
}

const pngOf = canvas => new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("no picture")), "image/png"));

/** Only with HTTPS, and not in older browsers. */
const canCopyPictures = () => Boolean(navigator.clipboard?.write && window.ClipboardItem);

export function InviteQr ({url, onClose}) {
	const t = useT();
	const {toast} = useApp();
	const canvas = useMemo(() => drawCode(url), [url]);
	const picture = useMemo(() => canvas?.toDataURL("image/png"), [canvas]);
	const copies = canCopyPictures();
	const copy = async () => {
		try {
			// Safari takes the promise only in the click itself, so nothing waits before this call.
			await navigator.clipboard.write([new ClipboardItem({"image/png": pngOf(canvas)})]);
			toast(t("table.qr.copied"), "success");
		} catch {
			toast(t("table.qr.copyFailed"), "error");
		}
	};
	const save = async () => downloadFile("invite-qr-code.png", await pngOf(canvas));
	const footer = canvas ? <>
		<button type="button" className="btn" onClick={save}>{t("table.qr.save")}</button>
		{copies ? <button type="button" className="btn btn-primary" onClick={copy}>{t("table.qr.copy")}</button> : null}
	</> : null;
	return <Modal title={t("table.qr.title")} onClose={onClose} footer={footer}>
		{canvas ? <div className="invite-qr">
			<img src={picture} width={canvas.width} height={canvas.height} alt={t("table.qr.alt")} />
			<p className="small muted">{t(copies ? "table.qr.scan" : "table.qr.scanNoCopy")}</p>
		</div> : <p>{t("table.qr.tooLong")}</p>}
	</Modal>;
}
