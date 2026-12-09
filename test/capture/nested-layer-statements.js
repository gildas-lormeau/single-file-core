import "./dom.js";

// `@layer a, b;` declares the order of the layers. Inside a style rule the statement is not valid
// and declares nothing, but it was counted: the layers were ranked in the wrong order and the
// declaration that wins in the page was removed (measured in Chrome 158 with default options,
// 2026-12-09: green in the page, red in the saved page). Inside a `@scope` nested in a rule Chrome
// reads the statement again, so it still counts there.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";

let failed = false;

const LAYERS = "@layer base{p{color:red}}@layer theme{p{color:green}}";
const BODY = "<p class=\"a\">text</p>";
{
	const content = await save(".a{@layer theme,base;margin:0}" + LAYERS, BODY);
	check("a layer statement nested in a style rule declares no order", content.includes("@layer theme{p{color:green}}") && !content.includes("color:red"), true);
}
{
	const content = await save(".a{@media screen{@layer theme,base;}margin:0}" + LAYERS, BODY);
	check("nested under an at-rule of the style rule too", content.includes("@layer theme{p{color:green}}") && !content.includes("color:red"), true);
}
{
	const content = await save("@layer theme,base;" + LAYERS, BODY);
	check("control: at the top of the sheet it declares the order", content.includes("@layer base{p{color:red}}") && !content.includes("color:green"), true);
}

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
