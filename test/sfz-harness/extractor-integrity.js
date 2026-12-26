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
