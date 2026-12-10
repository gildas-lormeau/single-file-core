import "./dom.js";

// The removal of unused styles removes the custom properties nothing reads. The names read were
// found with a regular expression on the text of the values, which missed some of them, and the
// property was removed although the page used it (measured in Chrome 158 with default options,
// 2026-12-09: the text below turned from green to the red of its fallback):
// - a name written with an escape, `var(\2d -x)` for `--x` or `var(--a\:b)`;
// - a name holding a no-break space, which is an identifier character and not a space;
// - `VAR(--c)` in an SVG presentation attribute, the function name being case-insensitive.
// The names are now the identifiers the CSS tokenizer finds. A paint worklet reads the properties
// it lists in `inputProperties`, which the capture cannot see, so nothing is removed when the page
// has registered one.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";

let failed = false;

check("a name read with an escaped hyphen is kept", await save("p{--x:green;color:var(\\2d -x,red)}"), "p{--x:green;color:var(\\2d -x,red)}");
check("a name holding an escaped character", await save("p{--a\\:b:1px;margin:var(--a\\:b)}"), "p{--a\\:b:1px;margin:var(--a\\:b)}");
check("a name holding a no-break space", await save("p{--a\u00a0b:1px;margin:var(--a\u00a0b)}"), "p{--a\u00a0b:1px;margin:var(--a\u00a0b)}");
check("a name compared in a style query without spaces", await save("div{container-name:c;--n:6}@container c style(--n>5){p{color:red}}", "<div><p>text</p></div>"), "div{container-name:c;--n:6}@container c style(--n>5){p{color:red}}");
check("a name read by an SVG attribute in upper case", await save("svg{--c:red}", "<svg><rect fill=\"VAR(--c)\" width=\"5\" height=\"5\"/></svg>"), "svg{--c:red}");
check("with a paint worklet nothing is removed", await save("p{--dot-color:red;background:paint(dots)}", "<p>text</p>", { worklets: [{ moduleURL: "https://example.com/worklet.js", options: {} }] }), "p{--dot-color:red;background:paint(dots)}");
check("control: a property nothing reads is removed", await save("p{--x:green;--unused:1px;color:var(--x)}"), "p{--x:green;color:var(--x)}");
check("control: a name inside a string is not a reference", await save("p{--x:green;content:\"--x\"}"), "p{content:\"--x\"}");

async function save(styles, body = "<p>text</p>", options = {}) {
	const page = html(body, "<style>" + styles + "</style>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: true, blockScripts: true, compressCSS: true, ...options });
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
