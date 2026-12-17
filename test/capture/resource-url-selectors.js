import "./dom.js";

// A stylesheet can select an element by the URL of its resource: `img[src$="smile.svg"] { width: 20px }`.
// The capture replaces that URL (a data: URI in a page, a file name in an archive), so the selector
// matched nothing in the saved page and the 20px smiley was displayed at its natural size of 704px
// (SingleFile issue 439). The opposite happened as well: `img[src^="data:"]` and `img:not([src^="/"])`
// matched every saved image. The links are in the same case, since they are made absolute:
// `a[href="/"]` matched nothing and `a[href^="http"]` every link. Each of these selectors is numbered: the elements it matched get its
// number in an attribute, and the stylesheet selects the number. The URL itself is not kept, since a
// data: URI would be saved twice, and the original URLs are only saved when saveOriginalURLs is set.
// Each rule below must select in the saved page the elements it selects in the live one.
import { capture, captureArchive, frameData, helper, html, WIN_ID_ATTRIBUTE_NAME } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const FRAME_URL = "https://example.com/embed/player.html";
const FRAME_PAGE = html("<h1>player</h1>");
const SVG = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"704\" height=\"704\"></svg>";
const PLACEHOLDER = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const SELECTOR_ATTRIBUTE_NAME = "data-sf-url-selector";
const RULES = [
	["the end of a URL", "font-weight", "img[src$=\"smile.svg\"]", ["smile"]],
	["a whole URL, as written in the page", "scale", "img[src=\"/img/photo.svg\"]", ["photo"]],
	["a part of a URL, whatever its case", "opacity", "img[SRC*=\"SMILE\" i]", ["smile"]],
	["two parts of a URL", "order", "img[src^=\"/img/\"][src$=\".svg\"]", ["smile", "photo"]],
	["a negated URL", "z-index", "img:not([src^=\"/img/\"])", ["placeholder", "candidates"]],
	["a data: URI the page wrote", "flex-grow", "img[src^=\"data:\"]", ["placeholder"]],
	["a candidate of a srcset", "flex-shrink", "img[srcset*=\"wide\"]", ["candidates"]],
	["the poster of a video", "orphans", "video[poster*=\"cover\"]", ["video"]],
	["the URL of a frame", "widows", "iframe[src*=\"/embed/\"]", ["frame"]],
	["a URL in a nested rule", "tab-size", "p { img[src$=\"photo.svg\"]", ["photo"], "}"],
	["a link relative to the site", "fill-opacity", "a[href^=\"/\"]", ["local", "home"]],
	["a link to the home page", "stroke-opacity", "a[href=\"/\"]", ["home"]],
	["a link to another site", "flood-opacity", "a[href^=\"http\"]", ["external"]],
	["a link that is not to another site", "stop-opacity", "a:not([href^=\"http\"])", ["local", "home", "anchor"]],
	["a link to a part of the page", "stroke-miterlimit", "a[href^=\"#\"]", ["anchor"]],
	["the data of an object", "font-size-adjust", "object[data$=\"photo.svg\"]", ["object"]],
	["an image of an SVG", "shape-image-threshold", "image[href$=\"smile.svg\"]", ["svgimage"]],
	["control: the presence of a URL", "column-count", "img[src]", ["smile", "photo", "placeholder"]],
	["control: another attribute", "line-height", "img[alt=\"smile.svg\"]", ["photo"]]
];
const STYLES = RULES.map(([, property, selector, , suffix = ""]) => selector + " { " + property + ": 1; }" + suffix).join("");
const PAGE = html(
	"<p><img id=\"smile\" src=\"/img/smile.svg\"><img id=\"photo\" src=\"/img/photo.svg\" alt=\"smile.svg\"></p>" +
	"<img id=\"placeholder\" src=\"" + PLACEHOLDER + "\"><img id=\"candidates\" srcset=\"/img/wide.svg 2x\">" +
	"<video id=\"video\" poster=\"/img/cover.svg\"></video>" +
	"<a id=\"local\" href=\"/about\">about</a><a id=\"home\" href=\"/\">home</a><a id=\"external\" href=\"https://example.org/\">other</a><a id=\"anchor\" href=\"#top\">top</a>" +
	"<object id=\"object\" type=\"image/svg+xml\" data=\"/img/photo.svg\"></object>" +
	"<svg><image id=\"svgimage\" href=\"/img/smile.svg\"></image></svg>" +
	"<iframe id=\"frame\" src=\"/embed/player.html\" " + WIN_ID_ATTRIBUTE_NAME + "=\"0.1\"></iframe>",
	"<style>" + STYLES + "</style>");
