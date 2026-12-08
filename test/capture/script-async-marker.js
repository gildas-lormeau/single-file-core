import "./dom.js";

// A script inserted by a script is async with no async attribute, so its serialized form would run
// in document order in the saved page. The content script marks such a script while the page is
// live, and core writes a real async attribute on it once the script is embedded. core read the name
// of the marker from a constant its util object did not carry, so the marker was never found and
// the saved script lost async. It matters only when the scripts are kept.
import { capture, html, helper } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const SCRIPT_URL = "https://example.com/script.js";
const MARKER = helper.ASYNC_SCRIPT_ATTRIBUTE_NAME;
const PAGE = html("<p>page</p>",
	"<script id=\"marked\" src=\"" + SCRIPT_URL + "\" " + MARKER + "=\"\"></script>" +
	"<script id=\"legacy\" src=\"" + SCRIPT_URL + "\" async=\"async\"></script>" +
	"<script id=\"plain\" src=\"" + SCRIPT_URL + "\"></script>");
const RESOURCES = { [PAGE_URL]: { body: PAGE }, [SCRIPT_URL]: { body: "globalThis.ran = true;", contentType: "text/javascript" } };

let failed = false;

{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, blockScripts: false });
	check("the marker has a name", typeof MARKER == "string" && MARKER.length > 0, true);
	check("a marked script is saved with async", /<script\b[^>]*\bid="?marked\b[^>]*\basync\b[^>]*>/.test(scriptTag(content, "marked")), true);
	check("control: a script with async=\"async\" is saved with async", /\sasync\b/.test(scriptTag(content, "legacy").replace(/src=("[^"]*"|\S+)/, "")), true);
	check("control: a plain script is saved without async", /\sasync\b/.test(scriptTag(content, "plain").replace(/src=("[^"]*"|\S+)/, "")), false);
	check("control: the scripts are embedded", scriptTag(content, "plain").includes("src=\"data:") || scriptTag(content, "plain").includes("src=data:"), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function scriptTag(content, id) {
	const match = content.match(new RegExp("<script\\b[^>]*\\bid=\"?" + id + "\\b[^>]*>"));
	return match ? match[0] : "";
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
