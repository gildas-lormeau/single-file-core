// A URL made of white space only, `src=" "`, resolves to the URL of the page itself. Measured with a
// logging server: Chrome 159 fetches the page again only for `<video src=" ">`, Firefox 162 does for
// most elements, and in both the answer is HTML, which is no image, media, stylesheet or PDF. The
// capture resolved such a URL too and fetched the page once more for each of them. The answer was
// dropped for the images and the media, but it was written in the saved page for an `<embed>` or an
// `<object>` typed as a PDF, as a `data:text/html` URI: a copy of the page in itself. A white-space
// URL is no longer resolved, as an empty one never was, and the saved element is the one a resource
// that cannot be fetched gives.
import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/pages/page.html";
const IMAGE_URL = "https://example.com/pages/small.png";
const IMAGE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 1, 1, 1]);
const IMAGE_DATA_URI = "data:image/png;base64,iVBORw0KGgoBAQEB";
const CASES = [
	["an image", "<img src=\" \">", "<img src=\"data:,\">"],
	["an image, a tab and a line feed", "<img src=\"\t\n\">", "<img src=\"data:,\">"],
	["a poster and a video", "<video poster=\" \" src=\" \"></video>", "<video poster=\"data:,\"></video>"],
	["an audio", "<audio src=\" \"></audio>", "<audio></audio>"],
	["an image button", "<input type=\"image\" src=\" \">", "<input type=\"image\" src=\"data:,\">"],
	["an SVG object", "<object data=\" \" type=\"image/svg+xml\"></object>", "<object data=\"data:,\" type=\"image/svg+xml\"></object>"],
	["a PDF object", "<object data=\" \" type=\"application/pdf\"></object>", "<object data=\"data:,\" type=\"application/pdf\"></object>"],
	["a PDF embed", "<embed src=\" \" type=\"application/pdf\">", "<embed src=\"data:,\" type=\"application/pdf\">"],
	["an SVG image", "<svg><image href=\" \"></image></svg>", "<svg><image href=\"data:,\"></image></svg>"],
	["an SVG use, href", "<svg><use href=\" \"></use></svg>", "<svg><use href=\"data:,\"></use></svg>"],
	["an SVG use, xlink:href", "<svg><use xlink:href=\" \"></use></svg>", "<svg><use xlink:href=\"data:,\"></use></svg>"],
	["a table background", "<table background=\" \"></table>", "<table background=\"data:,\"></table>"]
];

let failed = false;

for (const [label, body, expected] of CASES) {
	const { content, pageFetches } = await captureBody(body);
	check(label, getBody(content), expected);
	check(label + " does not fetch the page", pageFetches, 0);
}

{
	const { content, pageFetches } = await captureBody("<p>Text</p>", "<style>@import \" \";@import url(\" \");p{color:red}</style>");
	check("imports", content.includes("<style>@import \"data:,\";@import url(data:,);p{color:red}</style>"), true);
	check("imports do not fetch the page", pageFetches, 0);
}

for (const [label, body] of [CASES[0], CASES[7], CASES[9]]) {
	const page = html(body);
	const resources = getResources(page);
	const pageFetches = countPageFetches(resources);
	const { content } = await captureArchive(resources, { url: PAGE_URL, content: page });
	check("in an archive, " + label + " stores no copy of the page", content.includes("data:,"), true);
	check("in an archive, " + label + " does not fetch the page", pageFetches(), 0);
}

{
	const { content, pageFetches } = await captureBody("<img src=\" small.png \">");
	check("control: a URL between spaces is saved", getBody(content), "<img src=\"" + IMAGE_DATA_URI + "\">");
	check("control: and the page is not fetched for it", pageFetches, 0);
}

{
	const { pageFetches } = await captureBody("<img src=\"page.html\">");
	check("control: an image naming the page fetches it", pageFetches, 1);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function captureBody(body, head = "") {
	const page = html(body, head);
	const resources = getResources(page);
	const pageFetches = countPageFetches(resources);
	const content = await capture(resources, { url: PAGE_URL, content: page });
	return { content, pageFetches: pageFetches() };
}

function getBody(content) {
	return content.replace(/^.*<body>/, "").replace("</body></html>", "");
}

function getResources(page) {
	return new Map([
		[PAGE_URL, { body: page, contentType: "text/html" }],
		[IMAGE_URL, { body: IMAGE, contentType: "image/png" }]
	]);
}

// The fetches are counted on the Map of the resources: the harness reads every URL from it, and uses
// a Map as it is when it gets one.
function countPageFetches(resources) {
	let pageFetches = 0;
	const get = resources.get.bind(resources);
	resources.get = url => {
		if (url == PAGE_URL) {
			pageFetches++;
		}
		return get(url);
	};
	return () => pageFetches;
}

function check(label, actual, expected) {
	const pass = actual === expected;
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
