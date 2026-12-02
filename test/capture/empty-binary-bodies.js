import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 0x49, 0x48, 0x44, 0x52]);
const HIDING_RULE = "{display:none!important}";

let failed = false;

// A resource embedded in the page that ends up without content is written as `data:,`, and the
// rest of the code goes by that value: the rule hiding the images without content, the mark of the
// images that were broken on the page, the removal of a missing poster. An image is embedded
// whatever its status, because a browser displays the body of a 404 (see error-status-bodies.js),
// and nothing looked at the size of that body: an answer without any body, which is how many
// servers answer 404, was embedded as it stood and gave `data:application/octet-stream;base64,`,
// a data URI holding nothing. It displays as `data:,` does and matched none of the above, so an
// image the page displayed and the capture lost that way stayed visible as a broken image.
// Measured with the CLI on a server answering 404 with no body. A body of zero bytes is now
// written as `data:,`, whatever the status and the type of the answer.
//
// The fetch of this harness answers `text/html` when a resource declares no type, and an image
// answered as HTML is refused before its size matters, so the fixtures name the type a browser
// reports for an answer without one.
{
	const page = await capturePage("<img id=\"lost\" src=\"missing.png\">", { "https://example.com/missing.png": { body: "", status: 404, contentType: "application/octet-stream" } });
	check("an image answered 404 without body is written as data:,", /<img id="lost"[^>]*src="data:,"/.test(page), true);
	check("no empty data URI with a type is left", /data:[a-z/-]+;base64,"/.test(page), false);
	check("the image is hidden by the rule of the images without content", page.includes(HIDING_RULE), true);
}

// The status is not the point: a 200 without body is no image either.
{
	const page = await capturePage("<img id=\"lost\" src=\"empty.png\">", { "https://example.com/empty.png": { body: "", contentType: "image/png" } });
	check("an image answered 200 without body is written as data:,", /<img id="lost"[^>]*src="data:,"/.test(page), true);
}

// The same answer reached from a stylesheet.
{
	const page = await capturePage("<p class=\"x\">x</p>", { "https://example.com/missing.png": { body: "", status: 404, contentType: "application/octet-stream" } }, "<style>.x{background:url(missing.png)}</style>");
	check("a CSS image answered without body is written as data:,", /background:url\(data:,\)/.test(page), true);
}

// In an archive the resources are files, and the same answer became a file of zero bytes that the
// page referenced: the image was not written as `data:,` there either, and was not hidden.
{
	const content = html("<img id=\"lost\" src=\"missing.png\"><p class=\"x\">x</p>", "<style>.x{background:url(other.png)}</style>");
	const empty = { body: "", status: 404, contentType: "application/octet-stream" };
	const pageData = await captureArchive({ [PAGE_URL]: { body: content }, "https://example.com/missing.png": empty, "https://example.com/other.png": empty }, { url: PAGE_URL, content });
	const stylesheets = pageData.content + pageData.resources.stylesheets.map(resource => resource.content).join("");
	check("in an archive, an image answered without body is written as data:,", /<img id="lost"[^>]*src="data:,"/.test(pageData.content), true);
	check("and a CSS image too", /background:url\(data:,\)/.test(stylesheets), true);
	check("no empty file is stored for them", pageData.resources.images.length, 0);
	check("the image is hidden by the rule of the images without content", pageData.content.includes(HIDING_RULE), true);
}

// Control: the case error-status-bodies.js exists for is untouched, a 404 with an image body is
// still embedded.
{
	const page = await capturePage("<img id=\"globe\" src=\"globe.png\">", { "https://example.com/globe.png": { body: PNG_BYTES, status: 404, contentType: "image/png" } });
	check("control: a 404 image with a body is still embedded", /<img id="globe"[^>]*src="data:image\/png;base64,[A-Za-z0-9+/]/.test(page), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function capturePage(body, pageResources, head = "") {
	const content = html(body, head);
	return capture({ [PAGE_URL]: { body: content }, ...pageResources }, { url: PAGE_URL, content });
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
