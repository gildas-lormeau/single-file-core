import "./dom.js";

// removeHiddenElements empties a hidden element and gives it the class sf-hidden, defined as
// display:none!important, so that the shell stays hidden if the rule of the page that hid it does
// not apply where the saved page is read (another width, print). The class was written on every
// hidden element, also where it adds nothing: an element with the hidden attribute or a closed
// dialog, which the browser hides by itself, a style element (the content script marks it when it
// sits in the body or in a shadow root), and an element inside one that is already hidden.
// There it only did harm: an element without class got one, so "[class] + .d" started to match
// next to a <div hidden> (measured in Chrome 158 and Firefox 161, 2026-12-10), and with the
// scripts kept a script could no longer show the element by removing the attribute or opening
// the dialog. hidden="until-found" is not such a case: that value does not hide with display.
import { capture, html } from "./common.js";

const singleFile = await import("../../single-file.js");
const { helper } = singleFile;

const HIDDEN = helper.HIDDEN_CONTENT_ATTRIBUTE_NAME;
const PAGE_URL = "https://example.com/page.html";

let failed = false;

{
	const content = await save(
		"<div id=\"attribute\" hidden " + HIDDEN + "></div>" +
		"<dialog id=\"closed\" " + HIDDEN + "></dialog>" +
		"<dialog id=\"open\" open " + HIDDEN + "></dialog>" +
		"<div id=\"found\" hidden=\"until-found\" " + HIDDEN + "></div>" +
		"<div id=\"rule\" " + HIDDEN + "><div id=\"inner\" " + HIDDEN + "><style>i{color:red}</style></div></div>" +
		"<div id=\"inline\" style=\"display:none\" " + HIDDEN + "><div id=\"inner-inline\" " + HIDDEN + "><style>b{color:red}</style></div></div>" +
		"<div id=\"important\" style=\"display:block!important\" " + HIDDEN + "></div>" +
		"<style id=\"sheet\" " + HIDDEN + ">p{color:green}</style>");
	check("an element with the hidden attribute gets no class", classOf(content, "attribute"), "");
	check("a closed dialog gets no class", classOf(content, "closed"), "");
	check("a style element, which is never displayed, gets no class", classOf(content, "sheet"), "");
	check("an element inside a hidden element gets no class", classOf(content, "inner") + classOf(content, "inner-inline"), "");
	check("control: an element hidden by a rule of the page gets the class", classOf(content, "rule"), "sf-hidden");
	check("control: an open dialog gets the class", classOf(content, "open"), "sf-hidden");
	check("control: hidden=until-found gets the class", classOf(content, "found"), "sf-hidden");
	check("control: an element hidden by its style attribute gets no class", classOf(content, "inline"), "");
	check("control: an important display of the style attribute is replaced", /id="?important"? style="?display:\s*none\s*!important/.test(content), true);
	check("the class is defined", content.includes(".sf-hidden{display:none!important}"), true);
	check("the marks are removed", content.includes(HIDDEN), false);
}
{
	const content = await save("<div id=\"attribute\" hidden " + HIDDEN + "></div><dialog id=\"closed\" " + HIDDEN + "></dialog>");
	check("the class is not defined when no element takes it", content.includes("sf-hidden"), false);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function save(body) {
	const page = html(body + "<p>text</p>");
	return capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeHiddenElements: true, compressHTML: true });
}

function classOf(content, id) {
	const tag = (content.match(new RegExp("<[a-z]+ id=\"?" + id + "(?![\\w-])[^>]*>")) || [""])[0];
	const match = tag.match(/\bclass="?([^">]*)/);
	return match ? match[1].trim() : "";
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
