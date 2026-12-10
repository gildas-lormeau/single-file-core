import "./dom.js";

// A <use> can reference a whole SVG file, <use href="icon.svg">, which draws the root element of
// the file (Chrome 157 does, measured 2026-11-12). The file was written into the attribute as
// "data:image/svg+xml," followed by its raw text: a "#" in the markup cut the URL, the URL parser
// dropped the tabs and newlines, and no browser draws a <use> pointing at a data URI anyway, so
// the image was lost. The root is now inlined in a <defs> next to the <use>, under a generated id.
// A fragment that is not a <symbol>, <use href="shapes.svg#group">, was inserted as it was and
// would have been drawn a second time at its own position: it goes into a <defs> as well.
//
// What a browser draws for such a <use> also needs what the file holds around the fragment
// (Chrome 158, 2026-12-10: a shape coloured by a class of the file was saved black, a shape filled
// with a gradient of the file was not drawn, an <image> of the file was a broken image):
// - the rules of the <style> elements of the file, limited to the inlined element. A rule reaches
//   the copy a <use> draws only through the referenced element itself, so ".tint" becomes
//   "#id:is(.tint), #id :is(.tint)" (checked in Chrome and Firefox). The <style> element is
//   written after the stylesheets of the page are, which would empty it;
// - the definitions the fragment or these rules reference, through a chain too;
// - ids of their own, "sf-svg-N" for the fragment and "sf-svg-N-" before the others, with the
//   references that go with them, since the page or another file can use the same ids;
// - the images of the file, fetched from its address.
// A fragment used several times is inlined once, in the <svg> of its first <use>: a page drawing
// one icon of a file fifty times carried fifty copies. A <symbol> draws from an <svg> that is not
// displayed, with its rules, its text and its images, but a gradient, a pattern, a clip path, a
// mask, a filter or a marker defined there does not (Chrome 158 and Firefox 161). So a fragment
// holding or referencing one of these is shared inside its own <svg> only. Nothing is shared
// across <svg> elements when the scripts are saved, since a script can remove the first one.
// Firefox 161 does not apply the styles of the file to the live page, nor draws its images.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const ICON_URL = "https://example.com/icon.svg";
const SHAPES_URL = "https://example.com/shapes.svg";
const ICON = "<svg xmlns=\"http://www.w3.org/2000/svg\"\n\twidth=\"40\" height=\"40\">\n\t<rect width=\"40\" height=\"40\" fill=\"#ff0000\"/>\n</svg>\n";
const STYLED_URL = "https://example.com/assets/styled.svg";
const PICTURE_URL = "https://example.com/assets/picture.png";
const STYLED = "<svg xmlns=\"http://www.w3.org/2000/svg\" id=\"root\"><style>@import url(other.css);.tint{fill:red}#mark,.tint::selection{stroke:url(#paint)}" +
	"@media print{.tint{fill:blue}}@keyframes spin{to{rotate:1turn}}.outer{.inner{fill:green}}</style>" +
	"<defs><linearGradient id=\"shade\" href=\"#base\"/><linearGradient id=\"base\"/><linearGradient id=\"paint\"/><linearGradient id=\"unused\"/></defs>" +
	"<symbol id=\"icon\"><rect id=\"mark\" class=\"tint\" fill=\"url(#shade)\"/><image href=\"picture.png\"/><use href=\"#mark\"/></symbol>" +
	"<symbol id=\"plain\"><use href=\"#root\"/></symbol></svg>";
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x21, 0x21]);
const SHAPES = "<svg xmlns=\"http://www.w3.org/2000/svg\"><symbol id=\"star\"><path d=\"M0 0h9v9z\"/></symbol><g id=\"group\"><circle r=\"5\"/></g></svg>";
const PAGE = html("<svg id=\"whole\" width=\"40\" height=\"40\"><use href=\"" + ICON_URL + "\"/></svg>" +
	"<svg id=\"second\" width=\"40\" height=\"40\"><use id=\"sf-svg-0\" href=\"" + ICON_URL + "\"/></svg>" +
	"<svg id=\"symbol\"><use href=\"" + SHAPES_URL + "#star\"/></svg>" +
	"<svg id=\"fragment\"><use href=\"" + SHAPES_URL + "#group\"/></svg>" +
	"<svg id=\"styled\"><linearGradient id=\"shade\"/><g><use href=\"" + STYLED_URL + "#icon\"/></g><use xlink:href=\"" + STYLED_URL + "#icon\"/></svg>" +
	"<svg id=\"styled-again\"><use href=\"" + STYLED_URL + "#icon\"/></svg>" +
	"<svg id=\"styled-whole\"><use href=\"" + STYLED_URL + "\"/></svg>" +
	"<p class=\"tint\">text of the page</p>");

