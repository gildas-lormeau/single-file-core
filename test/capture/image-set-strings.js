// The images of `image-set()` can be written as strings: `image-set("hero.avif" type("image/avif"))`
// is the same as `image-set(url(hero.avif) type("image/avif"))`. The capture only read the `url()`
// functions, so these images were neither resolved nor fetched, and the saved page kept a relative
// path that its content security policy blocks. The declaration still wins over the `url()` fallback
// written before it, so the fallback was not displayed either: the front page of standardebooks.org
// lost its background image that way. The strings are now read as URLs. Only the direct children of
// the function are images, the string of `type()` is a MIME type.
import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/pages/page.html";
const STYLESHEET_URL = "https://example.com/css/style.css";
const SMALL_IMAGE_URL = "https://example.com/images/small.png";
const LARGE_IMAGE_URL = "https://example.com/images/large.png";
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const SMALL_IMAGE = new Uint8Array([...PNG_SIGNATURE, 1, 1, 1, 1]);
const LARGE_IMAGE = new Uint8Array([...PNG_SIGNATURE, 2, 2, 2, 2]);
const SMALL_DATA_URI = "url(data:image/png;base64,iVBORw0KGgoBAQEB)";
const LARGE_DATA_URI = "url(data:image/png;base64,iVBORw0KGgoCAgIC)";
const EMPTY_DATA_URI = "url(data:,)";

let failed = false;

check("strings of a linked stylesheet, resolved against its URL",
	await captureStylesheet("h1{background-image:image-set(\"../images/small.png\" 1x, \"../images/large.png\" 2x)}"),
	"h1{background-image:image-set(" + SMALL_DATA_URI + "1x," + LARGE_DATA_URI + "2x)}");
check("the string of type() is kept",
	await captureStylesheet("h1{background-image:image-set(\"/images/small.png\" type(\"image/png\"))}"),
	"h1{background-image:image-set(" + SMALL_DATA_URI + "type(\"image/png\"))}");
check("the prefixed function, a name in upper case",
	await captureStylesheet("h1{background-image:-webkit-image-set(\"/images/small.png\" 1x);list-style-image:IMAGE-SET(\"/images/large.png\" 1x)}"),
	"h1{background-image:-webkit-image-set(" + SMALL_DATA_URI + "1x);list-style-image:IMAGE-SET(" + LARGE_DATA_URI + "1x)}");
check("a custom property",
	await captureStylesheet("h1{--hero:image-set(\"/images/small.png\" 1x);background-image:var(--hero)}"),
	"h1{--hero:image-set(" + SMALL_DATA_URI + "1x);background-image:var(--hero)}");
check("strings and url() in one function",
	await captureStylesheet("h1{background-image:image-set(\"/images/small.png\" 1x, url(/images/large.png) 2x)}"),
	"h1{background-image:image-set(" + SMALL_DATA_URI + "1x," + LARGE_DATA_URI + "2x)}");
check("blocked images",
	await captureStylesheet("h1{background-image:image-set(\"/images/small.png\" 1x)}", { blockImages: true }),
	"h1{background-image:image-set(" + EMPTY_DATA_URI + "1x)}");
check("control: a string outside of image-set()",
	await captureStylesheet("h1::before{content:\"/images/small.png\"}"),
	"h1::before{content:\"/images/small.png\"}");

{
	const content = await captureStylesheet("h1{background:url(/images/small.png);background-image:image-set(\"/images/large.png\" 2x, \"/images/small.png\" 1x)}", { groupDuplicateImages: true });
	const variable = content.match(/var\(--sf-img-\d+\)/);
	check("an image shared with the url() fallback is grouped",
		content.includes("h1{background:" + variable + ";background-image:image-set(" + LARGE_DATA_URI + "2x," + variable + " 1x)}"), true);
}

{
	const page = html("<h1 style='background-image:image-set(\"../images/small.png\" 1x)'>Title</h1>");
	const content = await capture(getResources(page), { url: PAGE_URL, content: page });
	check("a style attribute", content.includes("image-set(" + SMALL_DATA_URI + "1x)"), true);
}

{
	const page = html("<h1>Title</h1>", "<style>h1{background-image:image-set(\"../images/small.png\" 1x, \"../images/large.png\" 2x)}</style>");
	const { content, resources } = await captureArchive(getResources(page), { url: PAGE_URL, content: page });
	const names = resources.images.map(resource => resource.name);
	check("an archive stores both images", names.length, 2);
	check("and its stylesheet names the files", names.filter(name => content.includes("url(" + name + ")")).length, 2);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function captureStylesheet(stylesheet, options) {
	const page = html("<h1>Title</h1>", "<link rel=\"stylesheet\" href=\"" + STYLESHEET_URL + "\">");
	const content = await capture(getResources(page, stylesheet), { url: PAGE_URL, content: page, ...options });
	return Array.from(content.matchAll(/<style>([^<]*)<\/style>/g)).map(match => match[1]).join("");
}

function getResources(page, stylesheet = "") {
	return {
		[PAGE_URL]: { body: page },
		[STYLESHEET_URL]: { body: stylesheet, contentType: "text/css" },
		[SMALL_IMAGE_URL]: { body: SMALL_IMAGE, contentType: "image/png" },
		[LARGE_IMAGE_URL]: { body: LARGE_IMAGE, contentType: "image/png" }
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
