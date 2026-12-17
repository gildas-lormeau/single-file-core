import "./dom.js";

// The serializer dispatched on text, comment and element nodes only, and the children loop
// concatenated whatever serialize() returned for anything else: a processing instruction or a CDATA
// section child wrote the literal word "undefined" into the saved page. Nothing in the capture
// pipeline produced such nodes, because the page is reparsed as text/html and the HTML parser turned
// <?...?> into a bogus comment, but the HTML out-of-order patching proposal (<?marker name="x">,
// <?start>...<?end>, patched by <template for="x">) makes processing instructions real nodes of an
// HTML document, so they must come out as the instructions they are. A CDATA section is written as
// text, which is what it means wherever an HTML parser reads it back. The test DOM cannot create a
// CDATA section, so a text node is given its node type; the serializer reads nothing else from it.
import * as serializer from "../../modules/html-serializer.js";

const XHTML = "<html xmlns=\"http://www.w3.org/1999/xhtml\"><head></head><body><p>a</p></body></html>";

let failed = false;

{
	const doc = new globalThis.DOMParser().parseFromString(XHTML, "application/xhtml+xml");
	doc.body.appendChild(doc.createProcessingInstruction("marker", "name=\"placeholder\""));
	doc.body.appendChild(doc.createProcessingInstruction("end", ""));
	const content = serializer.process(doc, true);
	check("a processing instruction keeps its target and data", content.includes("<p>a</p><?marker name=\"placeholder\"?>"), true);
	check("an instruction without data has no trailing space", content.includes("<?end?>"), true);
	check("nothing writes the word undefined", content.includes("undefined"), false);
}
{
	const doc = new globalThis.DOMParser().parseFromString(XHTML, "application/xhtml+xml");
	const cdataNode = doc.createTextNode("1 < 2 & 3");
	Object.defineProperty(cdataNode, "nodeType", { value: 4 });
	doc.body.appendChild(cdataNode);
	const content = serializer.process(doc, true);
	check("a CDATA section is written as escaped text", content.includes("<p>a</p>1 &lt; 2 &amp; 3"), true);
	check("and not as a CDATA block", content.includes("<![CDATA["), false);
}
// An HTML parser reads `<?` as a comment that ends at the first `>`: the data of an instruction
// holding one came back cut there, and the rest, `b?>`, was text shown in the saved page (seen in
// Chrome and Firefox). Such an instruction is written as the comment the parser makes of the others.
{
	const doc = new globalThis.DOMParser().parseFromString(XHTML, "application/xhtml+xml");
	doc.body.appendChild(doc.createProcessingInstruction("note", "a>b"));
	doc.body.appendChild(doc.createProcessingInstruction("other", "a-->b"));
	const content = serializer.process(doc, true);
	check("an instruction holding `>` is written as a comment", content.includes("<p>a</p><!--?note a>b?-->"), true);
	check("and cannot close that comment early", content.includes("<!--?other a-- >b?-->"), true);
}
{
	const doc = new globalThis.DOMParser().parseFromString(XHTML, "application/xhtml+xml");
	const html = serializer.process(doc, true);
	check("control: an XHTML document without such nodes serializes as before", html.includes("<body><p>a</p>"), true);
}

// An HTML parser drops a newline that comes right after the start tag of <pre>, <textarea> and
// <listing>. Text beginning with one was written as it is, so the saved page lost the newline: the
// first empty line of a code block, or of a note written in the editor (measured in Chrome 158,
// 2026-12-10). One more newline is written for the parser to drop.
{
	const doc = new globalThis.DOMParser().parseFromString("<!DOCTYPE html><html><head></head><body></body></html>", "text/html");
	[["pre", "\ncode"], ["textarea", "\nnote"], ["listing", "\nlist"], ["pre", "plain"], ["div", "\ntext"]].forEach(([tagName, text]) => {
		const element = doc.createElement(tagName);
		element.setAttribute("class", text.trim());
		element.textContent = text;
		doc.body.appendChild(element);
	});
	const content = serializer.process(doc, false);
	check("a <pre> beginning with a newline is written with one more", content.includes("<pre class=\"code\">\n\ncode</pre>"), true);
	check("a <textarea> too", content.includes("<textarea class=\"note\">\n\nnote</textarea>"), true);
	check("a <listing> too", content.includes("<listing class=\"list\">\n\nlist</listing>"), true);
	check("control: a <pre> beginning with something else is written as it is", content.includes("<pre class=\"plain\">plain</pre>"), true);
	check("control: another element keeps its single newline", content.includes("<div class=\"text\">\ntext</div>"), true);
}

