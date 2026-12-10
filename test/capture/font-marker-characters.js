// removeUnusedFonts keeps a unicode-range face only when the page draws a character in its range, and
// the characters the browser draws are not always the characters the DOM holds. A list marker is text
// the DOM does not contain: the digits of an ordered list, the glyph of a `::marker{content:var(--g)}`
// icon. `text-transform: uppercase` draws É where the text node holds é. Measured on 2026-10-20 in
// Chrome and Firefox with the CLI: both load the digit, icon and upper-case faces and core dropped all
// three; neither loads a face for a default disc, circle or square bullet, which both engines paint as
// a shape rather than a glyph, so those report no character. The marker and the transform now report
// what the browser draws, and a counter style that cannot be enumerated reports unknown.
import { helper } from "./common.js";

let failed = false;

const doc = new globalThis.DOMParser().parseFromString("<html lang=\"en\"><body><p id=\"p\">élan</p><div lang=\"tr\"><p id=\"tr\">i</p></div></body></html>", "text/html");
const paragraph = doc.getElementById("p");
const turkish = doc.getElementById("tr");

// Markers with no content of their own: the counter style says what is drawn.
check("decimal marker reports the digits", chars(marker({ "list-style-type": "decimal" })).includes("0123456789"), true);
check("lower-roman marker reports the roman letters", chars(marker({ "list-style-type": "lower-roman" })).includes("ivxlcdm"), true);
check("upper-alpha marker reports the upper-case alphabet", chars(marker({ "list-style-type": "upper-alpha" })).includes("ABCDEFGHIJKLMNOPQRSTUVWXYZ"), true);
check("disc marker reports no character and is not unknown", marker({ "list-style-type": "disc" }), { characters: "" });
check("square marker reports no character", chars(marker({ "list-style-type": "square" })), "");
check("none marker reports no character", chars(marker({ "list-style-type": "none" })), "");
check("a string marker reports the string", chars(marker({ "list-style-type": "\"→\"" })), "→");
check("a custom counter style is unknown", marker({ "list-style-type": "my-style" }).unknown, true);
check("symbols() is unknown", marker({ "list-style-type": "symbols(cyclic \"*\" \"†\")" }).unknown, true);

// Markers with content: the content is what is drawn, like any pseudo-element.
check("marker content reports its glyph", chars(marker({ "list-style-type": "disc" }, { content: "\"\"" })), "");
check("marker content: none reports no character", chars(marker({ "list-style-type": "decimal" }, { content: "none" })), "");
check("marker content with counter() is unknown", marker({ "list-style-type": "decimal" }, { content: "counter(item) \". \"" }).unknown, true);

// `content: "x" / "alt"` gives an alternative text for speech after the slash (CSS Generated Content
// 3, 1.2): only the part before the slash is drawn. Font Awesome 7 writes every icon as
// `content: var(--fa) / ""`, which computes to `"\f002" / ""` (measured in Chrome on 2026-12-03 on
// smithsonianmag.com). The slash used to make the drawn characters unknown, so every unicode-range
// subset of the family was kept: 40 faces for 15 icons on that page.
check("an alternative text does not make the content unknown", pseudo("\"\uf002\" / \"\""), { characters: "\uf002", unknown: false });
check("the alternative text is not drawn", pseudo("\"→\" / \"next\""), { characters: "→", unknown: false });
check("an alternative text with counter() and attr() is not drawn either", pseudo("\"→\" / counter(item) attr(title)"), { characters: "→", unknown: false });
check("a slash inside a string is not a separator", pseudo("\"a/b\""), { characters: "a/b", unknown: false });
check("a slash inside a string before an alternative text", pseudo("'a/b' / \"c\""), { characters: "a/b", unknown: false });
check("a slash inside url() is not a separator", pseudo("url(\"https://example.com/a/b.png\") \"x\" / \"alt\"").unknown, false);
check("an escaped quote does not end the string", pseudo("\"a\\\"/b\" / \"c\"").characters, "a\\\"/b");
check("control: a counter() before the slash is still unknown", pseudo("counter(item) \"x\" / \"alt\"").unknown, true);
check("control: content without alternative text is unchanged", pseudo("\"x\" \"y\""), { characters: "xy", unknown: false });

