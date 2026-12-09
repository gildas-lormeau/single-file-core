// The option `removeAlternativeMedias` removes the rules and the stylesheets written for a medium other
// than the screen. A media type is case-insensitive (Media Queries 4, §3), but the pass compared it
// with "screen", "all" and "print" as written, so `@media SCREEN` or `@media All` were taken for
// another medium and removed: the rules the page used on screen were lost. The print pass already
// lowercases the type, see print-stylesheets.js. The media attribute of an element is not concerned,
// core/index.js lowercases it when it reads it.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const IMPORT_URL = "https://example.com/a.css";
const RULE = "p{color:rgb(1,2,3)}";

let failed = false;

// The controls: a type in lowercase is kept or removed as before, so the checks below are about case.
check("a screen rule is kept", await style("@media screen{" + RULE + "}"), "@media screen{" + RULE + "}");
check("a speech rule is removed", await style("@media speech{" + RULE + "}a{color:red}"), "a{color:red}");

check("a screen rule in uppercase is kept", await style("@media SCREEN{" + RULE + "}"), "@media SCREEN{" + RULE + "}");
check("an all rule in mixed case is kept", await style("@media All{" + RULE + "}"), "@media All{" + RULE + "}");
check("only screen in uppercase is kept", await style("@media only SCREEN{" + RULE + "}"), "@media only SCREEN{" + RULE + "}");
check("a print rule in uppercase is kept with keepPrintStyleSheets", await style("@media PRINT{" + RULE + "}", { keepPrintStyleSheets: true }), "@media PRINT{" + RULE + "}");
check("a speech rule in uppercase is still removed", await style("@media SPEECH{" + RULE + "}a{color:red}"), "a{color:red}");

// A list is kept when one of its queries is for the screen, and the media list of an `@import` is
// read by the same comparison: the imported rules were lost with their import.
check("a list holding screen in uppercase is kept", await style("@media PRINT, SCREEN{" + RULE + "}"), "@media PRINT,SCREEN{" + RULE + "}");
check("an import for screen in uppercase is kept", await style("@import url(a.css) SCREEN;"), "@media SCREEN{" + RULE + "}");
check("an import for print in uppercase is still removed", await style("@import url(a.css) PRINT;a{color:red}"), "a{color:red}");

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function element(head, options) {
	const content = html("<p>body</p>", head);
	const saved = await capture({
		[PAGE_URL]: { body: content },
		[IMPORT_URL]: { body: RULE, contentType: "text/css" }
	}, { url: PAGE_URL, content, removeUnusedStyles: false, removeAlternativeMedias: true, ...options });
	return (saved.match(/<style[\s\S]*<\/style>/) || [""])[0];
}

async function style(css, options) {
	return ((await element("<style>" + css + "</style>", options)).match(/<style>([\s\S]*?)<\/style>/) || [])[1];
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
