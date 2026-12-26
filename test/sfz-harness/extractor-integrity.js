// What the extractor does with an archive read from its raw bytes, where no recovery payload vouches
// for the content (§7.4). A damaged page is refused, where it used to be displayed with no sign of the
// damage. A damaged resource is kept and reported, because losing the whole page for one image would
// be worse. An archive whose appended data is longer than the 65535 bytes of a ZIP comment, which
// maxAppendedDataLength allows, used to be refused by its own extractor ("Ambiguous archive").

import "./dom-stub.js";
import { makePageData, makeOptions, runProcess } from "./common.js";
import * as zip from "../../vendor/zip/zip.js";
globalThis.zip = zip;
const { extract } = await import("../../processors/compression/compression-extract.js");

const PAGE = "<!DOCTYPE html><html><body><p>PAGE-CONTENT</p><img src=images/1.png></body></html>";
const FRAME = "<!DOCTYPE html><html><body>FRAME-CONTENT</body></html>";
const IMAGE = "IMAGE-CONTENT";

let failed = false;

const intact = await extractDamaged();
check("an intact archive is extracted", intact.result.origDocContent, PAGE);
check("an intact archive gives no warning", intact.warnings.length, 0);

const damagedPage = await extractDamaged("PAGE-CONTENT");
check("a damaged page is refused", damagedPage.error, "Invalid CRC32");

for (const [label, text, filename] of [["image", "IMAGE-CONTENT", "images/1.png"], ["frame", "FRAME-CONTENT", "frames/0/index.html"]]) {
	const damaged = await extractDamaged(text);
	check(`a damaged ${label} does not lose the page`, damaged.result?.origDocContent, PAGE);
	check(`a damaged ${label} is kept`, damaged.result?.resources.some(resource => resource.filename == filename), true);
	check(`a damaged ${label} is reported once`, damaged.warnings.join(), "SingleFile: damaged resource " + filename);
}

// data that cannot be decompressed, or whose authentication code is wrong, has no content to keep:
// the resource is empty. Both used to lose the page
for (const [label, password] of [["compressed", undefined], ["encrypted", "secret"]]) {
	for (const [target, filename] of [["stylesheet", "stylesheet_0.css"], ["image", "images/1.svg"], ["frame", "frames/0/index.html"]]) {
		const { result, error, warnings } = await extractUnreadable(filename, password);
		check(`an unreadable ${label} ${target} does not lose the page`, error || result.origDocContent, PAGE);
		const resource = result?.resources.find(resource => resource.filename == filename);
		check(`an unreadable ${label} ${target} is empty`, resource && (resource.filename.endsWith(".svg") ? resource.content : resource.textContent), filename.endsWith(".svg") ? "data:image/svg+xml," : "");
		check(`an unreadable ${label} ${target} is reported once`, warnings.join(), "SingleFile: damaged resource " + filename);
	}
	const { error } = await extractUnreadable("index.html", password);
	check(`an unreadable ${label} page is refused`, Boolean(error), true);
}

// some damage passes the first read as a wrong checksum and only fails the second one, which does not
// check it, on the size: every byte of the stylesheet is damaged in turn
{
	const intactBytes = await makeUnreadable();
	const zipReader = new zip.ZipReader(new zip.Uint8ArrayReader(intactBytes));
	const { offset, compressedSize } = (await zipReader.getEntries()).find(entry => entry.filename == "stylesheet_0.css");
	const view = new DataView(intactBytes.buffer, intactBytes.byteOffset);
	const dataOffset = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
	const errors = new Set();
	for (let index = 0; index < compressedSize; index += 7) {
		const bytes = intactBytes.slice();
		bytes[dataOffset + index] ^= 1 << (index % 8);
		errors.add((await extractBytes(bytes)).error);
	}
	check("no damage to a stylesheet loses the page", Array.from(errors).join(), "");
}

const wrongPassword = await extractBytes((await makeUnreadable(undefined, "secret")), "wrong");
check("a wrong password is still an error", wrongPassword.error, "Invalid password");

const encrypted = await extractDamaged(undefined, "secret");
check("an encrypted archive is extracted", encrypted.result?.origDocContent, PAGE);
check("an encrypted archive gives no warning", encrypted.warnings.length, 0);

