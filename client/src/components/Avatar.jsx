// The drawn character of a player. shared/avatar.js picks the parts, lib/avatar-art.js has the drawings.
import {useLayoutEffect, useRef} from "react";
import {AVATAR_NAMES} from "@shared/avatar.js";
import {SIZE, drawAvatar} from "../lib/avatar-art.js";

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

/** The picture for a finished set of parts, as `avatarFor` returns it. */
export function AvatarPicture ({parts, size, className = "", label}) {
	const ref = useRef(null);
	const px = pixelsOf(parts);
	useLayoutEffect(() => {
		const ctx = ref.current?.getContext("2d");
		if (!ctx) return;
		for (let y = 0; y < SIZE; y++) {
			for (let x = 0, end; x < SIZE; x = end) {
				const color = px[y * SIZE + x];
				for (end = x + 1; end < SIZE && px[y * SIZE + end] === color; end++);
				ctx.fillStyle = color;
				ctx.fillRect(x * SCALE, y * SCALE, (end - x) * SCALE, SCALE);
			}
		}
	}, [px]);
	return <canvas ref={ref} width={SIZE * SCALE} height={SIZE * SCALE} className={`avatar${className ? ` ${className}` : ""}`} style={size ? {width: size, height: size} : undefined} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : "true"} />;
}
