import "./dom.js";

// removeHiddenElements saves a hidden element as an empty shell: its descendants, which the content
// script marks as removed, are taken out of the page. A selector can still read them through
// :has(): "#menu:has(.open) + p" or "section:has(.flag) > p" stopped matching once the hidden
// content was gone, and the rule was then removed as unused (measured in Chrome 158 and Firefox
// 161, 2026-12-10: two paragraphs lost their colour). When a stylesheet of the page uses :has(),
// the removed content is put back as a skeleton: the elements and their attributes, without text,
// without resources and without what a browser would load or run. The stylesheets are only known
// after they are fetched, so the content is set aside first and decided on later.
import { capture, html } from "./common.js";

const singleFile = await import("../../single-file.js");
const { helper } = singleFile;

const HIDDEN = helper.HIDDEN_CONTENT_ATTRIBUTE_NAME;
const REMOVED = helper.REMOVED_CONTENT_ATTRIBUTE_NAME;
const PAGE_URL = "https://example.com/page.html";
const SHEET_URL = "https://example.com/sheet.css";
const IMAGE_URL = "https://example.com/image.png";
const BODY =
	"<div id=\"menu\" " + HIDDEN + "><span class=\"open\" " + REMOVED + " title=\"kept\" style=\"color:red\">secret text" +
	"<img " + REMOVED + " src=\"image.png\" srcset=\"image.png 2x\"><input " + REMOVED + " value=\"typed\"><b " + REMOVED + "><i class=\"deep\" " + REMOVED + ">deeper</i></b>" +
	"<script>removed()</script><svg><circle r=\"1\"/></svg></span></div><p>after</p>";

let failed = false;

for (const [label, head, sheet] of [
	["a style element", "<style>#menu:has(.open) + p{color:green}</style>", ""],
	["a linked stylesheet", "<link rel=\"stylesheet\" href=\"sheet.css\">", "#menu:has(.open) + p{color:green}"],
	["a nested selector", "<style>#menu{&:has(.deep) + p{color:green}}</style>", ""]
]) {
	const { content, imageRequested } = await save(head, sheet);
	check("with :has() in " + label + " the hidden content is kept as elements", /<span class="?open"?[^>]*>/.test(content) && /<i class="?deep"?>/.test(content), true);
	check("without its text", content.includes("secret text") || content.includes("deeper"), false);
	check("without what it would load, show or run", /image\.png|srcset|typed|removed\(\)|<circle|color:red/.test(content) || imageRequested, false);
	check("without the marks of the capture", content.includes(REMOVED) || content.includes(HIDDEN), false);
	check("with its other attributes", /<span class="?open"? title="?kept"?>/.test(content), true);
	check("and without the class of hidden elements, which their ancestor already carries", /<(span|i|b|input|img)[^>]*sf-hidden/.test(content), false);
	check("and the rule reading it is kept", content.includes(":has("), true);
}
{
	const { content, imageRequested } = await save("<style>#menu + p{color:green}</style>", "");
	check("control: without :has() the hidden content is removed", content.includes("class=open") || content.includes("class=\"open\"") || content.includes("secret text") || imageRequested, false);
	check("control: the hidden element itself stays", /<div id="?menu"?[^>]*><\/div>/.test(content), true);
	check("control: and leaves nothing in its place", content.includes("<!---->"), false);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function save(head, sheet) {
	const page = html(BODY, head);
	let imageRequested = false;
	const content = await capture({
		[PAGE_URL]: { body: page },
		[SHEET_URL]: { body: sheet, contentType: "text/css" },
		[IMAGE_URL]: { body: new Uint8Array(8).fill(33), contentType: "image/png", onRequest: () => imageRequested = true }
	}, { url: PAGE_URL, content: page, removeHiddenElements: true, removeUnusedStyles: true, compressHTML: true });
	return { content, imageRequested };
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
