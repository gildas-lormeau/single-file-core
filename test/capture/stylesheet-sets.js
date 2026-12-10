import "./dom.js";

// A stylesheet with a title belongs to a set, and a browser applies one set only: the preferred
// one, named by the first titled stylesheet that is not an alternate, or by a Default-Style
// pragma. The other titled stylesheets and the alternates of other sets are loaded and not
// applied. The capture did not know the sets. It removed every titled alternate, the one titled
// as the preferred set included, which is applied; it kept the <style> elements of the other
// sets, whose rules then won in the pass removing the declarations that lose in the cascade, so
// the page was saved with the wrong set alone; and it kept an alternate without title, which is
// not a stylesheet for a browser, and applied it. Measured in Chrome 158 and Firefox 161 on
// 2026-12-10. Firefox reports a stylesheet that is not applied as disabled and Chrome does not,
// so the content script marks what it can (see disabled-stylesheets.js) and the capture works the
// preferred set out when no titled stylesheet carries the mark or the disabled attribute. What is kept loses its title,
// and an alternate its keyword, so that the saved page applies it whatever the set a browser
// would choose there.
import { capture, html } from "./common.js";

const singleFile = await import("../../single-file.js");
const { helper } = singleFile;

const DISABLED = helper.DISABLED_STYLESHEET_ATTRIBUTE_NAME;
const PAGE_URL = "https://example.com/page.html";
const HOST = "https://example.com/";
const SHEETS = { "a.css": "p{color:green}", "b.css": "p{background:yellow}", "c.css": "p{outline:1px solid}", "d.css": "p{margin:1px}" };

let failed = false;

for (const removeUnusedStyles of [true, false]) {
	const label = removeUnusedStyles ? "" : " (unused styles kept)";
	{
		const { content } = await save("<style title=\"a\">p{color:green}</style><style title=\"b\">p{color:red}</style><style title=\"a\">p{margin:1px}</style>", removeUnusedStyles);
		check("the styles of the preferred set are kept" + label, content.includes("p{color:green}") && content.includes("p{margin:1px}"), true);
		check("the style of another set is removed" + label, content.includes("color:red"), false);
		check("no title is left" + label, /<style[^>]*title/.test(content), false);
	}
	{
		const { content, requests } = await save(
			"<link rel=\"stylesheet\" title=\"a\" href=\"a.css\"><link rel=\"alternate stylesheet\" title=\"a\" href=\"b.css\">" +
			"<link rel=\"alternate stylesheet\" title=\"z\" href=\"c.css\"><link rel=\"alternate stylesheet\" href=\"d.css\">", removeUnusedStyles);
		check("an alternate titled as the preferred set is kept" + label, content.includes("background:yellow"), true);
		check("with the preferred stylesheet" + label, content.includes("color:green"), true);
		check("an alternate of another set is removed" + label, content.includes("outline"), false);
		check("and not fetched" + label, requests.includes("c.css"), false);
		check("an alternate without title is removed" + label, content.includes("margin:1px") || requests.includes("d.css"), false);
	}
	{
		const { content } = await save("<meta http-equiv=\"Default-Style\" content=\"b\"><style title=\"a\">p{color:red}</style><style title=\"b\">p{color:green}</style>", removeUnusedStyles);
		check("a Default-Style pragma names the preferred set" + label, content.includes("p{color:green}") && !content.includes("color:red"), true);
	}
	{
		const { content } = await save("<link rel=\"alternate stylesheet\" title=\"z\" href=\"c.css\"><style>p{color:green}</style>", removeUnusedStyles);
		check("control: an alternate is removed when no set is preferred" + label, content.includes("outline"), false);
		check("control: a style without title is kept" + label, content.includes("p{color:green}"), true);
	}
	{
		// what a script enabled or disabled: the marks of the content script decide
		const { content } = await save(
			"<link rel=\"stylesheet\" title=\"a\" " + DISABLED + " href=\"a.css\"><link rel=\"alternate stylesheet\" title=\"z\" href=\"c.css\">" +
			"<style title=\"b\">p{margin:1px}</style>", removeUnusedStyles);
		check("a marked stylesheet is removed, preferred or not" + label, content.includes("color:green"), false);
		check("and the titled stylesheets without mark are kept: an alternate" + label, content.includes("outline"), true);
		check("and a style of another set" + label, content.includes("p{margin:1px}"), true);
		check("without title" + label, /<style[^>]*title/.test(content), false);
	}
	{
		// a style switcher sets link.disabled on every titled link, which writes the attribute, and removes it from the chosen one
		const { content, requests } = await save("<link rel=\"stylesheet\" title=\"a\" disabled href=\"a.css\"><link rel=\"alternate stylesheet\" title=\"z\" href=\"c.css\">", removeUnusedStyles);
		check("an alternate is kept when the preferred stylesheet has the disabled attribute" + label, content.includes("outline"), true);
		check("and the disabled one is neither saved nor fetched" + label, content.includes("color:green") || requests.includes("a.css"), false);
	}
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function save(head, removeUnusedStyles) {
	const page = html("<p>text</p>", head);
	const requests = [];
	const resources = { [PAGE_URL]: { body: page } };
	for (const [name, body] of Object.entries(SHEETS)) {
		resources[HOST + name] = { body, contentType: "text/css", onRequest: () => requests.push(name) };
	}
	const content = await capture(resources, { url: PAGE_URL, content: page, removeUnusedStyles, compressCSS: true });
	return { content, requests };
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