let failed = false;

const content = await capture({
	[PAGE_URL]: { body: PAGE },
	[ICON_URL]: { body: ICON, contentType: "image/svg+xml" },
	[SHAPES_URL]: { body: SHAPES, contentType: "image/svg+xml" },
	[STYLED_URL]: { body: STYLED, contentType: "image/svg+xml" },
	[PICTURE_URL]: { body: PNG_BYTES, contentType: "image/png" }
}, { url: PAGE_URL, content: PAGE });
const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
const wholeSVG = doc.getElementById("whole");
const wholeUse = wholeSVG.querySelector(":scope > use");
const wholeTarget = wholeSVG.querySelector(":scope > defs > svg");
check("no <use> points at a data URI", content.includes("data:image/svg+xml,<svg"), false);
check("the root of the file is inlined in a <defs>", Boolean(wholeTarget), true);
check("the <use> references it by id", wholeUse.getAttribute("href"), "#" + (wholeTarget && wholeTarget.getAttribute("id")));
check("the inlined root keeps its content", wholeTarget && wholeTarget.querySelector("rect").getAttribute("fill"), "#ff0000");
check("the inlined root keeps its size", wholeTarget && wholeTarget.getAttribute("width"), "40");
const ids = Array.from(doc.querySelectorAll("[id]")).map(element => element.getAttribute("id"));
check("the generated ids are unique in the page", new Set(ids).size, ids.length);
const symbolSVG = doc.getElementById("symbol");
const symbolTarget = symbolSVG.querySelector(":scope > defs > symbol");
check("a <symbol> fragment is inserted in a <defs>", Boolean(symbolTarget), true);
check("under a generated id", /^sf-svg-\d+$/.test(symbolTarget && symbolTarget.getAttribute("id")), true);
check("its <use> references it", symbolSVG.querySelector(":scope > use").getAttribute("href"), "#" + (symbolTarget && symbolTarget.getAttribute("id")));
check("a file without styles brings no <style>", Boolean(symbolSVG.querySelector("style")), false);
const fragmentSVG = doc.getElementById("fragment");
check("a <g> fragment is inserted in a <defs>", Boolean(fragmentSVG.querySelector(":scope > defs > g")), true);
check("a <g> fragment is not drawn in place", Boolean(fragmentSVG.querySelector(":scope > g")), false);