// text-transform on the element, on a pseudo-element and on a marker.
check("uppercase text reports the upper-case characters", chars(elementCharacters({ "text-transform": "uppercase" })).includes("ÉLAN"), true);
check("and still reports the source characters", chars(elementCharacters({ "text-transform": "uppercase" })).includes("élan"), true);
check("capitalize reports the upper-case characters", chars(elementCharacters({ "text-transform": "capitalize" })).includes("É"), true);
check("lowercase reports the lower-case characters", chars(helper.getElementCharacters(globalThis, turkish, style({ "text-transform": "lowercase" }))).includes("i"), true);
check("uppercase follows the element's lang", chars(helper.getElementCharacters(globalThis, turkish, style({ "text-transform": "uppercase" }))).includes("İ"), true);
check("full-width reports the full-width forms", chars(elementCharacters({ "text-transform": "full-width" })).includes("ｌａｎ"), true);
check("a transform that cannot be enumerated is unknown", elementCharacters({ "text-transform": "full-size-kana" }).unknown, true);
check("control: no transform reports the text as is", elementCharacters({ "text-transform": "none" }), { characters: "élan" });
check("a pseudo-element content is transformed too", chars(helper.getPseudoElementCharacters(style({ content: "\"é\"", "text-transform": "uppercase" }), paragraph)).includes("É"), true);
check("a marker is transformed too", chars(marker({ "list-style-type": "lower-alpha" }, { content: "normal", "text-transform": "uppercase" })).includes("A"), true);

// A counter style that runs out of its range falls back to decimal, and a negative number takes a
// minus sign: "upper-roman" starting at 4998 draws "4998." and a list starting at -2 draws "-2.".
// The digits and the sign are reported with every counter style that draws text
check("a roman marker reports the digits it falls back to", chars(marker({ "list-style-type": "upper-roman" })).includes("0123456789"), true);
check("a decimal marker reports the minus sign", chars(marker({ "list-style-type": "decimal" })).includes("-"), true);
check("control: a disc marker still reports no character", chars(marker({ "list-style-type": "disc" })), "");

// "uppercase full-width" draws the full-width capitals: the full-width forms of the source text
// alone were reported
check("uppercase full-width reports the full-width capitals", chars(elementCharacters({ "text-transform": "uppercase full-width" })).includes("ＬＡＮ"), true);
check("in either order", chars(elementCharacters({ "text-transform": "full-width uppercase" })).includes("ＬＡＮ"), true);
check("control: full-width alone reports no capital", chars(elementCharacters({ "text-transform": "full-width" })).includes("ＬＡＮ"), false);

// ::first-letter and ::first-line cover the text of the descendants of their element, and can have
// a font and a text-transform of their own. They were given the characters of the text nodes of the
// element itself, transformed with its style: "<p><span>élan</span></p>" reported nothing for the
// font of the first letter. When their style differs from the one of the element, the whole text
// is reported, with their own transform
{
	const nestedDocument = new globalThis.DOMParser().parseFromString("<html><body><p id=\"n\"><span>élan</span> vital</p><input id=\"i\" placeholder=\"hint\"></body></html>", "text/html");
	const nested = nestedDocument.getElementById("n");
	const input = nestedDocument.getElementById("i");
	// the element classes of the test DOM, which the reader of the text nodes tests the children against
	const win = { HTMLElement: Object.getPrototypeOf(nested.constructor), SVGElement: class { } };
	globalThis.HTMLElement = globalThis.HTMLElement || win.HTMLElement;
	globalThis.SVGElement = globalThis.SVGElement || win.SVGElement;
	const own = helper.getElementCharacters(win, nested, style({ "font-family": "A", "text-transform": "none" }));
	const textPseudo = pseudoStyle => helper.getTextPseudoElementCharacters(nested, style({ "font-family": "A", "text-transform": "none" }), style(pseudoStyle), own);
	check("control: the element reports its own text nodes", chars(own), " vital");
	check("a first letter in another font reports the text of the descendants", chars(textPseudo({ "font-family": "B", "text-transform": "none" })).includes("élan"), true);
	check("a first letter with its own transform reports the transformed text", chars(textPseudo({ "font-family": "A", "text-transform": "uppercase" })).includes("ÉLAN"), true);
	check("control: a first letter styled as its element reports what the element does", textPseudo({ "font-family": "A", "text-transform": "none" }), own);
	check("a placeholder with a transform reports the transformed text", chars(helper.getPlaceholderCharacters(input, style({ "text-transform": "uppercase" }))).includes("HINT"), true);
	check("control: a placeholder without a transform reports its text", helper.getPlaceholderCharacters(input, style({ "text-transform": "none" })), { characters: "hint" });
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function marker(elementStyle, markerStyle = { content: "normal" }) {
	return helper.getMarkerCharacters(style({ "text-transform": "none", ...markerStyle }), style({ "text-transform": "none", ...elementStyle }), paragraph);
}

function pseudo(content) {
	return helper.getPseudoElementCharacters(style({ content, "text-transform": "none" }), paragraph);
}

function elementCharacters(elementStyle) {
	return helper.getElementCharacters(globalThis, paragraph, style(elementStyle));
}

function style(properties) {
	return { getPropertyValue: name => properties[name] === undefined ? "" : properties[name] };
}

function chars(drawnCharacters) {
	return drawnCharacters.characters;
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
