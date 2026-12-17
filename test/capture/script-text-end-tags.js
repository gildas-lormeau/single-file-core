import "./dom.js";
import { Window } from "npm:happy-dom@21.0.4";

// The page is written as text with outerHTML and read again by an HTML parser. The text of a
// script element is written as it is, and a script whose text was set by another script can hold
// what the parser reads as markup. Only `</script>` was rewritten before the page is written.
// Measured with the tool in Chrome 159 and Firefox 162 (2026-12-17):
// - `</script >` and `</script/>` close the element too: the rest of a JSON-LD text became
//   elements displayed in the saved page;
// - `<!--` followed by `<script` makes the parser ignore the real end tag: the saved page had an
//   empty body when such a JSON-LD script was in the head, and lost everything after the script
//   when it was a JavaScript one.
// In JSON a `<` only occurs inside a string, where `<` is the same character, so every `<`
// of a JSON script is written that way. In the other scripts, `</script` is rewritten whatever
// closes the tag.
// `<!--` cannot be rewritten everywhere in JavaScript: outside a string it is code (it opens a
// comment in a classic script). It is written `<\!--`, the same text in a string, a template or a
// regular expression, only in a script whose end tag the parser would ignore: one that opens a
// comment, then a script tag, and does not close the comment. Rewriting `</script` can put a text
// in that case (`<!-- <script></script>` is closed by its own end tag until it is rewritten), so
// the test is made on the rewritten text. A script that is not in that case is left as it is.
import { helper } from "./common.js";

let failed = false;

const window = new Window();
const document = window.document;
globalThis.HTMLElement = window.HTMLElement;
globalThis.SVGElement = window.SVGElement;
const END_TAG = "</" + "script";
const DATA = { "@type": "Article", articleBody: "a " + END_TAG + " ><p>shown</p> b " + END_TAG + "/> c <!-- <" + "script> d < e" };

function addScript(type, text) {
	const element = document.createElement("script");
	if (type !== undefined) {
		element.setAttribute("type", type);
	}
	element.textContent = text;
	document.body.appendChild(element);
	return element;
}

const jsonLD = addScript("application/ld+json", JSON.stringify(DATA));
const json = addScript("application/json", JSON.stringify(DATA));
const spacedType = addScript(" Application/LD+JSON ", JSON.stringify(DATA));
const importMap = addScript("importmap", JSON.stringify({ imports: { "a<b": "./c.js" } }));
const plainJSON = addScript("application/json", JSON.stringify({ a: 1 }));
const invalidJSON = addScript("application/json", "{ not json " + END_TAG + " >");
const javascript = addScript(undefined, "var a = '" + END_TAG + ">', b = '" + END_TAG + " >', c = '" + END_TAG + "/>', d = '" + END_TAG + "\n>', e = '" + END_TAG + "s>';");
const upperCase = addScript("text/javascript", "var a = '</SCRIPT >';");
const plainJavascript = addScript(undefined, "if (a < b) { c = '<p>'; }");
const OPENING = "<!-- <" + "script";
const ignoredEndTagCases = [
	["a comment and a script opened in a string", "var a = '" + OPENING + ">';", "var a = '<\\!-- <" + "script>';"],
	["whatever the case and the end of the tag", "var a = '<!--x<" + "SCRIPT\n';", "var a = '<\\!--x<" + "SCRIPT\n';"],
	["a text its own end tag closed until it was rewritten", "var a = '" + OPENING + ">" + END_TAG + ">';", "var a = '<\\!-- <" + "script><\\/script>';"],
	["a second comment opened after a closed one", "/* <!-- --> */ var a = '" + OPENING + " ';", "/* <\\!-- --> */ var a = '<\\!-- <" + "script ';"],
	["a JSON script that cannot be parsed", "{ not json " + OPENING + ">", "{ not json <\\!-- <" + "script>", "application/json"]
].map(([label, text, expected, type]) => [label, addScript(type, text), expected]);
const untouchedCases = [
	["a comment that is closed", "var a = '" + OPENING + "> -->';"],
	["a comment closed by the dashes that open it", "var a = '<!--> <" + "script>';"],
	["a comment closed with one more dash", "var a = '<!---> <" + "script>';"],
	["a comment without a script tag", "var a = '<!-- text';"],
	["a script tag without a comment", "var a = '<" + "script>';"],
	["a script tag before the comment", "var a = '<" + "script> <!--';"],
	["a tag that only starts like a script tag", "var a = '<!-- <" + "scripts> <" + "script-x> <" + "script';"],
	["a legacy comment around the whole script", "<!--\ndocument.write('<" + "script src=a.js><\\/script>');\n//-->"]
].map(([label, text]) => [label, addScript(undefined, text), text]);
helper.preProcessDoc(document, window, {});

[["a JSON-LD script", jsonLD], ["a JSON script", json], ["a JSON-LD type written with spaces and capitals", spacedType]].forEach(([label, element]) => {
	check(label + " holds no `<` any more", element.textContent.includes("<"), false);
	check("and still means the same data", JSON.parse(element.textContent), DATA);
});
check("an import map holds no `<` either", importMap.textContent.includes("<"), false);
check("and still means the same data", JSON.parse(importMap.textContent), { imports: { "a<b": "./c.js" } });
check("control: a JSON script without `<` is left as it is", plainJSON.textContent, "{\"a\":1}");
check("a JSON script that cannot be parsed gets the rule of the other scripts", invalidJSON.textContent, "{ not json <\\/script >");
check("every form of the end tag is rewritten in JavaScript", javascript.textContent, "var a = '<\\/script>', b = '<\\/script >', c = '<\\/script/>', d = '<\\/script\n>', e = '" + END_TAG + "s>';");
check("whatever its case", upperCase.textContent, "var a = '<\\/SCRIPT >';");
check("control: a script without an end tag is left as it is", plainJavascript.textContent, "if (a < b) { c = '<p>'; }");
ignoredEndTagCases.forEach(([label, element, expected]) => check("the comment opening is rewritten: " + label, element.textContent, expected));
untouchedCases.forEach(([label, element, expected]) => check("control, left as it is: " + label, element.textContent, expected));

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
