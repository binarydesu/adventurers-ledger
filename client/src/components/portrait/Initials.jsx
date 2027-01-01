// The picture of a character without one: the initials of the name on a color. The color comes from the id, so it
// stays when the name changes, and the character stores nothing.
import {initialsOf} from "@shared/avatar.js";
import {hueOf} from "@shared/crest.js";

export function InitialsPicture ({id, name, size, className = ""}) {
	const initials = initialsOf(name);
	return <svg className={`initials${className ? ` ${className}` : ""}`} viewBox="0 0 48 48" style={size ? {width: size, height: size} : undefined}
		aria-hidden="true" focusable="false">
		<rect width="48" height="48" rx="3" fill={`hsl(${hueOf(id || name)} 45% 32%)`} />
		<text x="24" y="25" textAnchor="middle" dominantBaseline="central" fontSize={initials.length > 1 ? 20 : 24} fill="#fff">{initials}</text>
	</svg>;
}
