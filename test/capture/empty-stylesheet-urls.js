// An empty URL in a stylesheet, `url()` or `url("")`, names no resource: CSS Values and Units says
// it resolves to an invalid resource, as `about:invalid` does, and a browser fetches nothing for it.
// The capture resolved it against the base URL, which gives the URL of the stylesheet itself (or of
// the page for a `<style>` element and a style attribute), fetched that file and embedded it as the
// image: the saved page carried a useless copy of the stylesheet or of the page. An empty URL is now
// kept as written. `image-set("" 1x)` takes the same path since its strings are read as URLs.
// A URL made of white space only is the same: measured in Chrome 159 and Firefox 162, no request is sent
// for `url(" ")`, `url( )`, a tab, a line feed, a form feed or a no-break space, while the control
// `url("control.css")` is fetched as an image.
import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/pages/page.html";
const STYLESHEET_URL = "https://example.com/css/style.css";
const IMAGE_URL = "https://example.com/images/small.png";
const IMAGE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 1, 1, 1]);
const IMAGE_DATA_URI = "url(data:image/png;base64,iVBORw0KGgoBAQEB)";

let failed = false;

check("url() in a linked stylesheet",
	await captureStylesheet("h1{background-image:url()}"),
	"h1{background-image:url()}");
check("url(\"\") in a linked stylesheet",
	await captureStylesheet("h1{background-image:url(\"\")}"),
	"h1{background-image:url()}");
check("an empty string of image-set()",
	await captureStylesheet("h1{background-image:image-set(\"\" 1x)}"),
	"h1{background-image:image-set(url()1x)}");
check("an empty url() of image-set()",
	await captureStylesheet("h1{background-image:image-set(url() 1x)}"),
	"h1{background-image:image-set(url()1x)}");
check("a space",
	await captureStylesheet("h1{background-image:url(\" \")}"),
	"h1{background-image:url(\\ )}");
check("a space in image-set()",
	await captureStylesheet("h1{background-image:image-set(\" \" 1x)}"),
	"h1{background-image:image-set(url(\\ )1x)}");
check("a tab, a line feed and a no-break space",
	(await captureStylesheet("h1{background-image:url(\"\\9 \\a \\a0 \")}")).includes("data:"), false);
check("with the duplicate images grouped",
	await captureStylesheet("h1{background-image:url()}h2{background-image:url()}", { groupDuplicateImages: true }),
	"h1{background-image:url()}h2{background-image:url()}");
check("with the images blocked, it is replaced as the other images are",
	await captureStylesheet("h1{background-image:url()}", { blockImages: true }),
	"h1{background-image:url(data:,)}");
check("control: the image next to an empty URL is saved",
	await captureStylesheet("h1{background-image:url(),url(/images/small.png)}"),
	"h1{background-image:url(),url(/images/small.png)}".replace("url(/images/small.png)", IMAGE_DATA_URI));
check("control: a fragment is kept",
	await captureStylesheet("h1{filter:url(#blur)}"),
	"h1{filter:url(#blur)}");

{
	const page = html("<h1>Title</h1>", "<style>h1{background-image:url()}</style>");
	const content = await capture(getResources(page), { url: PAGE_URL, content: page });
	check("a style element", content.includes("<style>h1{background-image:url()}</style>"), true);
}

{
	const page = html("<h1 style=\"background-image:url()\">Title</h1>");
	const content = await capture(getResources(page), { url: PAGE_URL, content: page });
	check("a style attribute", content.includes("<h1 style=\"background-image:url()\">"), true);
}

{
	const page = html("<h1>Title</h1>", "<link rel=\"stylesheet\" href=\"" + STYLESHEET_URL + "\">");
	const { content, resources } = await captureArchive(getResources(page, "h1{background-image:url()}h2{background-image:url(/images/small.png)}"), { url: PAGE_URL, content: page });
	const stylesheets = resources.stylesheets.map(resource => resource.content).join("") + content;
	check("an archive stores the image only", resources.images.length, 1);
	check("and keeps the empty URL", stylesheets.includes("h1{background-image:url()}"), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function captureStylesheet(stylesheet, options) {
	const page = html("<h1>Title</h1><h2>Title</h2>", "<link rel=\"stylesheet\" href=\"" + STYLESHEET_URL + "\">");
	const content = await capture(getResources(page, stylesheet), { url: PAGE_URL, content: page, ...options });
	return Array.from(content.matchAll(/<style>([^<]*)<\/style>/g)).map(match => match[1]).join("");
}

function getResources(page, stylesheet = "") {
	return {
		[PAGE_URL]: { body: page },
		[STYLESHEET_URL]: { body: stylesheet, contentType: "text/css" },
		[IMAGE_URL]: { body: IMAGE, contentType: "image/png" }
	};
}

function check(label, actual, expected) {
	const pass = actual === expected;
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
