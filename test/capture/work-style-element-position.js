import "./dom.js";

// The capture keeps a working <style> element in the document while it runs. It was appended to
// the body, so during the removal of unused styles the last element of the body was no longer its
// last child: a rule such as `body > p:last-child` matched nothing and was removed, and the saved
// page lost it (measured in Chrome 158 with default options, 2026-12-09). The element was then
// kept in the head, where it still was the last child of the head and one more <style> of the page:
// it shifted the positions the capture counts among the <style> elements (see
// modified-style-contents.js). It is now in the document only while a URL is resolved with it.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const PAGE = html("<p>first</p><div><span>only</span></div><p>last</p>",
	"<style id=\"own\">body > p:last-child { color: red; } body > p:nth-last-child(1) { margin: 1px; } body > div:only-child { padding: 1px; }" +
	"body > p:first-child { color: blue; } body > p:nth-last-child(3) { margin: 3px; } div > span:only-child { padding: 2px; }" +
	"head > #own:last-of-type { display: none; } p { background: url(image.png); }</style>");

let failed = false;

const content = await capture({ [PAGE_URL]: { body: PAGE } }, { url: PAGE_URL, content: PAGE, removeUnusedStyles: true, compressCSS: true });
check("a :last-child rule on the last element of the body is kept", content.includes("body>p:last-child{color:red}"), true);
check("a :nth-last-child(1) rule on it is kept", content.includes("body>p:nth-last-child(1){margin:1px}"), true);
check("the positions counted from the end are those of the page", content.includes("body>p:nth-last-child(3){margin:3px}"), true);
check("control: a :first-child rule is kept", content.includes("body>p:first-child{color:blue}"), true);
check("control: a rule matching nothing is removed", content.includes("body>div:only-child"), false);
check("control: :only-child inside the body is kept", content.includes("div>span:only-child{padding:2px}"), true);
check("a rule on the last style of the head is kept", content.includes("head>#own:last-of-type{display:none}"), true);
check("no working element is left in the saved page", (content.match(/<style/g) || []).length, 1);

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