// The parser of the test DOM loses what follows a <style> written inside an <svg>, so the saved
// markup of the styled cases is read as text.
const styledMarkup = content.substring(content.indexOf("<svg id=\"styled\""), content.indexOf("<svg id=\"styled-again\""));
const againMarkup = content.substring(content.indexOf("<svg id=\"styled-again\""), content.indexOf("<svg id=\"styled-whole\""));
const wholeMarkup = content.substring(content.indexOf("<svg id=\"styled-whole\""), content.indexOf("<p class=\"tint\""));
const styledId = (styledMarkup.match(/<symbol id="(sf-svg-\d+)"/) || [])[1];
const styledRules = (styledMarkup.match(/<style>(.*?)<\/style>/) || [])[1] || "";
check("a fragment used twice in one <svg> is inlined once", countMatches(styledMarkup, /<symbol /g), 1);
check("both <use> reference it, by href and by xlink:href", [styledMarkup.includes("<g><use href=\"#" + styledId + "\">"), styledMarkup.includes("<use xlink:href=\"#" + styledId + "\">")], [true, true]);
check("a rule of the file is limited to the inlined element", styledRules.includes("#" + styledId + ":is(.tint),#" + styledId + " :is(.tint){fill:red}"), true);
check("a rule with a pseudo-element is prefixed, with its ids renamed", styledRules.includes("#" + styledId + " #" + styledId + "-mark,#" + styledId + " .tint::selection{stroke:url(#" + styledId + "-paint)}"), true);
check("a rule inside @media is limited too", styledRules.includes("@media print{#" + styledId + ":is(.tint),#" + styledId + " :is(.tint){fill:blue}}"), true);
check("a rule nested in a rule is left to its parent", styledRules.includes("#" + styledId + ":is(.outer),#" + styledId + " :is(.outer){.inner{fill:green}}"), true);
check("@keyframes is kept as it is", styledRules.includes("@keyframes spin{to{rotate:1turn}}"), true);
check("@import is left out", styledRules.includes("@import"), false);
check("no rule of the file can reach the page", /(^|\})\.tint/.test(styledRules), false);
check("the definitions referenced by the fragment and by the rules come with it", ["shade", "base", "paint"].map(id => styledMarkup.includes("<lineargradient id=\"" + styledId + "-" + id + "\"")), [true, true, true]);
check("an unreferenced definition does not", styledMarkup.includes("-unused"), false);
check("the references follow the new ids", [styledMarkup.includes("fill=\"url(#" + styledId + "-shade)\""), styledMarkup.includes("id=\"" + styledId + "-shade\" href=\"#" + styledId + "-base\""), styledMarkup.includes("<use href=\"#" + styledId + "-mark\">")], [true, true, true]);
check("the gradient of the page with the same id is untouched", styledMarkup.includes("<lineargradient id=\"shade\">"), true);
check("the image of the file is fetched from its address", styledMarkup.includes("<image href=\"data:image/png;base64,"), true);
const againId = (againMarkup.match(/<symbol id="(sf-svg-\d+)"/) || [])[1];
check("another <svg> gets its own copy, under another id", Boolean(againId) && againId != styledId, true);
const wholeStyledId = (wholeMarkup.match(/<svg xmlns="[^"]+" id="(sf-svg-\d+)"/) || [])[1];
check("the root of a file with an id takes the generated id", Boolean(wholeStyledId), true);
check("and a reference to the root inside the file follows", wholeMarkup.includes("<symbol id=\"" + wholeStyledId + "-plain\"><use href=\"#" + wholeStyledId + "\">"), true);
check("its rules are written in the <defs>, not left in the root", [countMatches(wholeMarkup, /<style>/g), wholeMarkup.includes("<defs><style>#" + wholeStyledId + ":is(.tint)")], [1, true]);
const allIds = Array.from(content.matchAll(/ id="([^"]+)"/g)).map(match => match[1]);
check("every id is still unique in the page", new Set(allIds).size, allIds.length);

// One copy for the page, or one for each <svg>.
{
	const PLAIN_URL = "https://example.com/plain.svg";
	const PLAIN = "<svg xmlns=\"http://www.w3.org/2000/svg\"><style>.dot{fill:red}</style><symbol id=\"dot\"><circle class=\"dot\" r=\"2\"/></symbol>" +
		"<symbol id=\"clipped\"><clipPath id=\"clip\"><rect width=\"1\" height=\"1\"/></clipPath><circle clip-path=\"url(#clip)\" r=\"2\"/></symbol></svg>";
	const page = html("<svg id=\"a\"><use href=\"" + PLAIN_URL + "#dot\"/></svg><svg id=\"b\"><g><use href=\"" + PLAIN_URL + "#dot\"/></g></svg><svg id=\"c\"><use href=\"" + PLAIN_URL + "#dot\"/></svg>" +
		"<svg id=\"d\"><use href=\"" + PLAIN_URL + "#clipped\"/></svg><svg id=\"e\"><use href=\"" + PLAIN_URL + "#clipped\"/><use href=\"" + PLAIN_URL + "#clipped\"/></svg>");
	const resources = { [PAGE_URL]: { body: page }, [PLAIN_URL]: { body: PLAIN, contentType: "image/svg+xml" } };
	const shared = await capture(resources, { url: PAGE_URL, content: page, blockScripts: true });
	const references = Array.from(shared.matchAll(/<use href="(#sf-svg-\d+)"/g)).map(match => match[1]);
	check("a plain symbol used in three <svg> is inlined once", countMatches(shared, /<circle class="dot"/g), 1);
	check("with its rules once", countMatches(shared, /<svg id="a"><defs><style>[^<]*:is\(\.dot\)\{fill:red\}/g) + countMatches(shared, /<svg id="[bc]">(<g>)?<defs>/g), 1);
	check("in the <svg> of the first <use>", /<svg id="a"><defs><style>/.test(shared), true);
	check("and the three <use> reference it", [references[0] == references[1], references[1] == references[2]], [true, true]);
	check("a symbol holding a clip path is inlined in each <svg>", countMatches(shared, /<clippath /g), 2);
	check("once for the two <use> of the same <svg>", [references[3] != references[4], references[4] == references[5]], [true, true]);
	const kept = await capture(resources, { url: PAGE_URL, content: page, blockScripts: false });
	check("with the scripts saved each <svg> keeps its own copy", countMatches(kept, /<circle class="dot"/g), 3);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function countMatches(text, pattern) {
	return (text.match(pattern) || []).length;
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
