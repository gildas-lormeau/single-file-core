import "./dom.js";

// The bootstrap of an archive puts the resources back by looking for the names of the entries in the
// text of the page. A page that mentions such a name, in a tutorial or in a link, had it replaced
// with the address of the resource: "images/1.png" was displayed as "blob:null/...". The capture
// knows the page before it numbers the resources, so it leaves out the numbers of the names the page
// holds: in its text, its attributes, its scripts, its style elements and its shadow roots. What is
// checked at the end is the page as the bootstrap displays it, from a real archive.
//
// The last case is the control: a page that mentions no such name keeps the numbers it always had.
import { capture, captureArchive, frameData, html, helper } from "./common.js";
import * as zip from "../../vendor/zip/zip.js";

globalThis.zip = zip;
const { extract } = await import("../../processors/compression/compression-extract.js");

const PAGE_URL = "https://example.com/page.html";
const FRAME_URL = "https://example.com/frame.html";
const FRAME = html("<p>images/0.png</p><img src=\"/img/c.png\">");
const RESOURCES = {
	"https://example.com/img/a.png": { body: "PNG-A", contentType: "image/png" },
	"https://example.com/img/b.png": { body: "PNG-B", contentType: "image/png" },
	"https://example.com/img/c.png": { body: "PNG-C", contentType: "image/png" },
	"https://example.com/a.css": { body: "p{color:red}", contentType: "text/css" },
	"https://example.com/b.css": { body: "p{margin:1px}", contentType: "text/css" }
};
const MENTIONS = [
	"<p>images/0.png</p>",
	"<pre>&lt;img src=\"images/1.png\"&gt;</pre>",
	"<p title=\"images/2.png\">2</p>",
	"<a href=\"https://example.org/images/3.png\">3</a>",
	"<p>stylesheet_0.css and stylesheet_2.css</p>",
	"<p>frames/0/index.html</p>"
];
const SHADOW_MENTION = "<p>images/4.png</p>";

let failed = false;

{
	const { names, displayed } = await getArchive(MENTIONS.join(""), {
		shadowRoots: [{ mode: "open", content: SHADOW_MENTION }],
		host: `<div ${helper.SHADOW_ROOT_ATTRIBUTE_NAME}="0"></div>`
	});
	check("no image takes a number the page holds", names.images, ["images/5.png", "images/6.png"]);
	check("no stylesheet either", names.stylesheets, ["stylesheet_1.css", "stylesheet_3.css"]);
	check("nor the frame", names.frames, ["frames/1/"]);
	check("the frame has its own names to leave out", names.frameImages, ["images/1.png"]);
	check("the mentions are displayed as they were written", MENTIONS.filter(mention => !displayed.includes(mention)), []);
	check("in the shadow root too", displayed.includes(SHADOW_MENTION), true);
	check("the images are displayed", ["PNG-A", "PNG-B"].filter(body => !displayed.includes("data:image/png;base64," + btoa(body))), []);
	check("the stylesheets too", displayed.match(/href="?data:text\/css/g).length, 2);
	check("and the frame, with its text and its image", isFrameDisplayed(displayed), true);
}

{
	const { names, displayed } = await getArchive("<p>nothing</p>");
	check("control: the names of a page without mentions", [names.images, names.stylesheets, names.frames], [["images/0.png", "images/1.png"], ["stylesheet_0.css", "stylesheet_1.css"], ["frames/0/"]]);
	check("control: its frame is displayed", isFrameDisplayed(displayed), true);
}

{
	const page = html("<p>images/0.png</p><img src=\"/img/a.png\">");
	const content = await capture({ ...RESOURCES, [PAGE_URL]: { body: page } }, { url: PAGE_URL, content: page });
	check("control: a page saved as one HTML file is not concerned", content.includes("<p>images/0.png</p>") && content.includes(btoa("PNG-A")), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function getArchive(mentions, { shadowRoots = [], host = "" } = {}) {
	const page = html(mentions + host + "<img src=\"/img/a.png\"><img src=\"/img/b.png\"><iframe " + helper.WIN_ID_ATTRIBUTE_NAME + "=\"0.0\" src=\"" + FRAME_URL + "\"></iframe>",
		"<link rel=\"stylesheet\" href=\"/a.css\"><link rel=\"stylesheet\" href=\"/b.css\">");
	const { content, resources } = await captureArchive({ ...RESOURCES, [PAGE_URL]: { body: page } },
		{ url: PAGE_URL, content: page, shadowRoots, frames: [frameData("0.0", FRAME_URL, FRAME)] });
	const [frame] = resources.frames;
	const names = {
		images: getNames(resources.images),
		stylesheets: getNames(resources.stylesheets),
		frames: getNames(resources.frames),
		frameImages: getNames(frame.resources.images)
	};
	const writer = new zip.ZipWriter(new zip.BlobWriter("application/zip"), { useWebWorkers: false });
	await addPage(writer, "", { content, resources });
	const { docContent } = await extract(await writer.close(), { noBlobURL: true, zipOptions: { useWebWorkers: false } });
	return { names, displayed: docContent };
}

async function addPage(writer, prefix, { content, resources }) {
	await writer.add(prefix + "index.html", new zip.TextReader(content));
	for (const { name, content } of [...resources.images, ...resources.stylesheets]) {
		await writer.add(prefix + name, typeof content == "string" ? new zip.TextReader(content) : new zip.Uint8ArrayReader(new Uint8Array(content)));
	}
	for (const frame of resources.frames) {
		await addPage(writer, prefix + frame.name, frame);
	}
}

function getNames(resources) {
	return resources.map(({ name }) => name).sort();
}

function isFrameDisplayed(displayed) {
	const [, data] = displayed.match(/data:text\/html;base64,([\w+/=]+)/) || [];
	const frame = data && globalThis.atob(data);
	return Boolean(frame) && frame.includes("<p>images/0.png</p>") && frame.includes("data:image/png;base64," + btoa("PNG-C"));
}

function check(label, actual, expected) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${JSON.stringify(actual)}${ok ? "" : " (expected " + JSON.stringify(expected) + ")"}`);
	failed ||= !ok;
}
