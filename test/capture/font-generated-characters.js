import "./dom.js";
import { Window } from "npm:happy-dom@21.0.4";

// removeUnusedGlyphs empties the glyphs of the characters the page does not draw, and the
// characters a browser draws are not all in the DOM (see font-marker-characters.js). Six cases
// where a glyph the page displayed was emptied, or one it did not display was kept, each measured
// on 2026-12-09 with Georgia in Chrome 158 and Firefox 161 by comparing a screenshot of the page
// with one of the saved page, before and after the fix:
// - a newline, a tab or a form feed of the text is drawn as a space, which was not recorded: the
//   space came from the next font, with another width;
// - `text-overflow: ellipsis` and `-webkit-line-clamp` draw "…", or three full stops when the font
//   has none;
// - `hyphens: auto`, and a soft hyphen of the text, draw "‐" or "-" at the end of a line;
// - `font-variant-caps: small-caps` draws capitals for lowercase letters;
// - a submit or reset button without a value, a file input and its button are labelled by the
//   browser, in its own language: the font they use is left whole;
// - the content of html::before and html::after was recorded with removeUnusedFonts only.
// And the value of a password field was recorded although it is never saved: the font of the
// saved page kept exactly the glyphs of the password.
const singleFile = await import("../../single-file.js");
const { helper } = singleFile;

let failed = false;

const doc = new globalThis.DOMParser().parseFromString("<html lang=\"en\"><body><p id=\"lines\">ab\ncd</p><p id=\"plain\">abcd</p><p id=\"soft\">in­side</p><div lang=\"tr\"><p id=\"tr\">i</p></div></body></html>", "text/html");

check("a newline in the text reports a space", chars("lines", {}).includes(" "), true);
check("control: a text without one reports no space", chars("plain", {}).includes(" "), false);
check("text-overflow: ellipsis reports the ellipsis and the full stop", ["…", "."].every(character => chars("plain", { "text-overflow": "ellipsis" }).includes(character)), true);
check("a string given to text-overflow is reported", chars("plain", { "text-overflow": "\"~\"" }).includes("~"), true);
check("-webkit-line-clamp reports the ellipsis", chars("plain", { "-webkit-line-clamp": "2" }).includes("…"), true);
check("control: text-overflow: clip reports nothing more", chars("plain", { "text-overflow": "clip", "-webkit-line-clamp": "none" }), "abcd");
check("hyphens: auto reports the two hyphens", ["‐", "-"].every(character => chars("plain", { hyphens: "auto" }).includes(character)), true);
check("a soft hyphen in the text reports them too", ["‐", "-"].every(character => chars("soft", { hyphens: "manual" }).includes(character)), true);
check("hyphenate-character is reported", chars("plain", { hyphens: "auto", "hyphenate-character": "\"=\"" }).includes("="), true);
check("control: hyphens: none reports no hyphen", chars("soft", { hyphens: "none" }).includes("-"), false);
check("control: hyphens: manual without a soft hyphen reports none", chars("plain", { hyphens: "manual" }).includes("-"), false);
check("small-caps reports the capitals", chars("plain", { "font-variant-caps": "small-caps" }).includes("ABCD"), true);
check("and still the source characters", chars("plain", { "font-variant-caps": "small-caps" }).includes("abcd"), true);
check("small-caps follows the lang of the element", chars("tr", { "font-variant-caps": "all-small-caps" }).includes("İ"), true);
check("control: font-variant-caps: normal reports the text as is", chars("plain", { "font-variant-caps": "normal" }), "abcd");

// The form controls and the root element go through the whole walk of the page: the computed
// styles are given by the table below, the test DOM computes none of these.
const window = new Window();
const document = window.document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.SVGElement = window.SVGElement;
document.body.innerHTML = "<input id=\"password\" type=\"password\" placeholder=\"p\"><input id=\"submit\" type=\"submit\"><input id=\"valued\" type=\"submit\" value=\"Go\">" +
	"<input id=\"reset\" type=\"reset\"><input id=\"file\" type=\"file\"><input id=\"text\" type=\"text\">";
document.getElementById("password").value = "QJ";
document.getElementById("text").value = "typed";
const FAMILIES = { "password": "password", "submit": "submit", "valued": "valued", "reset": "reset", "file": "file", "file::file-selector-button": "file-button", "text": "text", "html:before": "root" };
window.getComputedStyle = (element, pseudoElement) => {
	const key = (element == document.documentElement ? "html" : element.id) + (pseudoElement || "");
	const properties = { "font-family": FAMILIES[key] || "", "font-style": "normal", display: "inline", content: key == "html:before" ? "\"R\"" : "normal" };
	return { getPropertyValue: name => properties[name] === undefined ? "" : properties[name] };
};
for (const options of [{ removeUnusedGlyphs: true }, { removeUnusedFonts: true }]) {
	const label = options.removeUnusedGlyphs ? " (removeUnusedGlyphs alone)" : " (removeUnusedFonts alone)";
	const { usedFontsCharacters, markedElements } = helper.preProcessDoc(document, window, options);
	helper.postProcessDoc(document, markedElements);
	const buckets = new Map(usedFontsCharacters.map(([fontFamily, , ranges, unknown]) => [fontFamily, { characters: getCharacters(ranges), unknown }]));
	check("the value of a password field is not reported, its placeholder is" + label, buckets.get("password"), { characters: "p", unknown: 0 });
	check("a submit button without a value is unknown" + label, buckets.get("submit") && buckets.get("submit").unknown, 1);
	check("a reset button without a value is unknown" + label, buckets.get("reset") && buckets.get("reset").unknown, 1);
	check("control: a submit button with a value reports it" + label, buckets.get("valued"), { characters: "Go", unknown: 0 });
	check("a file input is unknown" + label, buckets.get("file") && buckets.get("file").unknown, 1);
	check("and so is its button" + label, buckets.get("file-button") && buckets.get("file-button").unknown, 1);
	check("control: a text field reports its value" + label, buckets.get("text"), { characters: "depty", unknown: 0 });
	check("the content of html::before is reported" + label, buckets.get("root"), { characters: "R", unknown: 0 });
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function chars(id, properties) {
	const style = { getPropertyValue: name => properties[name] === undefined ? "" : properties[name] };
	return helper.getElementCharacters(globalThis, doc.getElementById(id), style).characters;
}

function getCharacters(ranges) {
	let characters = "";
	ranges.forEach(([from, to]) => {
		for (let charCode = from; charCode <= to; charCode++) {
			characters += String.fromCodePoint(charCode);
		}
	});
	return characters;
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
