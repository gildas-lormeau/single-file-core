import "./dom.js";

// removeUnselectedElements keeps the elements the content script marked as selected, removes the
// siblings written after them and hides the siblings written before them, so that the selected
// elements keep their place in the tree for selectors and counters. Hidden used to mean display:none,
// which takes the element out of its grid as well: in a grid laid out as "auto 1fr", the item of the
// first row gone, the selected container moved up into the auto row and was given its content
// height, 0 once overflow:hidden applies, so a LinkedIn job description saved as a selection rendered
// as the page background (SingleFile#1932). A hidden sibling now keeps its box, emptied and reduced
// to nothing, and only a line break is removed from the flow, since a hidden <br> still breaks.
//
// The 12 declarations that reduce a box to nothing were written on every hidden element, about 287
// bytes each: 78 KB of the 236 KB of a selection of a Wikipedia infobox, with 271 elements before it
// (measured 2026-11-29). They are now one class and one stylesheet. An inline style won against any
// rule of the page, a class does not, so the rule is written twice: in a cascade layer, in the first
// stylesheet of the page, where an !important declaration wins against every other layer and
// against the rules outside layers, and once more with the weight of three ids for the browsers
// without layers. Measured in Chrome and Firefox against a page setting the same properties with
// !important in a layer and with four ids. Two cases keep the inline form: an element whose own
// style attribute holds an !important declaration, the only thing that still wins against the
// layer, and an element inside a shadow root, which the stylesheet of the page does not reach. The
// stylesheet is inserted at the end of the capture, so that the pass removing the declarations that
// lose in the cascade does not take the second copy for one of them.
//
// An unselected <svg> that is kept, because a stylesheet may use what it holds, was not hidden at
// all and was displayed when it sat next to the selection. It takes the class too, and becomes a
// block, since an inline box of no size still opens a line.
import { capture, html, helper } from "./common.js";

const SELECTED = helper.SELECTED_CONTENT_ATTRIBUTE_NAME;
const PAGE_URL = "https://example.com/page.html";
const PAGE = html(
	"<header class=\"top\">top</header><nav style=\"padding:4px!important\">menu</nav><svg id=\"kept\"><linearGradient id=\"paint\"/></svg><br class=\"break\">" +
	"<main " + SELECTED + "><p " + SELECTED + ">selected text</p><aside>after the selection</aside></main>" +
	"<footer>bottom</footer>",
	// a stylesheet of the page, which the one defining the class has to come before
	"<style>p{color:red}</style>");
const RESOURCES = { [PAGE_URL]: { body: PAGE } };

let failed = false;

