import { createProcessor, frameData, html, WIN_ID_ATTRIBUTE_NAME } from "./common.js";

// skipPendingResources ends the wait for the downloads that are still pending, and the capture goes
// on with what it has. A server that never answers used to block a capture for ever unless
// networkTimeout was set: the extensions show a button that calls this.
//
// What is dropped is everything already requested, including the requests waiting for a slot of
// their host behind the ones that hang. What is requested afterwards is still downloaded.

const PAGE_URL = "https://example.com/page.html";
const FAST_URL = "https://example.com/fast.png";
const HUNG_URL = "https://example.com/hung.png";
const FAST_CONTENT = btoa("FASTDATA");
const FAST_RESOURCE = { body: "FASTDATA", contentType: "image/png" };
const HUNG_RESOURCE = { hang: true };
const SKIP_DELAY = 100;
const CAPTURE_TIMEOUT = 5000;

let failed = false;
let unhandled = 0;

globalThis.addEventListener("unhandledrejection", event => {
	unhandled++;
	event.preventDefault();
});

// The control: without the call, the capture really is blocked by these fixtures.
{
	const { outcome, pending } = await captureAndSkip({
		[PAGE_URL]: { body: html("<img src=\"" + HUNG_URL + "\">") },
		[HUNG_URL]: HUNG_RESOURCE
	}, { skip: false, timeout: 500 });
	check("a server that never answers blocks a capture", outcome, "blocked");
	check("the blocked download is counted as pending", pending, 1);
}

for (const [label, resource] of [["never answers", HUNG_RESOURCE], ["stops in the middle of the body", { body: "HALF", hangBody: true, contentType: "image/png" }]]) {
	const { outcome, content, pending } = await captureAndSkip({
		[PAGE_URL]: { body: html("<img id=fast src=\"" + FAST_URL + "\"><img id=hung src=\"" + HUNG_URL + "\"><p>end</p>") },
		[FAST_URL]: FAST_RESOURCE,
		[HUNG_URL]: resource
	});
	check("an image that " + label + " no longer blocks the capture", outcome, "completed");
	check("only that image was pending (" + label + ")", pending, 1);
	check("the image already downloaded is kept (" + label + ")", content.includes(FAST_CONTENT), true);
	check("the skipped image is empty (" + label + ")", /<img id="?hung"? src="?data:,/.test(content), true);
}

// With 2 requests at a time for a host, the last 4 images wait behind the first 2. One call is
// enough, and nothing is asked again to the server that does not answer.
{
	let requested = 0;
	const resources = { [FAST_URL]: FAST_RESOURCE };
	let page = "";
	for (let index = 0; index < 6; index++) {
		const url = "https://slow.example.com/" + index + ".png";
		resources[url] = { hang: true, onRequest: () => requested++ };
		page += "<img src=\"" + url + "\">";
	}
	resources[PAGE_URL] = { body: html(page + "<img src=\"" + FAST_URL + "\">") };
	const { outcome, content } = await captureAndSkip(resources, { options: { maxParallelRequestsPerHost: 2 } });
	check("one call also ends the wait of the queued requests", outcome, "completed");
	check("the queued requests are not sent", requested, 2);
	check("the image of the other host is kept", content.includes(FAST_CONTENT), true);
}

// The stylesheets are downloaded before the images, which are known but not requested yet when the
// call comes. They are not part of the wait and have to be downloaded.
{
	const { outcome, content } = await captureAndSkip({
		[PAGE_URL]: { body: html("<img src=\"" + FAST_URL + "\"><p>end</p>", "<link rel=stylesheet href=\"https://example.com/hung.css\">") },
		["https://example.com/hung.css"]: HUNG_RESOURCE,
		[FAST_URL]: FAST_RESOURCE
	});
	check("a stylesheet that never answers no longer blocks the capture", outcome, "completed");
	check("an image requested after the call is downloaded", content.includes(FAST_CONTENT), true);
}

{
	const frameURL = "https://example.com/frame.html";
	const { outcome, content } = await captureAndSkip({
		[PAGE_URL]: { body: html("<iframe " + WIN_ID_ATTRIBUTE_NAME + "=\"0.1\" src=\"" + frameURL + "\"></iframe><img src=\"" + FAST_URL + "\">") },
		[HUNG_URL]: HUNG_RESOURCE,
		[FAST_URL]: FAST_RESOURCE
	}, { options: { frames: [frameData("0.1", frameURL, html("<p>frame text</p><img src=\"" + HUNG_URL + "\">"))] } });
	check("an image of a frame no longer blocks the capture", outcome, "completed");
	check("the frame is kept", content.includes("frame text"), true);
	check("the image of the page is kept", content.includes(FAST_CONTENT), true);
}

// A capture nobody blocks: the call finds nothing to end.
{
	const processor = createProcessor({ [PAGE_URL]: { body: html("<img src=\"" + FAST_URL + "\">") }, [FAST_URL]: FAST_RESOURCE }, { url: PAGE_URL });
	processor.skipPendingResources();
	await processor.run();
	processor.skipPendingResources();
	const { content } = await processor.getPageData();
	check("a call before and after the capture loses nothing", content.includes(FAST_CONTENT), true);
	check("nothing is pending after a capture", processor.getPendingResourcesCount(), 0);
}

{
	const { manifest } = await captureAndSkip({
		[PAGE_URL]: { body: html("<img src=\"" + HUNG_URL + "\">") },
		[HUNG_URL]: HUNG_RESOURCE
	}, { options: { manifest: true } });
	const entry = manifest.frames[0].resources.find(({ url }) => url == HUNG_URL);
	check("the manifest says that the download failed", entry.outcome, "failed");
	check("the manifest says why", entry.error, "download skipped");
}

await new Promise(resolve => setTimeout(resolve, SKIP_DELAY));
check("no unhandled rejection is reported", unhandled, 0);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");
Deno.exit(0);

async function captureAndSkip(resources, { skip = true, timeout = CAPTURE_TIMEOUT, options } = {}) {
	const processor = createProcessor(resources, { url: PAGE_URL, ...options });
	const running = processor.run().then(() => "completed", () => "rejected");
	await new Promise(resolve => setTimeout(resolve, SKIP_DELAY));
	const pending = processor.getPendingResourcesCount();
	if (skip) {
		processor.skipPendingResources();
	}
	const outcome = await Promise.race([running, new Promise(resolve => setTimeout(() => resolve("blocked"), timeout))]);
	if (!skip) {
		processor.skipPendingResources();
		await running;
	}
	const pageData = outcome == "completed" ? await processor.getPageData() : { content: "" };
	return { outcome, pending, content: pageData.content, manifest: pageData.manifest };
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
