import {portraitUrl} from "@backend";
import {CharacterPicture} from "./Portrait.jsx";

/** The picture of a character in a list. `char` is a row of the API. */
export function CharPortrait ({id, char, size = 64}) {
	return <CharacterPicture id={id} char={char} src={portraitUrl(id, char)} name={char.name} classes={char.summary?.classes} species={char.summary?.species}
		size={size} />;
}
