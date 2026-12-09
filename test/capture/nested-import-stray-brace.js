import "./dom.js";

// An @import with a media, a layer or a supports condition is inlined inside the matching block.
// A stray "}" in the imported sheet would close that block early, so it is neutralised when the
// sheet is wrapped. A sheet imported by the wrapped sheet was not treated: its stray "}" closed the
// block of the outer import, and the rules after it applied everywhere, the rules of a print
// sheet on the screen (measured in Chrome 158 with default options, 2026-12-09).
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const BASE_URL = "https://example.com/";

let failed = false;

check("a stray } in a sheet imported by a wrapped import stays inside the block", await save({ "outer.css": "@import url(inner.css); .outer{margin:0}", "inner.css": ".inner{margin:0} } .leaked{color:red}" }), true);
check("two levels below the wrapped import too", await save({ "outer.css": "@import url(middle.css); .outer{margin:0}", "middle.css": "@import url(inner.css);", "inner.css": ".inner{margin:0} } .leaked{color:red}" }), true);
check("control: in the wrapped sheet itself it was already kept inside", await save({ "outer.css": ".inner{margin:0} } .leaked{color:red}" }), true);
check("control: a sheet without stray } is inlined inside the block", await save({ "outer.css": "@import url(inner.css); .outer{margin:0}", "inner.css": ".inner{margin:0} .leaked{color:red}" }), true);

async function save(sheets) {
	const page = html("<p>text</p>", "<style>@import url(outer.css) print;</style>");
	const resources = { [PAGE_URL]: { body: page } };
	Object.entries(sheets).forEach(([name, body]) => resources[BASE_URL + name] = { body, contentType: "text/css" });
	const content = await capture(resources, { url: PAGE_URL, content: page, removeUnusedStyles: false, removeAlternativeMedias: false, compressCSS: true });
	const styles = (content.match(/<style>(.*?)<\/style>/s) || [])[1] || "";
	// the block of the import is balanced, and nothing follows it
	let depth = 0, end = -1;
	for (let index = 0; index < styles.length && end == -1; index++) {
		if (styles[index] == "{") {
			depth++;
		} else if (styles[index] == "}") {
			depth--;
			if (!depth) {
				end = index;
			}
		}
	}
	return styles.startsWith("@media print{") && styles.includes(".leaked") && end == styles.length - 1;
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
