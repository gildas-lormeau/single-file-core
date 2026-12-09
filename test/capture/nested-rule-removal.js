import "./dom.js";

// The declarations of a style rule that come after a nested rule form a rule of their own, the
// "nested declarations rule". Removing a nested rule that sat between two runs of declarations
// merged them into one, which changes what `revert-rule` reverts: in
// `p { color: green; .x {} color: red; color: revert-rule }` the last two declarations revert to
// green, and merged with the first they reverted the whole rule (measured in Chrome 158 with
// default options, 2026-12-09: green in the page, black in the saved page). An empty `&{}` is
// now left where such a rule is removed, by the removal of unused styles and by the removal of
// the rules of other medias.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";

let failed = false;

check("a removed nested rule between declarations leaves an empty rule", await save("p{color:green;.absent{margin:0}color:red;color:revert-rule}"), "p{color:green;&{}color:red;color:revert-rule}");
check("several removed rules leave one", await save("p{color:green;.absent{margin:0}.gone{margin:0}color:red;color:revert-rule}"), "p{color:green;&{}color:red;color:revert-rule}");
check("a rule of another media removed between declarations too", await save("p{color:green;@media print{color:blue}color:red;color:revert-rule}", "<p>text</p>", { removeUnusedStyles: false, removeAlternativeMedias: true }), "p{color:green;&{}color:red;color:revert-rule}");
check("control: at the end of the rule nothing is left", await save("p{margin:1px;.absent{margin:0}}"), "p{margin:1px}");
check("control: at the start of the rule nothing is left", await save("p{.absent{margin:0}margin:1px}"), "p{margin:1px}");
check("control: at the top of the sheet nothing is left", await save(".absent{margin:0}p{margin:1px}"), "p{margin:1px}");

async function save(styles, body = "<p>text</p>", options = {}) {
	const page = html(body, "<style>" + styles + "</style>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: true, compressCSS: true, ...options });
	return (content.match(/<style>(.*?)<\/style>/s) || [])[1];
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
