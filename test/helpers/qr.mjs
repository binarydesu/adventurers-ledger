// The dialog with the QR code of an invite link: the picture must be the code of the link in the field.
import {expect} from "@playwright/test";
import {qrCode} from "../../shared/qr.js";

const BORDER = 4; // modules, the light border of the picture

/** Opens the dialog and reads the middle of each module from the picture. The dialog stays open. */
export async function openQrCode (page, link) {
	await page.getByRole("button", {name: "QR code"}).click();
	const picture = page.getByRole("img", {name: "QR code with the invite link"});
	await expect(picture).toBeVisible();
	const size = qrCode(link).length;
	const read = await picture.evaluate(async (img, [count, border]) => {
		await img.decode();
		const canvas = document.createElement("canvas");
		canvas.width = canvas.height = img.naturalWidth;
		const pen = canvas.getContext("2d");
		pen.drawImage(img, 0, 0);
		const scale = img.naturalWidth / (count + 2 * border);
		const middle = i => Math.floor((i + border + 0.5) * scale);
		return Array.from({length: count}, (_, y) => Array.from({length: count}, (_, x) => pen.getImageData(middle(x), middle(y), 1, 1).data[0] < 128));
	}, [size, BORDER]);
	expect(read).toEqual(qrCode(link));
}