{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, selected: true });
	const stylesheets = Array.from(content.matchAll(/<style>([^<]*)<\/style>/g)).map(match => match[1]);
	const [layerRule, rule] = (stylesheets[0] || "").split("}}");
	check("the selected text is kept", content.includes("selected text"), true);
	check("the sibling before the selection is kept in the flow, under a class", /<header class="top sf-unselected"><\/header>/.test(content), true);
	check("with no style of its own", styleOf(content, "header"), "");
	check("the class is defined in the first stylesheet of the page", content.indexOf("<style>") == content.indexOf("<style>@layer sf-unselected{"), true);
	check("in a layer", layerRule.startsWith("@layer sf-unselected{.sf-unselected{visibility:hidden!important;"), true);
	check("and outside it, with the weight of three ids", rule.startsWith(".sf-unselected:not(#_):not(#_):not(#_){visibility:hidden!important;"), true);
	[layerRule, rule].forEach((ruleText, index) => {
		check("copy " + (index + 1) + " leaves no box", /[{;]height:0!important/.test(ruleText) && /[{;]width:0!important/.test(ruleText), true);
		check("copy " + (index + 1) + " leaves no space around it", /[{;]margin:0!important/.test(ruleText) && /[{;]padding:0!important/.test(ruleText), true);
		check("copy " + (index + 1) + " does not take the element out of the flow", /display:none/.test(ruleText.split("}svg")[0]), false);
		check("copy " + (index + 1) + " makes a hidden svg a block that stays visible", /\}svg\.sf-unselected[^{]*\{display:block!important;visibility:visible!important(\}|$)/.test(ruleText), true);
	});
	check("the stylesheet is written once", stylesheets.filter(text => text.includes("sf-unselected")).length, 1);
	const nav = styleOf(content, "nav");
	check("an element with an !important style of its own keeps the inline form", /visibility:\s*hidden\s*!important/.test(nav) && /padding:\s*0(px)?\s*!important/.test(nav), true);
	check("and takes no class", /<nav[^>]*class=/.test(content), false);
	check("an unselected svg that is kept is hidden as well", /<svg id="kept" class="sf-unselected">/.test(content), true);
	check("a line break before the selection is taken out of the flow", /display:\s*none\s*!important/.test(styleOf(content, "br")), true);
	check("the sibling after the selection is removed", content.includes("after the selection"), false);
	check("the element after the selected container is removed", content.includes("<footer"), false);
	check("the selection marks are removed", content.includes(SELECTED), false);
}
{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, selected: false });
	check("control: nothing is hidden or removed without the option", content.includes(">top</header>") && content.includes("after the selection") && content.includes("bottom</footer>"), true);
	check("control: no hidden style is written", content.includes("visibility") || content.includes("sf-unselected"), false);
}
// A browser reads "! important" and "!IMPORTANT" as "!important". The test looked for the exact
// text, so an element writing the priority another way took the class, and its own declarations
// still won against the class: a box of 100px by 100px stayed on the page (measured in Chrome 158
// and Firefox 161, 2026-12-10).
{
	const page = html(
		"<header style=\"width:100px ! important\">spaced</header><nav style=\"width:100px !IMPORTANT\">upper case</nav><aside style=\"width:100px\">plain</aside>" +
		"<main " + SELECTED + ">selected text</main>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, selected: true });
	check("an element writing \"! important\" keeps the inline form", /width:\s*0(px)?\s*!important/.test(styleOf(content, "header")) && !/<header[^>]*class=/.test(content), true);
	check("an element writing \"!IMPORTANT\" keeps the inline form", /width:\s*0(px)?\s*!important/.test(styleOf(content, "nav")) && !/<nav[^>]*class=/.test(content), true);
	check("control: an element without priority takes the class", /<aside[^>]*class="?sf-unselected/.test(content), true);
}

// The stylesheet was written whenever an element of the page carried the class, selection or not, and
// was looked for as the first element of <head> only. A page using the class name for something of
// its own had that content hidden in a whole-page save, and a page saved as a selection, where the
// <meta charset> comes first, took one more copy of the stylesheet each time it was saved again
// (measured with the CLI in Chrome 158, 2026-12-10: 2 copies after the second save). It is now
// written by a save that hides something, or that found the stylesheet of an earlier save in the
// page. That one is taken out when the page is read and written again whole at the end: left to
// the passes on the styles, it lost its second copy and its svg rule (same measurement).
{
	const page = html("<p class=\"sf-unselected\">text of the page</p>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page });
	check("a whole-page save of a page using the class name writes no stylesheet", content.includes("@layer sf-unselected"), false);
	check("and keeps the element as it is", /<p class="?sf-unselected"?>text of the page<\/p>/.test(content), true);
}
{
	const countStylesheets = content => Array.from(content.matchAll(/<style>([^<]*)<\/style>/g)).filter(match => match[1].includes("@layer sf-unselected{.sf-unselected{")).length;
	const firstSave = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, selected: true });
	check("control: the first save writes the stylesheet", countStylesheets(firstSave), 1);
	const secondSave = await capture({ [PAGE_URL]: { body: firstSave } }, { url: PAGE_URL, content: firstSave });
	check("a saved selection saved again whole keeps one stylesheet", countStylesheets(secondSave), 1);
	check("and its hidden elements", /<header class="top sf-unselected"><\/header>/.test(secondSave), true);
	const thirdSave = await capture({ [PAGE_URL]: { body: firstSave } }, { url: PAGE_URL, content: firstSave, selectedElementsSelector: "p" });
	check("a saved selection saved again as a selection keeps one stylesheet", countStylesheets(thirdSave), 1);
	check("and hides what the second selection leaves out", (thirdSave.match(/sf-unselected"/g) || []).length > 1, true);
}

// A hidden sibling is still an item of a flex container, and the gap of the container is counted
// between two items whatever their size: three siblings before a selection in a column with
// gap:40px left 120 px above it (measured in Chrome 158 and Firefox 161, 2026-12-10). The page-side
// code marks a flex container with a gap that holds part of a selection, and its hidden children
// are taken out of the flow, where they keep their place for selectors and counters. A grid is not
// marked: there the hidden item keeps the selection in its cell (SingleFile#1932). The mark needs
// the computed style, so only the side of the core reading it is checked here; the whole path is
// checked through the CLI.
{
	const FLEX_GAP = helper.FLEX_GAP_ATTRIBUTE_NAME;
	const page = html(
		"<section id=\"marked\" " + SELECTED + " " + FLEX_GAP + "><header>before</header><svg id=\"sprite\"><linearGradient id=\"paint\"/></svg><br><p " + SELECTED + ">selected text</p></section>" +
		"<section id=\"plain\" " + SELECTED + "><nav>before</nav><p " + SELECTED + ">selected too</p></section>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, selected: true });
	check("a hidden child of a marked flex container is taken out of the flow", /position:\s*absolute\s*!important/.test(styleOf(content, "header")), true);
	check("and still takes the class", /<header[^>]*class="?sf-unselected/.test(content), true);
	check("a kept svg too", /position:\s*absolute\s*!important/.test(styleOf(content, "svg")), true);
	check("a line break is removed from the flow as before", /display:\s*none\s*!important/.test(styleOf(content, "br")) && !/position/.test(styleOf(content, "br")), true);
	check("control: a hidden child of another container stays in the flow", styleOf(content, "nav"), "");
	check("the mark is not written in the saved page", content.includes(FLEX_GAP), false);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function styleOf(content, tagName) {
	const match = content.match(new RegExp("<" + tagName + "[^>]*\\bstyle=\"?([^\">]*)"));
	return match ? match[1] : "";
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
