// A resource at a `file:` URL is a file of the machine saving the page, and the fetch core is given
// can often read it: the command line tool fetches outside the browser what the page cannot fetch,
// and in Firefox its script runs with the rights of the page. A page from the web that referenced
// `file:///etc/hosts` as an image got the file embedded in its saved copy, so whoever received the
// saved page received the file. The tool now refuses those requests itself, but two cases never
// reach its test, because the fetch of a local page reads the file directly: a frame from the web
// inside a local page (measured with Chromium and Firefox) and a stylesheet from the web inside a
// local page (Firefox). So the rule is applied here, before the fetch is asked: a `file:` URL is
// fetched for a document that is not served over HTTP, and not for a stylesheet that is.
//
// The document is identified by its own URL, never by its base URL: `<base href="file:///…">` is
// written by the page.
import { capture, captureArchive, frameData, html, WIN_ID_ATTRIBUTE_NAME } from "./common.js";

const WEB_PAGE_URL = "https://example.com/page.html";
const WEB_FRAME_URL = "https://frames.example/frame.html";
const WEB_STYLESHEET_URL = "https://example.com/style.css";
const LOCAL_PAGE_URL = "file:///home/user/pages/page.html";
const LOCAL_FRAME_URL = "file:///home/user/pages/frame.html";
const LOCAL_STYLESHEET_URL = "file:///home/user/pages/style.css";
const LOCAL_IMPORT_URL = "file:///home/user/private/import.css";
const LOCAL_FILE_URL = "file:///home/user/private/file.png";
const FRAME_WINDOW_ID = "0.1";
const LOCAL_CONTENT = "LOCALFILE";
// what the saved page holds of the file when it is embedded, as an image and as a stylesheet
const LOCAL_CONTENT_BASE64 = btoa(LOCAL_CONTENT);
const IMPORT_MARKER = "rgb(1, 2, 3)";

let failed = false;

// The cases the rule exists for. Each one names the page, what references the file and how.
const REFUSED = {
	"a page from the web": {
		url: WEB_PAGE_URL,
		page: html("<img src=\"" + LOCAL_FILE_URL + "\">")
	},
	"a page from the web, the scheme in capitals": {
		url: WEB_PAGE_URL,
		page: html("<img src=\"" + LOCAL_FILE_URL.replace("file:", "FILE:") + "\">")
	},
	"a page from the web with a local base URL": {
		url: WEB_PAGE_URL,
		page: html("<img src=\"file.png\">", "<base href=\"file:///home/user/private/\">")
	},
	"a page from the web, in a style attribute": {
		url: WEB_PAGE_URL,
		page: html("<div style=\"background-image:url(" + LOCAL_FILE_URL + ")\">x</div>")
	},
	"a page from the web, in a style element": {
		url: WEB_PAGE_URL,
		page: html("<p>x</p>", "<style>p{background-image:url(" + LOCAL_FILE_URL + ")}</style>")
	},
	"a page from the web, as a stylesheet": {
		url: WEB_PAGE_URL,
		page: html("<p>x</p>", "<link rel=stylesheet href=\"" + LOCAL_IMPORT_URL + "\">")
	},
	"a page from the web, as an imported stylesheet": {
		url: WEB_PAGE_URL,
		page: html("<p>x</p>", "<style>@import url(" + LOCAL_IMPORT_URL + ");</style>")
	},
	"a frame from the web in a local page": {
		url: LOCAL_PAGE_URL,
		page: html("<iframe src=\"" + WEB_FRAME_URL + "\" " + WIN_ID_ATTRIBUTE_NAME + "=\"" + FRAME_WINDOW_ID + "\"></iframe>"),
		frame: { url: WEB_FRAME_URL, baseURI: WEB_FRAME_URL, content: html("<img src=\"" + LOCAL_FILE_URL + "\">") }
	},
	"a frame from the web with a local base URL in a local page": {
		url: LOCAL_PAGE_URL,
		page: html("<iframe src=\"" + WEB_FRAME_URL + "\" " + WIN_ID_ATTRIBUTE_NAME + "=\"" + FRAME_WINDOW_ID + "\"></iframe>"),
		frame: { url: WEB_FRAME_URL, baseURI: "file:///home/user/private/", content: html("<img src=\"file.png\">", "<base href=\"file:///home/user/private/\">") }
	},
	"a stylesheet from the web in a local page": {
		url: LOCAL_PAGE_URL,
		page: html("<p>x</p>", "<link rel=stylesheet href=\"" + WEB_STYLESHEET_URL + "\">"),
		stylesheet: "p{background-image:url(" + LOCAL_FILE_URL + ")}"
	},
	"a stylesheet from the web importing a local one in a local page": {
		url: LOCAL_PAGE_URL,
		page: html("<p>x</p>", "<link rel=stylesheet href=\"" + WEB_STYLESHEET_URL + "\">"),
		stylesheet: "@import url(" + LOCAL_IMPORT_URL + ");"
	}
};

