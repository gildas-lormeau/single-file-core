import "./dom.js";

// The adopted stylesheets of a document come after its other stylesheets in the cascade. They were
// saved as a <style> appended to the body, which made that element the last child of the body: the
// last element of the page no longer matched `:last-child` or `:nth-last-child()` (measured in
// Chrome 158 in a shadow root, where the same was done, 2026-12-09). They are now merged into the
// last <style> of the page when it is its last stylesheet and has no media or title, or written
// in a <style> of the head when no stylesheet sits in the body. Otherwise they are appended to the
// body as before. The shadow roots follow the same rule, which the end-to-end suite of
// single-file-cli checks, since the DOM used here does not expose the content of a template.
//
// The extensions keep a <style> of their own in the body while a page is saved, marked as an
// element of their interface and removed from the saved page. It was taken for the last stylesheet
// of the page: the adopted stylesheets were merged into it and removed with it (core 1.25.0, found
// with the extensions before they shipped that version). Such an element is not a place for them.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const SHEET_URL = "https://example.com/sheet.css";
const ADOPTED = ["p{color:red}", "p{margin:1px}"];

let failed = false;

check("merged into the last style of the head", await save("<p>text</p>", "<style>p{color:green}</style>"),
	"<head><style>p{color:green}p{color:red}p{margin:1px}</style></head><body><p>text</p></body>");
check("merged into the last style of the body", await save("<p>text</p><style>p{color:green}</style><p>last</p>", "<style>p{border:0}</style>"),
	"<head><style>p{border:0}</style></head><body><p>text</p><style>p{color:green}p{color:red}p{margin:1px}</style><p>last</p></body>");
check("in a new style of the head when the page has no stylesheet", await save("<p>text</p>", ""),
	"<head><style>p{color:red}p{margin:1px}</style></head><body><p>text</p></body>");
check("in a new style of the head after a linked stylesheet of the head", await save("<p>text</p>", "<link rel=\"stylesheet\" href=\"" + SHEET_URL + "\">"),
	"<head><style>p{color:green}</style><style>p{color:red}p{margin:1px}</style></head><body><p>text</p></body>");
check("a style left open is closed before the merge", await save("<p>text</p>", "<style>p{color:green</style>"),
	"<head><style>p{color:green}p{color:red}p{margin:1px}</style></head><body><p>text</p></body>");
check("appended to the body when the last stylesheet of the body has a media", await save("<p>text</p><style media=\"screen\">p{color:green}</style>", ""),
	"<head></head><body><p>text</p><style media=\"screen\">p{color:green}</style><style>p{color:red}p{margin:1px}</style></body>");
check("appended to the body when the last stylesheet of the body is linked", await save("<p>text</p><link rel=\"stylesheet\" href=\"" + SHEET_URL + "\">", ""),
	"<head></head><body><p>text</p><style>p{color:green}</style><style>p{color:red}p{margin:1px}</style></body>");
check("a style of the interface of the extension is not the last stylesheet of the page", await save("<p>text</p><style class=\"single-file-ui-element\">.single-file-ui-element{color:blue}</style>", "<style>p{color:green}</style>"),
	"<head><style>p{color:green}p{color:red}p{margin:1px}</style></head><body><p>text</p></body>");
check("nor a style inside an element of that interface", await save("<p>text</p><div class=\"single-file-ui-element\"><style>div{color:blue}</style></div>", ""),
	"<head><style>p{color:red}p{margin:1px}</style></head><body><p>text</p></body>");
check("control: without adopted stylesheets nothing is added", await save("<p>text</p>", "<style>p{color:green}</style>", []),
	"<head><style>p{color:green}</style></head><body><p>text</p></body>");

async function save(body, head, adoptedStyleSheets = ADOPTED) {
	const page = html(body, head);
	const content = await capture({ [PAGE_URL]: { body: page }, [SHEET_URL]: { body: "p{color:green}", contentType: "text/css" } },
		{ url: PAGE_URL, content: page, removeUnusedStyles: false, compressCSS: true, adoptedStyleSheets });
	return content.replace(/<meta[^>]*>|<link rel="?canonical[^>]*>/g, "").replace(/^.*?<html>/s, "").replace(/<\/html>.*$/s, "");
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
