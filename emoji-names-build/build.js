/* global URL, fetch */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const LIST_URL = "https://unicode.org/Public/emoji/latest/emoji-test.txt";
const MODULE_PATH = fileURLToPath(new URL("../modules/emoji-names.js", import.meta.url));
const TABLE_START = "const EMOJI_NAMES = {\n";
const REGEXP_ENTRY = /^([0-9A-F ]+?)\s*; (fully-qualified|minimally-qualified|unqualified|component)\s*# \S+ E\d+\.\d+ (.+)$/;
const REGEXP_IGNORED_CODE_POINTS = /\ufe0f|[\u{1f3fb}-\u{1f3ff}]/gu;
const REGEXP_SKIN_TONE = /skin tone$/;
const REGEXP_NAME_SEPARATORS = /[^\p{L}\p{N}]+/gu;
const REGEXP_NAME_EDGES = /^-|-$/g;
const NAME_SEPARATOR = ": ";
const DETAIL_SEPARATOR = ", ";
const SYMBOL_NAMES = [["#", "number sign"], ["*", "asterisk"]];
const EXPECTED_NAMES = [["\u{1f600}", "grinning-face"], ["\u{1f1eb}\u{1f1f7}", "flag-france"], ["\u{1f468}\u200d\u{1f3ed}", "man-factory-worker"], ["\u{1f44d}", "thumbs-up"], ["\u2764", "red-heart"]];
const MIN_ENTRY_COUNT = 1800;

const response = await fetch(LIST_URL);
if (!response.ok) {
	throw new Error("The list could not be downloaded: status " + response.status);
}
const list = await response.text();
const names = new Map();
const tonedNames = new Map();
list.split("\n").forEach(line => {
	const entry = line.match(REGEXP_ENTRY);
	if (entry) {
		const [, codePoints, status, fullName] = entry;
		const emoji = String.fromCodePoint(...codePoints.split(" ").map(codePoint => parseInt(codePoint, 16)));
		const key = emoji.replace(REGEXP_IGNORED_CODE_POINTS, "");
		const [name, details] = fullName.split(NAME_SEPARATOR);
		const detailParts = details ? details.split(DETAIL_SEPARATOR) : [];
		const untonedParts = detailParts.filter(detail => !REGEXP_SKIN_TONE.test(detail));
		if (status == "component" && !key) {
			names.set(emoji, getName(fullName));
		} else if (untonedParts.length == detailParts.length) {
			if (!names.has(key)) {
				names.set(key, getName(fullName));
			}
		} else if (!tonedNames.has(key)) {
			tonedNames.set(key, getName(untonedParts.length ? name + NAME_SEPARATOR + untonedParts.join(DETAIL_SEPARATOR) : name));
		}
	}
});
tonedNames.forEach((name, key) => {
	if (!names.has(key)) {
		names.set(key, name);
	}
});
EXPECTED_NAMES.forEach(([emoji, name]) => {
	if (names.get(emoji) != name) {
		throw new Error("Unexpected name for " + emoji + ": " + names.get(emoji) + " (expected " + name + ")");
	}
});
if (names.size < MIN_ENTRY_COUNT) {
	throw new Error("The list is too short: " + names.size + " entries");
}
names.forEach((name, emoji) => {
	if (!name || /["\\]/.test(emoji + name)) {
		throw new Error("Unexpected entry: " + JSON.stringify([emoji, name]));
	}
});
const source = readFileSync(MODULE_PATH, "utf8");
const startIndex = source.indexOf(TABLE_START);
if (startIndex == -1) {
	throw new Error("Text not found in the module: " + JSON.stringify(TABLE_START));
}
const table = Array.from(names).map(([emoji, name]) => "\t\"" + emoji + "\": \"" + name + "\"").join(",\n");
writeFileSync(MODULE_PATH, source.substring(0, startIndex) + TABLE_START + table + "\n};\n\nexport { EMOJI_NAMES };\n");

function getName(name) {
	SYMBOL_NAMES.forEach(([symbol, symbolName]) => name = name.replace(NAME_SEPARATOR + symbol, NAME_SEPARATOR + symbolName));
	return name.toLowerCase().replace(REGEXP_NAME_SEPARATORS, "-").replace(REGEXP_NAME_EDGES, "");
}
