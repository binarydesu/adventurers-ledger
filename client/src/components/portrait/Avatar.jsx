// The drawn character of a player. shared/avatar.js picks the parts, lib/avatar-art.js has the drawings.
import {useLayoutEffect, useRef} from "react";
import {AVATAR_NAMES} from "@shared/avatar.js";
import {SIZE, drawAvatar, drawPart, partView} from "../../lib/avatar-art.js";

/** Each pixel of the drawing is a square of this size, so the picture stays sharp in every size. */
const SCALE = 4;
const KEEP = 300;
const drawn = new Map();

function pixelsOf (parts) {
	const key = AVATAR_NAMES.map(n => parts[n]).join();
	if (!drawn.has(key)) {
		if (drawn.size >= KEEP) drawn.delete(drawn.keys().next().value);
		drawn.set(key, drawAvatar(parts));
	}
	return drawn.get(key);
}

/** Paint a part of the 48 × 48 pixels. A pixel without a color stays clear. */
function paint (canvas, px, [left, top, width, height]) {
	const ctx = canvas?.getContext("2d");
	if (!ctx) return;
	ctx.clearRect(0, 0, width * SCALE, height * SCALE);
	for (let y = 0; y < height; y++) {
		for (let x = 0, end; x < width; x = end) {
			const at = i => px[(y + top) * SIZE + left + i];
			const color = at(x);
			for (end = x + 1; end < width && at(end) === color; end++);
			if (!color) continue;
			ctx.fillStyle = color;
			ctx.fillRect(x * SCALE, y * SCALE, (end - x) * SCALE, SCALE);
		}
	}
}
const WHOLE = [0, 0, SIZE, SIZE];

/** The picture for a finished set of parts, as `avatarFor` returns it. */
export function AvatarPicture ({parts, size, className = "", label}) {
	const ref = useRef(null);
	const px = pixelsOf(parts);
	useLayoutEffect(() => paint(ref.current, px, WHOLE), [px]);
	return <canvas ref={ref} width={SIZE * SCALE} height={SIZE * SCALE} className={`avatar${className ? ` ${className}` : ""}`}
		style={size ? {width: size, height: size} : undefined} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"} />;
}

/** One part of the drawing alone and larger, for a button of the editor. */
export function AvatarPart ({parts, part}) {
	const ref = useRef(null);
	const view = partView(part, parts[part]);
	const key = AVATAR_NAMES.map(n => parts[n]).join();
	useLayoutEffect(() => paint(ref.current, drawPart(parts, part), view), [key, part]); // eslint-disable-line react-hooks/exhaustive-deps
	return <canvas ref={ref} width={view[2] * SCALE} height={view[3] * SCALE} className="avatar" aria-hidden="true" />;
}
