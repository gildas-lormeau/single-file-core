// A script whose `src` is empty or made of white space only loads nothing. Measured in Chrome 159 and
// Firefox 162 with a logging server: neither sends a request for `<script src="">`; for
// `<script src=" ">` Chrome sends none and Firefox fetches the page itself, which cannot be parsed as
// a script. No script runs in either case, and the inline content of an element with a `src` never
// runs. With the scripts kept (the default of the harness), the capture resolved such a `src` to the
// URL of the page, fetched the page once more and wrote it in the element as a `data:text/html` URI:
// a useless copy of the page in the saved page. The `src` is now left empty and nothing is fetched.
import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/pages/page.html";
const SCRIPT_URL = "https://example.com/pages/app.js";
const SCRIPT = "document.title = \"app\";";

let failed = false;

for (const [label, src] of [["an empty src", ""], ["a space", " "], ["a tab and a line feed", "\t\n"]]) {
	const { content, pageFetches } = await captureBody("<script src=\"" + src + "\">document.title = \"inline\";</script>");
	check(label + " is left empty", content.includes("<script src></script>"), true);
	check(label + " embeds no copy of the page", content.includes("data:text/html"), false);
	check(label + " does not fetch the page", pageFetches, 0);
}

{
	const { content, pageFetches } = await captureBody("<script src=\"app.js\"></script>");
	check("control: a script is embedded", content.includes("<script src=\"data:text/javascript;base64," + btoa(SCRIPT) + "\"></script>"), true);
	check("control: and the page is not fetched for it", pageFetches, 0);
}

{
	const { content, pageFetches } = await captureBody("<script src=\"page.html\"></script>");
	check("control: a script naming the page fetches it", pageFetches, 1);
	check("control: and embeds it", content.includes("data:text/html"), true);
}

{
	const { content, pageFetches } = await captureBody("<script src=\" \"></script>", { blockScripts: true });
	check("with the scripts blocked, the src is removed as before", content.includes("<script></script>"), true);
	check("and the page is not fetched", pageFetches, 0);
}

{
	const page = html("<script src=\" \"></script>");
	const { content, resources } = await captureArchive(getResources(page), { url: PAGE_URL, content: page });
	check("an archive stores no script", resources.scripts.length, 0);
	check("and leaves the src empty", content.includes("<script src></script>"), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

// The fetches are counted on the Map of the resources: the harness reads every URL from it, and uses
// a Map as it is when it gets one.
async function captureBody(body, options) {
	const page = html(body);
	const resources = getResources(page);
	let pageFetches = 0;
	const get = resources.get.bind(resources);
	resources.get = url => {
		if (url == PAGE_URL) {
			pageFetches++;
		}
		return get(url);
	};
	const content = await capture(resources, { url: PAGE_URL, content: page, ...options });
	return { content, pageFetches };
}

function getResources(page) {
	return new Map([
		[PAGE_URL, { body: page, contentType: "text/html" }],
		[SCRIPT_URL, { body: SCRIPT, contentType: "text/javascript" }]
	]);
}

function check(label, actual, expected) {
	const pass = actual === expected;
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
