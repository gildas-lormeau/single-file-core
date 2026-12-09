import "./dom.js";

// To find the elements a rule matches, the removal of unused styles queries its selector without
// the pseudo-elements. A pseudo-element standing alone after a combinator, `.a ~ ::before`, was
// simply removed, which left `.a ~`: not a selector, so the rule matched nothing and was removed
// with its generated content (measured in Chrome 158 with default options, 2026-12-09). Such a
// pseudo-element is now replaced by `*`, as an unqueryable pseudo-class already was.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const PAGE = html(
	"<style>.a ~ ::before { content: \"x\"; } .b > ::after { content: \"y\"; } .a ~ *::before { color: red; } .b ::marker { color: blue; }" +
	".absent ~ ::before { content: \"z\"; } .a ~ ::before:hover { color: green; } ::selection { color: gray; }</style>" +
	"<p class=\"a\">a</p><p>sibling</p><ul class=\"b\"><li>item</li></ul>");

let failed = false;

const content = await capture({ [PAGE_URL]: { body: PAGE } }, { url: PAGE_URL, content: PAGE, removeUnusedStyles: true, compressCSS: true });
check("a bare pseudo-element after a sibling combinator is kept", content.includes(".a~::before{content:\"x\"}"), true);
check("after a child combinator", content.includes(".b>::after{content:\"y\"}"), true);
check("followed by a pseudo-class", content.includes(".a~::before:hover{color:green}"), true);
check("control: with a universal selector it was already kept", content.includes(".a~*::before{color:red}"), true);
check("control: after a descendant combinator it was already kept", content.includes(".b ::marker{color:blue}"), true);
check("control: alone it was already kept", content.includes("::selection{color:gray}"), true);
check("control: a rule whose left side matches nothing is removed", content.includes(".absent"), false);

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
