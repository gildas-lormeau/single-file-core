import "./dom.js";

// A stylesheet whose media never applies to a screen is removed by removeAlternativeMedias. A
// <style media="print"> in the body was removed outright, so the siblings after it moved up one
// position and `:nth-child()` rules matched other elements (measured in Chrome 158 with default
// options, 2026-12-09). Outside the head the element is now left in place, empty.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";

let failed = false;

{
	const page = html("<div id=\"box\"><style media=\"print\">p{margin:0}</style><p>first</p><p>second</p></div>", "<style media=\"print\">p{padding:0}</style><style>#box>:nth-child(3){color:red}</style>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: true, removeAlternativeMedias: true, compressCSS: true });
	check("a print style of the body leaves an empty element in its place", /<div id="box"><style[^>]*><\/style><p>first<\/p><p>second<\/p><\/div>/.test(content), true);
	check("its rules are not saved", content.includes("margin:0"), false);
	check("the rule counting the siblings is kept", content.includes("#box>:nth-child(3){color:red}"), true);
	check("control: a print style of the head is removed", content.includes("padding:0") || (content.match(/<style/g) || []).length != 2, false);
	const kept = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: true, removeAlternativeMedias: false, compressCSS: true });
	check("control: without the option the print styles are kept", kept.includes("p{margin:0}") && kept.includes("p{padding:0}"), true);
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
