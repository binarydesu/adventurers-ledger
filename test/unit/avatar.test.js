import {test} from "node:test";
import assert from "node:assert/strict";
import {AVATAR_COLORS, AVATAR_GROUPS, AVATAR_NAMES, AVATAR_PARTS, avatarFor, cleanAvatar, hiddenParts, initialsOf, pictureKind, shuffleAvatar} from "../../shared/avatar.js";
import {AVATAR_PALETTE, GHOST, SIZE, drawAvatar, drawPart, partView} from "../../client/src/lib/avatar-art.js";
import {newCharacter, validateCharacter} from "../../shared/character.js";
import en from "../../client/src/i18n/en.js";

const hero = {id: "abc123", name: "Sable", classes: "Rogue 3", species: "Elf"};
const text = parts => JSON.stringify(parts);

test("avatar: the same character always gets the same picture, and others look different", () => {
	assert.deepEqual(avatarFor(hero), avatarFor({...hero, name: "Rename"}));
	const made = Array.from({length: 1000}, (_, i) => text(avatarFor({...hero, id: `hero-${i}`})));
	assert.equal(new Set(made).size, 1000);
});

test("avatar: the species picks the head, and the class picks the gear", () => {
	const many = (species, classes) => Array.from({length: 60}, (_, i) => avatarFor({id: `x${i}`, species, classes}));
	assert.ok(many("Dragonborn (Red)", "Fighter 1").every(p => p.head === "dragon" && ["sword", "axe", "spear", "hammer"].includes(p.gear)));
	assert.ok(many("Tiefling", "Bard 2").every(p => p.horns !== "none" && p.gear === "lute"));
	assert.ok(many("Half-Orc", "").every(p => p.mouth === "tusks"));
	assert.ok(new Set(many("Something New", "Someclass").map(p => p.outfit)).size > 5, "an unknown species and class can get all of them");
});

