import "./dom.js";

// In archive mode with imageReductionFactor above 1, an image is resized before it is registered.
// The resize was also given an image whose fetch had failed: `new Blob([undefined])` holds the 9
// characters "undefined", the resize returned them unchanged, and they were registered as an image.
// The archive got a file images/N.ext holding "undefined" and the <img> pointed at it, where a
// failed image is otherwise left as `data:,` with nothing registered. An image without content is
// no longer resized.
import { captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const LOST_URL = "https://example.com/lost.png";
const PAGE = html("<img id=\"lost\" src=\"" + LOST_URL + "\">");
const RESOURCES = { [PAGE_URL]: { body: PAGE }, [LOST_URL]: { body: "", status: 404 } };

let failed = false;

for (const imageReductionFactor of [2, 1]) {
	const label = imageReductionFactor > 1 ? "" : " (control: no reduction)";
	const { content, resources } = await captureArchive(RESOURCES, { url: PAGE_URL, content: PAGE, imageReductionFactor });
	check("a failed image is not registered" + label, Array.from(resources.images.values()).length, 0);
	check("its src is the empty resource" + label, (content.match(/<img id="?lost"? src="?([^" >]*)/) || [])[1], "data:,");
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
