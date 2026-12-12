// A resource of a frame is asked from inside the frame first, then through the page. The second step
// used to run only when the first one threw. A frame fetch that came back with a 401, a 403 or a 404
// was taken as the answer, although the page chain differs in ways a server can care about: it sends
// another Referer, retries without one, and ends with the request of the background, the only one
// that carries cookies.
//
// Measured with the extensions on 2026-12-12 (a local server recording every request): in Chromium
// an image inside a frame whose host refuses any Referer was requested once from the frame, answered
// 403 and was lost, while the same image in the top page was saved by the retry without Referer.
import { capture, frameData, html, WIN_ID_ATTRIBUTE_NAME } from "./common.js";

const HOST_URL = "https://example.com/host.html";
const FRAME_URL = "https://frame.example.com/frame.html";
const IMAGE_URL = "https://cdn.example.com/image.svg";
const SVG = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"8\" height=\"8\"></svg>";
const WINDOW_ID = "0.1";
const HOST_PAGE = html("<iframe src=\"" + FRAME_URL + "\" " + WIN_ID_ATTRIBUTE_NAME + "=\"" + WINDOW_ID + "\"></iframe>");
const FRAME_PAGE = html("<img src=\"" + IMAGE_URL + "\">");

let failed = false;

// The frame fetch is refused and the page fetch is not: the page fetch is the one that counts.
for (const refusal of [401, 403, 404]) {
	const image = resource({ frame: refusal, page: 200 });
	const content = await save(image);
	check("after a " + refusal + " in the frame the image is asked through the page", image.requests.join(","), "frame,page");
	check("and it is embedded", content.includes("data:image/svg+xml"), true);
}

// A frame fetch that succeeds is the only request, as before.
{
	const image = resource({ frame: 200, page: 200 });
	const content = await save(image);
	check("a success in the frame is not asked again", image.requests.join(","), "frame");
	check("and it is embedded", content.includes("data:image/svg+xml"), true);
}

// A resource missing everywhere costs one request more. What becomes of the body of an error is not
// this suite's subject (see error-status-bodies.js).
{
	const image = resource({ frame: 404, page: 404 });
	await save(image);
	check("a 404 everywhere is asked twice", image.requests.join(","), "frame,page");
}

// The page chain can fail outright (a network error, a blocked request). The refusal of the frame
// is then still an answer, and the capture goes on with it.
{
	const image = resource({ frame: 403, page: "throw" });
	const content = await save(image);
	check("a page fetch that throws leaves the refusal of the frame", image.requests.join(","), "frame,page");
	check("and the capture completes", content.includes("<iframe"), true);
}

// A server error in the frame is not a refusal: it keeps its retry in reload mode and nothing else.
{
	const image = resource({ frame: 502, page: 200 });
	await save(image);
	check("a 502 in the frame is retried in the frame only", image.requests.join(","), "frame,frame");
}

if (failed) {
	Deno.exit(1);
}

function save(image) {
	return capture({ [IMAGE_URL]: image }, {
		url: HOST_URL,
		content: HOST_PAGE,
		frames: [frameData(WINDOW_ID, FRAME_URL, FRAME_PAGE)]
	});
}

// the fetch of the frame is the one that receives a frameId
function resource(statuses) {
	const result = {
		body: SVG,
		contentType: "image/svg+xml",
		requests: [],
		onRequest: fetchOptions => {
			const from = fetchOptions && fetchOptions.frameId ? "frame" : "page";
			result.requests.push(from);
			if (statuses[from] == "throw") {
				throw new TypeError("NetworkError");
			}
			result.status = statuses[from];
		}
	};
	return result;
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
