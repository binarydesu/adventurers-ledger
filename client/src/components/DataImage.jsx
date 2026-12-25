import {useEffect, useRef, useState} from "react";
import {imageUrl, loadImage} from "@backend";

/**
 * A picture of the rules data. A browser sends no login of another host with an <img>, so such a picture comes with a
 * request of its own. A picture that does not load tells `onError`. Without `onError`, it goes away.
 */
export function DataImage ({path, onError, ...rest}) {
	const load = loadImage(path);
	const [file, setFile] = useState(null); // {path, url} of the picture that has its own request
	const [failed, setFailed] = useState(null);
	const fail = () => (onError ? onError() : setFailed(path));
	const latest = useRef(fail);
	latest.current = fail;
	const own = Boolean(load);
	useEffect(() => {
		if (!own) return undefined;
		const stop = new AbortController();
		let url = null;
		loadImage(path)(stop.signal).then(blob => {
			if (stop.signal.aborted) return;
			url = URL.createObjectURL(blob);
			setFile({path, url});
		}).catch(() => stop.signal.aborted || latest.current());
		return () => {
			stop.abort();
			if (url) URL.revokeObjectURL(url);
		};
	}, [path, own]);
	if (failed === path) return null;
	return <img alt="" {...rest} src={own ? (file?.path === path ? file.url : undefined) : imageUrl(path)} onError={fail} />;
}
