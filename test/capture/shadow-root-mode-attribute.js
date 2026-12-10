import "./dom.js";

// A declarative shadow root is a <template> element with a shadowrootmode attribute. The capture
// looked for the attribute alone to tell the styles of a shadow root from the styles of the
// document, so a <style> inside any other element carrying the attribute, where it means nothing,
// was taken for the style of a shadow root. The pass removing unused styles then matched its rules
// against shadow roots that do not exist and emptied it (measured in Chrome 158 and Firefox 161,
// 2026-12-10: the text was green live and unstyled once saved).
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";

let failed = false;

for (const [label, body] of [
	["a style inside an element with a shadowrootmode attribute keeps its used rule", "<div shadowrootmode=\"open\"><style>p{color:green}.none{color:blue}</style><p>text</p></div>"],
	["control: so does a style inside a plain element", "<div><style>p{color:green}.none{color:blue}</style><p>text</p></div>"]
]) {
	const page = html(body);
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: true });
	check(label, content.includes("p{color:green}"), true);
	check("and loses the unused one", content.includes(".none"), false);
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
