import "./dom.js";

// When a script changed the rules of a <style> element (insertRule, deleteRule), the content script
// records the rules the browser applies and marks the element with its position among the <style>
// elements of the page. replaceStyleContents found the recorded rules with the position it counted
// itself in the parsed page, not with the mark. The two agree only as long as the capture adds no
// <style> before the marked one, and its working <style> now sits in the head: a changed <style> of
// the body then took the rules recorded for the next one, or kept its stale text. The mark is read.
import { capture, html, helper } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const MARK = helper.STYLESHEET_ATTRIBUTE_NAME;

let failed = false;

{
	const page = html("<style " + MARK + "=\"1\">p{margin:0}</style><p>text</p><style " + MARK + "=\"2\">p{padding:0}</style>", "<style>p{border:0}</style>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: false, compressCSS: true, stylesheets: [undefined, "p{color:red}", "p{color:blue}"] });
	check("each changed style of the body gets the rules recorded for it", Array.from(content.matchAll(/<style>(.*?)<\/style>/gs)).map(match => match[1]), ["p{border:0}", "p{color:red}", "p{color:blue}"]);
	check("the mark is not left in the saved page", content.includes(MARK), false);
}
{
	const page = html("<p>text</p>", "<style " + MARK + "=\"0\">p{margin:0}</style><style>p{border:0}</style>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, removeUnusedStyles: false, compressCSS: true, stylesheets: ["p{color:red}"] });
	check("control: a changed style of the head gets its rules", Array.from(content.matchAll(/<style>(.*?)<\/style>/gs)).map(match => match[1]), ["p{color:red}", "p{border:0}"]);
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
