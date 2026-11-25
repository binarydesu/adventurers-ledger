// Portrait images are re-encoded in the browser: small, no metadata (EXIF location data is dropped),
// and always one of the formats the server accepts (WebP, or JPEG where WebP encoding is missing).

export const PORTRAIT_MAX_BYTES = 350 * 1024;

export async function resizeImage (file, max = 256) {
	if (!/^image\/(png|jpeg|webp|gif)$/.test(file?.type || "")) throw new Error("unsupported");
	const bmp = await createImageBitmap(file);
	const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(bmp.width * scale));
	canvas.height = Math.max(1, Math.round(bmp.height * scale));
	canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
	bmp.close?.();
	let url = canvas.toDataURL("image/webp", 0.85);
	if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/jpeg", 0.85);
	if (url.length > PORTRAIT_MAX_BYTES * 1.33) throw new Error("too large");
	return url;
}