const RESOURCES = { [PAGE_URL]: { body: PAGE } };
["smile", "photo", "wide", "cover"].forEach(name => RESOURCES["https://example.com/img/" + name + ".svg"] = { body: SVG, contentType: "image/svg+xml" });

let failed = false;

for (const removeUnusedStyles of [true, false]) {
	const label = removeUnusedStyles ? "" : " (unused styles kept)";
	checkRules(await capture(RESOURCES, getOptions({ removeUnusedStyles })), label);
}
checkRules((await captureArchive(RESOURCES, getOptions({ removeUnusedStyles: true }))).content, " (archive)");

{
	const page = html("<img id=\"smile\" src=\"/img/smile.svg\"><img id=\"photo\" src=\"/img/photo.svg\"><img id=\"placeholder\" src=\"" + PLACEHOLDER + "\">",
		"<style>[src$=\"photo.svg\"] { width: 1px; } [src^=\"data:\"] { opacity: 0; }</style>");
	const content = await capture({ ...RESOURCES, [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page });
	check("only the elements a selector matches get the attribute", ["smile", "photo", "placeholder"].map(id => parse(content).getElementById(id).getAttribute(SELECTOR_ATTRIBUTE_NAME)), [null, "0", "1"]);
	check("the URL of the page is not written", content.includes("/img/photo.svg"), false);
	check("a data: URI is written once", content.split(PLACEHOLDER).length - 1, 1);
}

{
	const page = html("<img src=\"/img/smile.svg\">", "<style>img[src] { color: red }</style>");
	const content = await capture({ ...RESOURCES, [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page });
	check("control: nothing is added to a page with no such selector", content.includes(SELECTOR_ATTRIBUTE_NAME), false);
}

{
	// css-tree reads any flag, while the browser throws on a selector it does not support: the flag
	// is `s` in Chrome 159, and `foo` in happy-dom. The rule is kept as it was written for another
	// browser, and the next one is still rewritten.
	const page = html("<img id=\"smile\" src=\"/img/smile.svg\">", "<style>img[src$=\"smile.svg\" foo] { height: 1px; } img[src$=\"smile.svg\"] { width: 1px; }</style>");
	const content = await capture({ ...RESOURCES, [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: false });
	check("a selector the browser rejects is kept", content.match(/\[src\$="smile\.svg"\s*foo\]/) != null, true);
	check("and the next one is rewritten", getSelectedIds(content, "width"), ["smile"]);
}

{
	// The content script reports the URL the browser displays, which replaces the one of the page, and
	// an image it found hidden loses its own. The selectors still read what the page wrote.
	const page = html(
		"<img id=\"relative\" src=\"/img/smile.svg\" " + helper.IMAGE_ATTRIBUTE_NAME + "=\"0\"><img id=\"hidden\" src=\"/img/photo.svg\" " + helper.IMAGE_ATTRIBUTE_NAME + "=\"1\">" +
		"<img id=\"missing\" srcset=\"/img/wide.svg 2x\" " + helper.IMAGE_ATTRIBUTE_NAME + "=\"2\"><img id=\"empty\" src=\"\" srcset=\"/img/wide.svg 2x\" " + helper.IMAGE_ATTRIBUTE_NAME + "=\"3\">",
		"<style>[src=\"/img/smile.svg\"] { width: 1px; } [src$=\"photo.svg\"] { height: 1px; } [src*=\"null\"] { opacity: 0; } [src$=\"wide.svg\"] { order: 1; } [src=\"\"] { z-index: 1; }</style>");
	const size = { pxWidth: 20, pxHeight: 20 };
	const images = [{ currentSrc: "https://example.com/img/smile.svg", size }, { currentSrc: "data:,", size: { pxWidth: 0, pxHeight: 0 } },
		{ currentSrc: "https://example.com/img/wide.svg", size }, { currentSrc: "https://example.com/img/wide.svg", size }];
	const content = await capture({ ...RESOURCES, [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, images, removeHiddenElements: true, removeUnusedStyles: false });
	check("a relative URL the content script resolved", getSelectedIds(content, "width"), ["relative"]);
	check("the URL of a hidden image", getSelectedIds(content, "height"), ["hidden"]);
	check("an image with no src is not selected by it", getSelectedIds(content, "opacity"), []);
	check("the URL displayed from a srcset is not the src", getSelectedIds(content, "order"), []);
	check("an empty src", getSelectedIds(content, "z-index"), ["empty"]);
}

{
	// SingleFile loads a deferred image itself, from `data-src` or `data-srcset`. The rule hiding it
	// until then must not apply.
	const page = html(
		"<img id=\"first\" src=\"\" data-src=\"/img/smile.svg\" " + helper.IMAGE_ATTRIBUTE_NAME + "=\"0\"><img id=\"second\" src=\"data:,\" data-src=\"/img/smile.svg\" " + helper.IMAGE_ATTRIBUTE_NAME + "=\"1\">" +
		"<img id=\"third\" srcset=\"\" data-srcset=\"/img/wide.svg 2x\"><img id=\"empty\" src=\"\">",
		"<style>img:is([src=\"\"], [src=\"data:,\"], [srcset=\"\"]) { opacity: 0; } img[src$=\"smile.svg\"] { width: 1px; } img[srcset*=\"wide\"] { height: 1px; }</style>");
	const content = await capture({ ...RESOURCES, [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, images: [{}, { currentSrc: "data:,", size: { pxWidth: 20, pxHeight: 20 } }], loadDeferredContent: true, removeUnusedStyles: true });
	check("the URL of a deferred image", getSelectedIds(content, "width"), ["first", "second"]);
	check("the srcset of a deferred image", getSelectedIds(content, "height"), ["third"]);
	check("control: the rule hiding an image with no URL", getSelectedIds(content, "opacity"), ["empty"]);
}

{
	// The second save numbers the selectors again, with the one SingleFile adds to hide the images it
	// could not fetch, such as `broken.svg` here.
	const page = PAGE.replace("<p>", "<p><img src=\"/img/broken.svg\" alt=\"\">");
	const saved = await capture({ ...RESOURCES, [PAGE_URL]: { body: page } }, { ...getOptions({ removeUnusedStyles: true }), content: page });
	checkRules(await capture({ [PAGE_URL]: { body: saved } }, { url: PAGE_URL, content: saved, removeUnusedStyles: true, removeFrames: false }), " (page saved twice)");
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function getOptions(options) {
	return { url: PAGE_URL, content: PAGE, frames: [frameData("0.1", FRAME_URL, FRAME_PAGE)], ...options };
}

function checkRules(content, label) {
	RULES.forEach(([ruleLabel, property, , expectedIds]) => check(ruleLabel + label, getSelectedIds(content, property), expectedIds));
}

// The ids the rule declaring the property selects in the saved page, none when the rule is gone. Each
// rule has a property of its own, so that the pass removing unused styles finds none overridden.
function getSelectedIds(content, property) {
	const doc = parse(content);
	const stylesheet = Array.from(doc.querySelectorAll("style")).map(element => element.textContent).join("");
	const [, selector] = stylesheet.match(new RegExp("([^{}]+)\\{\\s*" + property + ":")) || [];
	return selector ? Array.from(doc.querySelectorAll(selector)).map(element => element.id).filter(id => id) : [];
}

function parse(content) {
	return new globalThis.DOMParser().parseFromString(content, "text/html");
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
