// What a selection save does with the inline SVG images outside the selection. An <svg> can hold what
// the selected content draws with: the symbols of a sprite, a shape a <use> points at, a gradient.
// So an unselected <svg> was always kept whole, and so was every block holding one, hidden. Measured
// on a selection of the README of a GitHub repository page (2026-11-29): 93 icons outside the
// selection, 61 KB, in 413 hidden elements. An unselected <svg> written next to the selection was
// even still displayed, since an <svg> is not hidden.
//
// removeUnreferencedSVGElements removes an unselected <svg> unless the content that stays needs it:
// an href, xlink:href, url(#id) or aria-labelledby of a selected element, or of an <svg> that is kept,
// names an id inside it. The references of the hidden blocks do not count. An <svg> holding a <style>,
// a <link>, or something a stylesheet can use by id (gradient, pattern, filter, clip path, mask,
// marker) is kept as before, because the stylesheets are not read at that point.
//
// The <svg> holding a <style> is not covered here: the parser of the test DOM loses what follows a
// <style> written inside an <svg>. It was checked in Chrome and Firefox when the pass was written.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const SELECTED = "data-single-file-selected-content=\"\"";
const SPRITE = "<svg id=\"sprite\" style=\"display:none\">" +
	"<symbol id=\"icon-selected\" viewBox=\"0 0 8 8\"><path d=\"M0 0h1\"/></symbol>" +
	"<symbol id=\"icon-menu\" viewBox=\"0 0 8 8\"><path d=\"M0 0h2\"/></symbol>" +
	"</svg>";
const BEFORE = "<svg id=\"sibling-before\"><rect width=\"9\" height=\"9\"/></svg>" +
	"<nav id=\"nav\"><a href=\"#chain-dead\">menu</a><svg id=\"menu-icon\"><use href=\"#icon-menu\"/></svg></nav>" +
	"<svg id=\"shapes\"><g id=\"shape\"><circle r=\"4\"/></g></svg>" +
	"<svg id=\"chain-kept\"><g id=\"chain-entry\"><use href=\"#chain-target\"/></g></svg>" +
	"<svg id=\"chain-target-holder\"><path id=\"chain-target\" d=\"M0 0h3\"/></svg>" +
	"<svg id=\"chain-dead\"><use href=\"#chain-dead-target\"/></svg>" +
	"<svg id=\"chain-dead-target-holder\"><path id=\"chain-dead-target\" d=\"M0 0h4\"/></svg>" +
	"<svg id=\"gradient\"><linearGradient id=\"paint\"/></svg>" +
	"<svg id=\"route-holder\"><path id=\"route\" d=\"M0 0h5\"/></svg>" +
	"<svg id=\"titled\"><desc id=\"label\">label</desc></svg>" +
	"<svg id=\"self\"><path id=\"self-shape\" d=\"M0 0h6\"/><use href=\"#self-shape\"/></svg>";
const SELECTION = "<main " + SELECTED + ">" +
	"<svg id=\"selected-svg\" " + SELECTED + "><use " + SELECTED + " href=\"#icon-selected\"/></svg>" +
	"<svg id=\"selected-use\" " + SELECTED + "><use " + SELECTED + " xlink:href=\"#shape\"/><use " + SELECTED + " href=\"#chain-entry\"/></svg>" +
	"<svg id=\"selected-empty\" " + SELECTED + "></svg>" +
	"<p " + SELECTED + " style=\"offset-path:url(#route)\" aria-labelledby=\"other label\">selected</p>" +
	"</main>";
const AFTER = "<footer id=\"footer\"><svg id=\"footer-icon\"><rect width=\"9\" height=\"9\"/></svg></footer>" +
	"<svg id=\"sibling-after\"><rect width=\"9\" height=\"9\"/></svg>";
const PAGE = html(SPRITE + BEFORE + SELECTION + AFTER).replace("<body", "<body " + SELECTED).replace("<html", "<html " + SELECTED);

let failed = false;

{
	const doc = await captureDocument({ selected: true });
	check("an svg next to the selection is removed", has(doc, "sibling-before") || has(doc, "sibling-after"), false);
	check("an svg in a block before the selection is removed", has(doc, "menu-icon"), false);
	check("the block before the selection stays, hidden", has(doc, "nav"), true);
	check("the block after the selection goes with its svg", has(doc, "footer"), false);
	check("a selected svg is kept", has(doc, "selected-svg") && has(doc, "selected-use") && has(doc, "selected-empty"), true);
	check("the sprite a selected <use> points at is kept", has(doc, "sprite"), true);
	check("an svg referenced with xlink:href is kept", has(doc, "shapes"), true);
	check("an svg referenced by a kept svg is kept", has(doc, "chain-kept") && has(doc, "chain-target-holder"), true);
	check("an svg referenced only by a removed svg is removed", has(doc, "chain-dead") || has(doc, "chain-dead-target-holder"), false);
	check("an svg holding a gradient with an id is kept", has(doc, "gradient"), true);
	check("an svg referenced by url() in an attribute is kept", has(doc, "route-holder"), true);
	check("an svg referenced by aria-labelledby is kept", has(doc, "titled"), true);
	check("an svg that only references itself is removed", has(doc, "self"), false);
	check("both symbols are still there without the hidden elements option", doc.querySelectorAll("symbol").length, 2);
}

// With the option removing hidden elements, the symbol only the removed menu icon pointed at goes
// as well: this is the case issue #331 reported, the icons of a menu outside the selection.
{
	const doc = await captureDocument({ selected: true, removeHiddenElements: true, blockScripts: true });
	const symbols = Array.from(doc.querySelectorAll("symbol")).map(element => element.getAttribute("id"));
	check("the symbol of an icon outside the selection is removed", symbols.join(), "icon-selected");
}

// The control: a save of the whole page removes none of them.
{
	const doc = await captureDocument({});
	check("nothing is removed when the whole page is saved", doc.querySelectorAll("svg").length, 17);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function captureDocument(options) {
	const content = await capture({ [PAGE_URL]: { body: PAGE } }, { url: PAGE_URL, content: PAGE, ...options });
	return new globalThis.DOMParser().parseFromString(content, "text/html");
}

function has(doc, id) {
	return Boolean(doc.getElementById(id));
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