// What must keep working: a local page and what it loads from the machine. A fix refusing every
// `file:` URL would pass all the cases above.
const ALLOWED = {
	"a local page": {
		url: LOCAL_PAGE_URL,
		page: html("<img src=\"" + LOCAL_FILE_URL + "\">")
	},
	"a local page, in a local stylesheet": {
		url: LOCAL_PAGE_URL,
		page: html("<p>x</p>", "<link rel=stylesheet href=\"" + LOCAL_STYLESHEET_URL + "\">")
	},
	"a local page, as an imported stylesheet": {
		url: LOCAL_PAGE_URL,
		page: html("<p>x</p>", "<style>@import url(" + LOCAL_IMPORT_URL + ");</style>")
	},
	"a local frame in a local page": {
		url: LOCAL_PAGE_URL,
		page: html("<iframe src=\"" + LOCAL_FRAME_URL + "\" " + WIN_ID_ATTRIBUTE_NAME + "=\"" + FRAME_WINDOW_ID + "\"></iframe>"),
		frame: { url: LOCAL_FRAME_URL, baseURI: LOCAL_FRAME_URL, content: html("<img src=\"" + LOCAL_FILE_URL + "\">") }
	},
	"a frame without a URL of its own in a local page": {
		url: LOCAL_PAGE_URL,
		page: html("<iframe srcdoc=\"x\" " + WIN_ID_ATTRIBUTE_NAME + "=\"" + FRAME_WINDOW_ID + "\"></iframe>"),
		frame: { url: "about:srcdoc", baseURI: LOCAL_PAGE_URL, content: html("<img src=\"" + LOCAL_FILE_URL + "\">") }
	}
};

// Both helpers are run: the one writing a single file and the one writing an archive fetch the
// stylesheets and the resources through their own code.
for (const [mode, run] of Object.entries({ "single file": runCapture, archive: runArchive })) {
	for (const [label, testCase] of Object.entries(REFUSED)) {
		const { requested, saved } = await run(testCase);
		check(mode + ", " + label + ": no local file is requested", requested.join(", "), "");
		check(mode + ", " + label + ": no local content is saved", holdsLocalContent(saved), false);
	}
	for (const [label, testCase] of Object.entries(ALLOWED)) {
		const { requested, saved } = await run(testCase);
		check(mode + ", control, " + label + ": the local file is requested", requested.length > 0, true);
		check(mode + ", control, " + label + ": its content is saved", holdsLocalContent(saved), true);
	}
}

// In raw mode a frame has no captured content and its document is fetched from its URL, so the
// frame itself is the local file.
{
	const requested = [];
	const page = html("<iframe src=\"" + LOCAL_FRAME_URL + "\"></iframe><p>host</p>");
	const content = await capture({
		[WEB_PAGE_URL]: { body: page },
		[LOCAL_FRAME_URL]: { body: html("<p>" + LOCAL_CONTENT + "</p>"), onRequest: () => requested.push(LOCAL_FRAME_URL) }
	}, { url: WEB_PAGE_URL, saveRawPage: true });
	check("raw mode, a local frame in a page from the web: the frame is not requested", requested.join(", "), "");
	check("raw mode, a local frame in a page from the web: no local content is saved", content.includes(LOCAL_CONTENT), false);
	check("raw mode: the host is kept", content.includes("host"), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function getResources({ url, page, frame, stylesheet }, requested) {
	const record = name => ({ onRequest: () => requested.push(name) });
	const resources = {
		[url]: { body: page },
		[LOCAL_FILE_URL]: { body: LOCAL_CONTENT, contentType: "image/png", ...record(LOCAL_FILE_URL) },
		[LOCAL_STYLESHEET_URL]: { body: "p{background-image:url(" + LOCAL_FILE_URL + ")}", contentType: "text/css", ...record(LOCAL_STYLESHEET_URL) },
		[LOCAL_IMPORT_URL]: { body: "p{color:" + IMPORT_MARKER + "}", contentType: "text/css", ...record(LOCAL_IMPORT_URL) }
	};
	if (stylesheet) {
		resources[WEB_STYLESHEET_URL] = { body: stylesheet, contentType: "text/css" };
	}
	if (frame) {
		resources[frame.url] = { body: frame.content };
	}
	return resources;
}

function getOptions({ url, page, frame }) {
	const options = { url, content: page, removeUnusedStyles: false };
	if (frame) {
		options.frames = [{ ...frameData(FRAME_WINDOW_ID, frame.baseURI, frame.content), url: frame.url }];
	}
	return options;
}

async function runCapture(testCase) {
	const requested = [];
	const saved = await capture(getResources(testCase, requested), getOptions(testCase));
	return { requested, saved };
}

// The archive keeps its resources as separate files: everything it would write is searched.
async function runArchive(testCase) {
	const requested = [];
	const pageData = await captureArchive(getResources(testCase, requested), getOptions(testCase));
	return { requested, saved: JSON.stringify(pageData, (key, value) => value instanceof Uint8Array ? new TextDecoder().decode(value) : value) };
}

function holdsLocalContent(saved) {
	return saved.includes(LOCAL_CONTENT) || saved.includes(LOCAL_CONTENT_BASE64) || saved.replace(/rgb\(1, ?2, ?3\)/g, IMPORT_MARKER).includes(IMPORT_MARKER);
}

function check(label, actual, expected) {
	const ok = actual === expected;
	if (!ok) {
		failed = true;
	}
	console.log((ok ? "ok   " : "FAIL ") + label + (ok ? "" : " — got " + JSON.stringify(actual) + ", expected " + JSON.stringify(expected)));
}
