import "./dom.js";

// hidden is not a boolean attribute any more: hidden="until-found" keeps the content laid out but
// not painted, and the browser reveals it when the user finds its text or follows a link to it. The
// HTML compression emptied the value of every attribute of its boolean list, hidden included, so
// the saved page had a plain hidden element that find-in-page could not reach. The value is matched
// as HTML does it, without regard to case.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const PAGE = html(
	"<div id=\"until-found\" hidden=\"until-found\">found</div>" +
	"<div id=\"upper-case\" hidden=\"UNTIL-FOUND\">found</div>" +
	"<div id=\"plain\" hidden=\"hidden\">hidden</div>" +
	"<div id=\"other\" hidden=\"other\">hidden</div>" +
	"<input id=\"input\" disabled=\"until-found\">");
const RESOURCES = { [PAGE_URL]: { body: PAGE } };

let failed = false;

{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, compressHTML: true });
	check("hidden=until-found keeps its value", /<div\b[^>]*\bid="?until-found\b[^>]*\bhidden="?until-found\b/.test(tag(content, "until-found")), true);
	check("whatever the case of the value", /\bhidden="?UNTIL-FOUND\b/.test(tag(content, "upper-case")), true);
	check("control: hidden=hidden is collapsed", /\bhidden(?!=)/.test(tag(content, "plain")), true);
	check("control: another value of hidden is collapsed", /\bhidden(?!=)/.test(tag(content, "other")), true);
	check("control: the value is collapsed on another boolean attribute", /\bdisabled(?!=)/.test(tag(content, "input")), true);
}
{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, compressHTML: false });
	check("control: the value is kept without the compression", /\bhidden="?until-found\b/.test(tag(content, "until-found")), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function tag(content, id) {
	const match = content.match(new RegExp("<(?:div|input)\\b[^>]*\\bid=\"?" + id + "(?![\\w-])[^>]*>"));
	return match ? match[0] : "";
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