{
	const newlines = new Uint8Array(400000);
	let state = 4321;
	for (let index = 0; index < newlines.length; index++) {
		state = state * 16807 % 2147483647;
		newlines[index] = state % 2 ? 10 : 13;
	}
	const pageData = makePageData(1, 1024);
	pageData.resources.images.push({ name: "images/0.png", extension: ".png", content: newlines });
	const { bytes } = await runProcess(pageData, makeOptions({ maxAppendedDataLength: 200000 }));
	const { result, error } = await extractBytes(bytes);
	check("the appended data is longer than a ZIP comment", bytes.length - findEndOfCentralDirectory(bytes) - 22 > 65535, true);
	check("an archive with long appended data is extracted", error || result.origDocContent == pageData.content, true);
}

// The longer search must cost nothing to the other archives: the end record of a self-extracting file
// is never at the very end, and searching for it without a limit read the whole file once more, which
// over HTTP doubled the download
{
	const pageData = makePageData(2, 1024);
	for (let index = 0; index < 30; index++) {
		pageData.resources.images.push({ name: `images/${index}.png`, extension: ".png", content: new Uint8Array(100000).fill(0x21) });
	}
	const { bytes } = await runProcess(pageData, makeOptions({ extractDataFromPage: false }));
	const { result, largestRead } = await extractCounting(bytes);
	check("an archive read by ranges is extracted", result?.origDocContent == pageData.content, true);
	check("its end record is found without reading the whole file", largestRead < 200000, true);
	const truncated = await extractCounting(bytes.subarray(0, bytes.length - 60));
	check("a truncated archive is refused", Boolean(truncated.error), true);
	check("a truncated archive is refused without reading the whole file", truncated.largestRead < 1500000, true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function extractDamaged(text, password) {
	const writer = new zip.ZipWriter(new zip.Uint8ArrayWriter(), { useWebWorkers: false, level: 0, password });
	await writer.add("index.html", new zip.TextReader(PAGE));
	await writer.add("images/1.png", new zip.TextReader(IMAGE));
	await writer.add("frames/0/index.html", new zip.TextReader(FRAME));
	const bytes = await writer.close();
	if (text) {
		bytes[new TextDecoder("windows-1252").decode(bytes).indexOf(text)] ^= 1;
	}
	return extractBytes(bytes, password);
}

async function extractCounting(bytes) {
	const reader = new zip.Uint8ArrayReader(bytes);
	const { readUint8Array } = reader;
	let largestRead = 0;
	reader.readUint8Array = function (offset, length) {
		largestRead = Math.max(largestRead, length);
		return readUint8Array.call(this, offset, length);
	};
	try {
		return { result: await extract(reader, { noBlobURL: true, zipOptions: { useWebWorkers: false } }), largestRead };
	} catch (error) {
		return { error: error.message, largestRead };
	}
}

async function extractUnreadable(filename, password) {
	return extractBytes(await makeUnreadable(filename, password), password);
}

async function makeUnreadable(filename, password) {
	const writer = new zip.ZipWriter(new zip.Uint8ArrayWriter(), { useWebWorkers: false, password });
	const text = Array.from({ length: 500 }, (_, index) => "." + (index * 7919 % 10007)).join(" ");
	await writer.add("index.html", new zip.TextReader(PAGE));
	for (const name of ["stylesheet_0.css", "images/1.svg", "frames/0/index.html"]) {
		await writer.add(name, new zip.TextReader(text));
	}
	const bytes = await writer.close();
	if (filename) {
		const zipReader = new zip.ZipReader(new zip.Uint8ArrayReader(bytes));
		const entry = (await zipReader.getEntries()).find(entry => entry.filename == filename);
		const view = new DataView(bytes.buffer, bytes.byteOffset);
		const dataOffset = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
		// 0xFF opens a deflate block of the reserved type; past the salt and the verifier when encrypted
		bytes[dataOffset + (password ? 18 : 0)] ^= 0xff;
		if (!password) {
			bytes[dataOffset] = 0xff;
		}
	}
	return bytes;
}

async function extractBytes(bytes, password) {
	const { warn } = console;
	const warnings = [];
	console.warn = (...values) => warnings.push(values.join(" "));
	try {
		return { warnings, result: await extract(new Blob([bytes]), { password, noBlobURL: true, zipOptions: { useWebWorkers: false } }) };
	} catch (error) {
		return { warnings, error: error.message };
	} finally {
		console.warn = warn;
	}
}

function findEndOfCentralDirectory(bytes) {
	return new TextDecoder("windows-1252").decode(bytes).lastIndexOf("PK\x05\x06");
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
