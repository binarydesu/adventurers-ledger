// The small round picture of a monster or an NPC.
import {useState} from "react";
import {DataImage} from "./DataImage.jsx";

export function Token ({path, ...rest}) {
	return path ? <DataImage className="token" path={path} {...rest} /> : null;
}

/**
 * The pictures of a list whose names line up: a function that gives the one of a row. A row without a picture keeps the
 * space only when another picture is there. Many copies of the data have no pictures, and their lists then have no gap.
 */
export function useTokens () {
	const [loaded, setLoaded] = useState(false);
	return path => <span className={`token-place${loaded ? "" : " token-place--open"}`}><Token path={path} onLoad={() => setLoaded(true)} /></span>;
}
