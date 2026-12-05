/* global URL, fetch */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const LIST_URL = "https://publicsuffix.org/list/public_suffix_list.dat";
const MODULE_PATH = fileURLToPath(new URL("../modules/public-suffixes.js", import.meta.url));
const LIST_START = "const PUBLIC_SUFFIXES = new Set(`\n";
const LIST_END = "`.split(\"\\n\")";
const EXPECTED_MARKERS = ["// ===BEGIN ICANN DOMAINS===", "// ===END ICANN DOMAINS===", "// ===BEGIN PRIVATE DOMAINS===", "// ===END PRIVATE DOMAINS==="];
const EXPECTED_RULES = ["com", "co.uk", "*.ck", "!www.ck", "github.io"];
const FORBIDDEN_CHARACTERS = ["`", "\\", "${", "\r"];
const MIN_RULE_COUNT = 9000;

const response = await fetch(LIST_URL);
if (!response.ok) {
	throw new Error("The list could not be downloaded: status " + response.status);
}
let list = await response.text();
if (!list.endsWith("\n")) {
	list += "\n";
}
const rules = new Set(list.split("\n").filter(line => !line.startsWith("//") && line.trim().length > 0));
EXPECTED_MARKERS.forEach(marker => {
	if (!list.includes(marker + "\n")) {
		throw new Error("Marker not found in the list: " + marker);
	}
});
EXPECTED_RULES.forEach(rule => {
	if (!rules.has(rule)) {
		throw new Error("Rule not found in the list: " + rule);
	}
});
FORBIDDEN_CHARACTERS.forEach(character => {
	if (list.includes(character)) {
		throw new Error("The list holds a character that a template literal would change: " + JSON.stringify(character));
	}
});
if (rules.size < MIN_RULE_COUNT) {
	throw new Error("The list is too short: " + rules.size + " rules");
}
const source = readFileSync(MODULE_PATH, "utf8");
const startIndex = getIndex(source, LIST_START) + LIST_START.length;
const endIndex = getIndex(source, LIST_END);
writeFileSync(MODULE_PATH, source.substring(0, startIndex) + list + source.substring(endIndex));

function getIndex(text, searchedText) {
	const index = text.indexOf(searchedText);
	if (index == -1 || index != text.lastIndexOf(searchedText)) {
		throw new Error("Text not found once in the module: " + JSON.stringify(searchedText));
	}
	return index;
}
