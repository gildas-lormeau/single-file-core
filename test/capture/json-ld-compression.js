import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const numbers = `{
	"productID": 9007199254740993,
	"values": [1e400, -0, 1.234567890123456789]
}`;
const strings = String.raw`{ "name": "two  \"quoted  words\" ending in \\", "ok": true }`;
const malformed = "{ \"productID\": 90 071 }";
const surrogates = "{ \"name\": \"\uD800 \uDC00 😀\" }";
let failed = false;

for (const [label, source, expected] of [
	["JSON-LD numbers keep their precision", numbers, "{\"productID\":9007199254740993,\"values\":[1e400,-0,1.234567890123456789]}"],
	["whitespace inside strings is kept", strings, String.raw`{"name":"two  \"quoted  words\" ending in \\","ok":true}`],
	["lone surrogates survive UTF-8 encoding", surrogates, String.raw`{"name":"\ud800 \udc00 😀"}`],
	["malformed JSON-LD is left as written", malformed, malformed]
]) {
	const page = html("<script type=\"application/ld+json\">" + source + "</script>");
	const content = await capture({}, { url: PAGE_URL, content: page, blockScripts: true, compressHTML: true });
	const savedPage = new TextDecoder().decode(new globalThis.TextEncoder().encode(content));
	const doc = new globalThis.DOMParser().parseFromString(savedPage, "text/html");
	const actual = doc.querySelector("script[type='application/ld+json']")?.textContent;
	const ok = actual === expected;
	console.log((ok ? "PASS " : "FAIL ") + label + ": " + actual);
	failed ||= !ok;
}

if (failed) {
	Deno.exit(1);
}