// The text of <script> and <style> was written as it is whatever their namespace, but only the HTML
// elements hold raw text: an HTML parser reads the <script> and <style> of SVG and MathML as foreign
// content, where `<` opens a tag and `&` starts a character reference. A CDATA section, or the DOM,
// can give them a `<`: the text of a loop in a script kept in an inline SVG stopped at `i`, and
// `<n;i++){}<` became an element holding the rest of the drawing (measured in Chrome 159,
// 2026-12-11, where outerHTML writes `i&lt;n`). The text of these elements is escaped like any other.
// happy-dom does not parse a <style> inside <svg>, so the elements are created.
{
	const doc = new globalThis.DOMParser().parseFromString("<!DOCTYPE html><html><head></head><body><svg></svg><math></math><p>after</p></body></html>", "text/html");
	const svgElement = doc.querySelector("svg");
	[["script", "for(var i=0;i<n;i++){}"], ["style", ".a::before{content:\"<b> & c\"}"]].forEach(([tagName, text]) => {
		const element = doc.createElementNS("http://www.w3.org/2000/svg", tagName);
		element.textContent = text;
		svgElement.appendChild(element);
	});
	const mathStyleElement = doc.createElementNS("http://www.w3.org/1998/Math/MathML", "style");
	mathStyleElement.textContent = "a<b";
	doc.querySelector("math").appendChild(mathStyleElement);
	const htmlScriptElement = doc.createElement("script");
	htmlScriptElement.textContent = "if (a<b && c) {}";
	doc.body.appendChild(htmlScriptElement);
	const content = serializer.process(doc, false);
	check("the text of an SVG <script> is escaped", content.includes("<svg><script>for(var i=0;i&lt;n;i++){}</script>"), true);
	check("the text of an SVG <style> too", content.includes("<style>.a::before{content:\"&lt;b&gt; &amp; c\"}</style></svg>"), true);
	check("the text of a MathML <style> too", content.includes("<math><style>a&lt;b</style></math>"), true);
	check("control: the text of an HTML <script> is written as it is", content.includes("<script>if (a<b && c) {}</script>"), true);
}

// With the HTML compression, the end tag of a <p> is left out before the elements whose start tag
// closes a paragraph. A <table> is one of them only when the page has a doctype: in a page without
// one (quirks mode) the HTML parser leaves the paragraph open, and the table of the saved page was
// inside it, within its border and its padding, with its font, and out of reach of `p + table`
// (seen in Chrome 159, 2026-12-17). The test DOM has no quirks mode, so the text is what is read.
{
	const doc = new globalThis.DOMParser().parseFromString("<html><head></head><body><p>a</p><table><tbody><tr><td>b</td></tr></tbody></table><p>c</p><div>d</div><p>e</p></body></html>", "text/html");
	const content = serializer.process(doc, true);
	check("the end tag of a <p> is written before a <table>", content.includes("<p>a</p><table>"), true);
	check("control: it is still left out before a <div>", content.includes("<p>c<div>d</div>"), true);
	check("control: the last <p> keeps its end tag", content.includes("<p>e</p>"), true);
}

// <command> was written as an element without an end tag. HTML parsers no longer know it: they
// read it as an ordinary element, and what followed it in the saved page was inside it (seen in
// Chrome 159, 2026-12-17).
{
	const doc = new globalThis.DOMParser().parseFromString("<!DOCTYPE html><html><head></head><body></body></html>", "text/html");
	doc.body.appendChild(doc.createElement("command"));
	doc.body.appendChild(doc.createElement("br"));
	doc.body.appendChild(doc.createElement("div")).textContent = "after";
	const content = serializer.process(doc, false);
	check("a <command> element is written with its end tag", content.includes("<command></command><br><div>after</div>"), true);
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
