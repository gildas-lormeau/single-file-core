// An inline SVG sprite is a hidden <svg> holding one <symbol> per icon, drawn where a <use> points
// at it. A page uses a few icons and carries them all: the home page of the Twenty Seventeen demo
// (2017.wordpress.net, an IcoMoon sprite) has 52 symbols for 9 <use>, and the 43 others were 36,741
// bytes of the saved page, 47% of its markup (measured 2026-11-29, issue #331). A symbol nothing
// points at is never drawn, so removeUnusedSymbols drops it, under the option that removes hidden
// elements.
//
// What keeps a symbol: an href or xlink:href naming its id, on any element and whatever precedes the
// "#", and whatever space follows the id, which a browser strips; a reference from a symbol that is itself kept; an id on one of its descendants, because a
// gradient or a clip path defined there can be used from a stylesheet, which this pass does not read.
// Scripts can add a <use> later, so nothing is removed when they are saved with the page.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const SPRITE = "<svg style=\"display:none\">" +
	"<symbol id=\"used\" viewBox=\"0 0 8 8\"><path d=\"M0 0h1\"/></symbol>" +
	"<symbol id=\"unused\" viewBox=\"0 0 8 8\"><path d=\"M0 0h2\"/></symbol>" +
	"<symbol id=\"xlink\" viewBox=\"0 0 8 8\"><path d=\"M0 0h3\"/></symbol>" +
	"<symbol id=\"outer\" viewBox=\"0 0 8 8\"><use href=\"#inner\"/></symbol>" +
	"<symbol id=\"inner\" viewBox=\"0 0 8 8\"><path d=\"M0 0h4\"/></symbol>" +
	"<symbol id=\"dead-outer\" viewBox=\"0 0 8 8\"><use href=\"#dead-inner\"/></symbol>" +
	"<symbol id=\"dead-inner\" viewBox=\"0 0 8 8\"><path d=\"M0 0h5\"/></symbol>" +
	"<symbol id=\"gradient\" viewBox=\"0 0 8 8\"><linearGradient id=\"paint\"/><path d=\"M0 0h6\"/></symbol>" +
	"<symbol id=\"absolute\" viewBox=\"0 0 8 8\"><path d=\"M0 0h7\"/></symbol>" +
	"<symbol id=\"caf&eacute;\" viewBox=\"0 0 8 8\"><path d=\"M0 0h8\"/></symbol>" +
	"<symbol viewBox=\"0 0 8 8\"><path d=\"M0 0h9\"/></symbol>" +
	"<symbol id=\"spaced\" viewBox=\"0 0 8 8\"><path d=\"M0 0h10\"/></symbol>" +
	"</svg>";
const USES = "<svg><use href=\"#used\"/></svg>" +
	"<svg><use xlink:href=\"#xlink\"/></svg>" +
	"<svg><use href=\"#outer\"/></svg>" +
	"<svg><use href=\"" + PAGE_URL + "#absolute\"/></svg>" +
	"<svg><use href=\"#caf%C3%A9\"/></svg>" +
	"<svg><use href=\"#spaced \"/></svg>" +
	"<symbol id=\"html\">text</symbol>";
const PAGE = html(SPRITE + USES);

let failed = false;

{
	const symbols = await captureSymbols({ blockScripts: true, removeHiddenElements: true });
	check("a symbol a <use> points at is kept", symbols.includes("used"), true);
	check("a symbol nothing points at is removed", symbols.includes("unused"), false);
	check("an xlink:href counts as a reference", symbols.includes("xlink"), true);
	check("a symbol used by a kept symbol is kept", symbols.includes("outer") && symbols.includes("inner"), true);
	check("a symbol used only by a removed symbol is removed", symbols.includes("dead-outer") || symbols.includes("dead-inner"), false);
	check("a symbol holding an element with an id is kept", symbols.includes("gradient"), true);
	check("a reference written with the URL of the page counts", symbols.includes("absolute"), true);
	check("a percent-encoded reference counts", symbols.includes("café"), true);
	check("a reference with a space after the id counts", symbols.includes("spaced"), true);
	check("a symbol without an id is removed", symbols.includes(null), false);
	check("a <symbol> written outside an <svg> is not an SVG symbol and is kept", symbols.includes("html"), true);
	check("no other symbol is left", symbols.length, 9);
}

// The two switches: scripts saved with the page can add a <use> after load, as the Twenty Seventeen
// page does for one icon, and the pass belongs to the option removing hidden elements.
{
	const symbols = await captureSymbols({ blockScripts: false, removeHiddenElements: true });
	check("nothing is removed when the scripts are saved", symbols.length, 13);
}
{
	const symbols = await captureSymbols({ blockScripts: true, removeHiddenElements: false });
	check("nothing is removed when hidden elements are kept", symbols.length, 13);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function captureSymbols(options) {
	const content = await capture({ [PAGE_URL]: { body: PAGE } }, { url: PAGE_URL, content: PAGE, ...options });
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	return Array.from(doc.querySelectorAll("symbol")).map(element => element.getAttribute("id"));
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
