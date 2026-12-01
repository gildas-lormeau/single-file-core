import "./dom.js";

// A page served as XHTML may name its elements with a namespace prefix: `<svg:svg>` with
// `xmlns:svg` declared on the root, `<m:math>`, even `<html:div>`. The serializer wrote the name
// with its prefix, and the saved page is an HTML file: the HTML parser knows no prefix, so
// `<svg:svg>` became an unknown element and the drawing was not rendered (measured in Chrome 158,
// 30x30 on the page and 0x18 in the saved page). The HTML parser does put `<svg>` and `<math>` in
// their namespaces by itself, so an element of the three namespaces it knows is written with its
// local name. Attributes were already written from their namespace.
import * as serializer from "../../modules/html-serializer.js";

const XHTML = "<html xmlns=\"http://www.w3.org/1999/xhtml\" xmlns:h=\"http://www.w3.org/1999/xhtml\" xmlns:svg=\"http://www.w3.org/2000/svg\" xmlns:m=\"http://www.w3.org/1998/Math/MathML\" xmlns:x=\"https://example.com/ns\"><head></head><body>" +
	"<svg:svg width=\"30\" height=\"30\"><svg:linearGradient id=\"g\"/><svg:rect width=\"30\" height=\"30\"/></svg:svg>" +
	"<m:math><m:mi>x</m:mi></m:math>" +
	"<h:p>a<h:br/>b</h:p>" +
	"<x:custom>c</x:custom>" +
	"<svg xmlns=\"http://www.w3.org/2000/svg\"><circle r=\"1\"/></svg>" +
	"</body></html>";

let failed = false;

{
	const doc = new globalThis.DOMParser().parseFromString(XHTML, "application/xhtml+xml");
	const content = serializer.process(doc, false);
	check("a prefixed SVG element is written with its local name", content.includes("<svg width=\"30\" height=\"30\">") && content.includes("</svg>"), true);
	check("its descendants too", /<rect width="30" height="30"><\/rect>/.test(content), true);
	check("a prefixed MathML element is written with its local name", content.includes("<math><mi>x</mi></math>"), true);
	check("a prefixed HTML element is written with its local name", content.includes("<p>a<br>b</p>"), true);
	check("a void element is recognised behind its prefix", content.includes("</br>"), false);
	check("no SVG, MathML or HTML prefix is left on an element", /<\/?(svg|m|h):/.test(content), false);
	check("an element of another namespace keeps its name", content.includes("<x:custom>c</x:custom>"), true);
	check("control: an element without prefix is written as before", content.includes("<circle r=\"1\"></circle>"), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