test("avatar: every value has a name, a place in the editor, and changes the picture", () => {
	assert.deepEqual(Object.values(AVATAR_GROUPS).flat().sort(), [...AVATAR_NAMES].sort());
	for (const g of Object.keys(AVATAR_GROUPS)) assert.ok(`avatar.group.${g}` in en, g);
	const base = {...avatarFor(hero), head: "oval", ears: "round", hair: "short", hat: "none", beard: "full", eyes: "calm", mark: "none", horns: "none", outfit: "coat", scene: "plain", back: "none", neck: "scarf"};
	for (const part of AVATAR_NAMES) {
		assert.ok(`avatar.part.${part}` in en, part);
		const colors = AVATAR_COLORS.has(part);
		if (colors) assert.deepEqual(Object.keys(AVATAR_PALETTE[part]).sort(), [...AVATAR_PARTS[part]].sort(), part);
		const pictures = AVATAR_PARTS[part].map(v => {
			assert.ok((colors ? `avatar.color.${v}` : `avatar.${part}.${v}`) in en, `${part}: ${v}`);
			const px = drawAvatar({...base, ...(part === "mouth" || part === "mark" ? {beard: "none"} : {}), [part]: v});
			assert.equal(px.length, SIZE * SIZE);
			assert.ok(px.every(c => /^#[0-9a-f]{6}$/.test(c)), `${part}: ${v} leaves no hole`);
			return px.join();
		});
		assert.equal(new Set(pictures).size, pictures.length, `${part}: two values look the same`);
	}
});

test("avatar: a button of the editor shows only its part, and its view cuts nothing off", () => {
	const base = {...avatarFor(hero), head: "oval", hat: "none", eyes: "calm"};
	for (const part of AVATAR_NAMES.filter(n => !AVATAR_COLORS.has(n))) {
		const seen = AVATAR_PARTS[part].map(v => {
			const [left, top, width, height] = partView(part, v);
			const px = drawPart({...base, [part]: v}, part);
			// The face parts lie on the skin, and the view shows only the place around them.
			if (!["eyes", "mouth", "mark", "outfit", "neck", "gear", "back", "scene"].includes(part)) {
				const lost = px.findIndex((c, i) => c && c !== GHOST && (i % SIZE < left || i % SIZE >= left + width || Math.floor(i / SIZE) < top || Math.floor(i / SIZE) >= top + height));
				assert.equal(lost, -1, `${part} ${v}: cut off at ${lost % SIZE}, ${Math.floor(lost / SIZE)}`);
			}
			return px.filter((c, i) => i % SIZE >= left && i % SIZE < left + width && Math.floor(i / SIZE) >= top && Math.floor(i / SIZE) < top + height).join();
		});
		assert.equal(new Set(seen).size, seen.length, `${part}: two buttons look the same`);
	}
});

test("avatar: any mix of parts has a drawing", () => {
	for (let i = 0; i < 300; i++) {
		const parts = Object.fromEntries(AVATAR_NAMES.map((n, k) => [n, AVATAR_PARTS[n][(i * 7 + k * 13 + i * k) % AVATAR_PARTS[n].length]]));
		assert.ok(drawAvatar(parts).every(Boolean), text(parts));
	}
});

test("avatar: a chosen part stays, and unknown values are left out", () => {
	assert.equal(avatarFor({...hero, avatar: {hat: "crown"}}).hat, "crown");
	assert.equal(cleanAvatar({hat: "toString", constructor: "x", skin: 5}), null);
	assert.equal(cleanAvatar([]), null);
	assert.deepEqual(cleanAvatar({hat: "crown", more: "x"}), {hat: "crown"});
	for (const input of [undefined, {}, {name: null, classes: null, species: {}}, {id: "\u0000<script>", species: "x".repeat(5000)}]) assert.equal(cleanAvatar(avatarFor(input)) && AVATAR_NAMES.length, Object.keys(avatarFor(input)).length);
	const now = avatarFor(hero);
	const next = shuffleAvatar(now, new Set(["hair", "skin"]), {seed: "other", classes: "Wizard 1", species: "Elf"});
	assert.deepEqual([next.hair, next.skin], [now.hair, now.skin]);
	assert.notEqual(text(next), text(now));
});

test("avatar: a head without a human face hides the parts that do not fit", () => {
	assert.ok(["mouth", "beard", "ears"].every(p => hiddenParts({...avatarFor(hero), head: "dragon"}).has(p)));
	assert.equal(hiddenParts({...avatarFor(hero), head: "oval", eyes: "calm", hair: "short"}).size, 0);
});

test("picture: the choice of the player counts, and an old crest stays", () => {
	assert.equal(pictureKind({}), "avatar");
	assert.equal(pictureKind({crest: {figure: "owl"}}), "crest");
	assert.equal(pictureKind({crest: {figure: "owl"}, portrait: true}), "portrait");
	assert.equal(pictureKind({portrait: true, picture: "avatar"}), "avatar");
	assert.equal(pictureKind({portrait: false, picture: "portrait"}), "avatar", "the uploaded picture is gone");
	assert.equal(pictureKind({picture: "toString"}), "avatar");
	const c = validateCharacter({...newCharacter({name: "A"}), avatar: {hat: "crown", bad: 1}, picture: "nope"});
	assert.deepEqual([c.avatar, c.picture], [{hat: "crown"}, null]);
	assert.equal(validateCharacter({...c, picture: "crest"}).picture, "crest");
});

test("picture: without drawings by default, only a drawing that the player made stays", () => {
	const kind = char => pictureKind(char, {automatic: "initials"});
	assert.equal(kind({}), "initials");
	assert.equal(kind({picture: "portrait", portrait: false}), "initials", "the uploaded picture is gone");
	assert.equal(kind({picture: "initials"}), "initials", "not a kind that a character stores");
	assert.equal(kind({avatar: {hat: "crown"}}), "avatar");
	assert.equal(kind({picture: "avatar"}), "avatar");
	assert.equal(kind({crest: {figure: "owl"}}), "crest");
	assert.equal(kind({picture: "crest"}), "crest");
	assert.equal(kind({crest: {figure: "owl"}, portrait: true}), "portrait");
});

test("picture: the initials are the first letters of the first and the last word of the name", () => {
	assert.equal(initialsOf("ada"), "A");
	assert.equal(initialsOf("Ada of the Lake"), "AL");
	assert.equal(initialsOf("  Jean-Luc  Picard "), "JP");
	assert.equal(initialsOf('Bo "the Bear" (2)'), "B2");
	assert.equal(initialsOf("Élodie ßen"), "ÉS");
	for (const name of ["", "  ", "?!", null, undefined, "\u0000\u202e"]) assert.equal(initialsOf(name), "?");
});
