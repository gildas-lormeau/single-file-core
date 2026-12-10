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
