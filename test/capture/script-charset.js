/* global TextEncoder, atob */
import "./dom.js";

// A classic script is decoded with the charset of its response, else with its `charset` attribute,
// else with the encoding of its document. The saved page is always UTF-8 and the script was stored
// byte for byte: a Shift_JIS script of a Shift_JIS page, or one served with `charset=shift_jis`, was
// read as UTF-8 in the saved page and its strings came out garbled, in a single file and in an
// archive (seen in Chrome and Firefox, with the scripts kept). The option that carried the charset
// to the fetch was dropped on the way, and the page charset was read from `<meta http-equiv>` only.
//
// The script is now converted to UTF-8 when it is saved, and its `charset` attribute is removed,
// which holds in every browser and in an archive. The encoding of the document comes from the
// content side as an attribute on the script (`document.characterSet` covers a charset given by the
// HTTP header alone), and from the meta element when the page is not captured from a live document.
// A module script is always UTF-8 and is left alone, and so is a script starting with a byte order
// mark, which wins over every declaration.
import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const SCRIPT_URL = "https://example.com/script.js";
const TEXT = "document.title = \"日本語\";";
const PREFIX = "document.title = \"";
const SJIS_BYTES = new Uint8Array([...ascii(PREFIX), 0x93, 0xFA, 0x96, 0x7B, 0x8C, 0xEA, ...ascii("\";")]);
const UTF8_BYTES = new TextEncoder().encode(TEXT);
const UTF8_MARK = [0xEF, 0xBB, 0xBF];
const MARKER = "data-single-file-script-charset=\"Shift_JIS\"";

let failed = false;

{
	const content = await save("<script src=\"script.js\"></script>", "", { body: SJIS_BYTES, contentType: "text/javascript; charset=shift_jis" });
	check("a script served with a charset is converted to UTF-8", scriptText(content), TEXT);
}
{
	const content = await save("<script src=\"script.js\" " + MARKER + "></script>", "", { body: SJIS_BYTES, contentType: "text/javascript" });
	check("a script in the encoding of its document is converted", scriptText(content), TEXT);
	check("and the marker of the content side is removed", content.includes("script-charset"), false);
}
{
	const content = await save("<script src=\"script.js\"></script>", "<meta charset=\"shift_jis\">", { body: SJIS_BYTES, contentType: "text/javascript" });
	check("without a marker the meta element gives the encoding", scriptText(content), TEXT);
}
{
	const content = await save("<script src=\"script.js\" charset=\"shift_jis\"></script>", "", { body: SJIS_BYTES, contentType: "text/javascript" });
	check("a script with a charset attribute is converted", scriptText(content), TEXT);
	check("and loses the attribute, which would decode the UTF-8 text again", /<script[^>]*charset/.test(content), false);
}
{
	const content = await save("<script src=\"script.js\" charset=\"no-such-charset\" " + MARKER + "></script>", "", { body: SJIS_BYTES, contentType: "text/javascript" });
	check("an unknown charset attribute falls back to the document", scriptText(content), TEXT);
}
{
	const content = await save("<script src=\"script.js\" charset=\"shift_jis\"></script>", "", { body: UTF8_BYTES, contentType: "text/javascript; charset=utf-8" });
	check("the charset of the response wins over the attribute", scriptText(content), TEXT);
}
{
	const content = await save("<script type=\"module\" src=\"script.js\" " + MARKER + "></script>", "", { body: UTF8_BYTES, contentType: "text/javascript" });
	check("a module script is always UTF-8 and is not converted", scriptText(content), TEXT);
}
{
	const content = await save("<script src=\"script.js\" " + MARKER + "></script>", "", { body: new Uint8Array([...UTF8_MARK, ...UTF8_BYTES]), contentType: "text/javascript" });
	check("a byte order mark wins over the document", scriptBytes(content).join(), [...UTF8_MARK, ...UTF8_BYTES].join());
}
{
	const content = await save("<script src=\"script.js\"></script>", "", { body: UTF8_BYTES, contentType: "text/javascript" });
	check("control: a UTF-8 script is stored byte for byte", scriptBytes(content).join(), [...UTF8_BYTES].join());
}
{
	const content = await save("<script src=\"script.js\" " + MARKER + "></script>", "", { body: SJIS_BYTES, contentType: "text/javascript" }, { blockScripts: true });
	check("a blocked script leaves no marker", content.includes("script-charset"), false);
}
{
	const page = html("<script src=\"script.js\" " + MARKER + "></script>");
	const pageData = await captureArchive({ [PAGE_URL]: { body: page }, [SCRIPT_URL]: { body: SJIS_BYTES, contentType: "text/javascript" } }, { url: PAGE_URL, content: page, blockScripts: false });
	check("the file of an archive is converted as well", new TextDecoder().decode(pageData.resources.scripts[0].content), TEXT);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function save(body, head, script, options = {}) {
	const page = html(body, head);
	return capture({ [PAGE_URL]: { body: page }, [SCRIPT_URL]: script }, Object.assign({ url: PAGE_URL, content: page, blockScripts: false }, options));
}

function scriptBytes(content) {
	const match = content.match(/<script[^>]*src="?data:text\/javascript;base64,([^" >]*)/);
	return match ? Array.from(atob(match[1]), character => character.charCodeAt(0)) : [];
}

function scriptText(content) {
	return new TextDecoder().decode(new Uint8Array(scriptBytes(content)));
}

function ascii(text) {
	return Array.from(text, character => character.charCodeAt(0));
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${JSON.stringify(actual)}${ok ? "" : " (expected " + JSON.stringify(expected) + ")"}`);
	failed ||= !ok;
}
