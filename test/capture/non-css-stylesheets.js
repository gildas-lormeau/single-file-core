import "./dom.js";

// A <style> element is a stylesheet only without a type or with the type "text/css" (HTML, "the
// style element", update a style block); a <link rel="stylesheet"> also accepts parameters after
// the type. Any other type, `text/less` for a preprocessor or `text/css; charset=utf-8` on a style
// element, is ignored by browsers. Such elements were read as stylesheets: their rules took part
// in the cascade computed by the removal of unused styles, which removed the declarations they
// seemed to override, and a link of another type was inlined as an active <style> (measured in
// Chrome 158 with default options, 2026-12-09). A style element of another type is now saved
// untouched and a link of another type is left out.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const SHEET_URL = "https://example.com/sheet.css";
const RESOURCES = { [SHEET_URL]: { body: "p{color:red}", contentType: "text/css" } };

let failed = false;

for (const removeUnusedStyles of [true, false]) {
	const label = removeUnusedStyles ? "" : " (unused styles kept)";
	check("a style element of another type is saved untouched" + label, await save("<style type=\"text/less\">@c: red; p { color: @c }</style>", removeUnusedStyles),
		"<style>p{color:green}</style><style type=\"text/less\">@c: red; p { color: @c }</style>");
	check("a style element with a parameter after its type too" + label, await save("<style type=\"text/css; charset=utf-8\">p { color: red }</style>", removeUnusedStyles),
		"<style>p{color:green}</style><style type=\"text/css; charset=utf-8\">p { color: red }</style>");
	check("a link of another type is not inlined" + label, await save("<link rel=\"stylesheet\" type=\"text/less\" href=\"" + SHEET_URL + "\">", removeUnusedStyles), "<style>p{color:green}</style>");
	check("control: a link with a parameter after its type is a stylesheet" + label, (await save("<link rel=\"stylesheet\" type=\"text/css; charset=utf-8\" href=\"" + SHEET_URL + "\">", removeUnusedStyles)).endsWith("<style>p{color:red}</style>"), true);
	check("control: the type is compared without its case" + label, (await save("<style type=\"TEXT/CSS\">p{color:red}</style>", removeUnusedStyles)).includes("p{color:red}"), true);
	check("control: an empty type is a stylesheet" + label, (await save("<style type=\"\">p{color:red}</style>", removeUnusedStyles)).includes("p{color:red}"), true);
}

async function save(head, removeUnusedStyles) {
	const page = html("<p>text</p>", "<style>p{color:green}</style>" + head);
	const content = await capture({ [PAGE_URL]: { body: page }, ...RESOURCES }, { url: PAGE_URL, content: page, removeUnusedStyles, compressCSS: true });
	return (content.match(/<style.*<\/style>/s) || [""])[0];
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
