import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const VIDEO_URL = "https://example.com/video.mp4";
const IMAGE_URL = "https://example.com/image.png";

let failed = false;

// A video that is not saved loses the src of its <source> elements. The element used to stay as
// <source type=video/mp4>, and Firefox treats a video with a <source> child and nothing to load as a
// failed load: its controls hide the play button and show the status overlay on the poster, now and
// then (measured on a saved page with 9 videos: 8 of 38 loads with the empty elements, 0 of 37
// without). A video without any <source> is not an error for Firefox, so the element is removed.
{
	const page = html("<video controls><source src=\"video.mp4\" type=\"video/mp4\"></video>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, blockVideos: true });
	check("the source of a video that is not saved is removed", content.includes("<source"), false);
	check("and the video stays", content.includes("<video"), true);
}

{
	const page = html("<audio controls><source src=\"audio.mp3\" type=\"audio/mpeg\"></audio>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, blockAudios: true });
	check("the source of an audio that is not saved is removed", content.includes("<source"), false);
}

// A source that could be saved is the whole point of the element.
{
	const page = html("<video controls><source src=\"video.mp4\" type=\"video/mp4\"></video>");
	const content = await capture({
		[PAGE_URL]: { body: page },
		[VIDEO_URL]: { body: "MP4", contentType: "video/mp4" }
	}, { url: PAGE_URL, content: page, blockVideos: false });
	check("a saved source is kept", /<source[^>]*src=("?)data:video\/mp4/.test(content), true);
}

// With the option saving the original URLs, the element is what carries the address of the file
// that was left out, so it stays.
{
	const page = html("<video controls><source src=\"video.mp4\" type=\"video/mp4\"></video>");
	const content = await capture({ [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page, blockVideos: true, saveOriginalURLs: true });
	check("a source recording the original URL is kept", /<source[^>]*data-sf-original-src=/.test(content), true);
}

// <picture> uses <source> with srcset and no src: it is not a media source and must not be caught.
{
	const page = html("<picture><source srcset=\"image.png\" type=\"image/png\"><img src=\"image.png\"></picture>");
	const content = await capture({
		[PAGE_URL]: { body: page },
		[IMAGE_URL]: { body: "PNG", contentType: "image/png" }
	}, { url: PAGE_URL, content: page });
	check("the source of a picture is kept", content.includes("<source"), true);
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
