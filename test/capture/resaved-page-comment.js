import { capture, html } from "./common.js";
import { extractInfobarData } from "../../core/infobar.js";

const PAGE_URL = "https://example.com/page.html";
const PAGE = html("<h1>page</h1>");

let failed = false;

// A page saved by SingleFile starts with a comment holding its URL and the date it was saved. When
// such a page is saved again, the URL and the date are read from that comment and written into the
// new one, so the copy still says where and when the page was first saved. A page saved with
// removeSavedDate has no date line in its comment: saving it again with the date wrote
// "saved date: undefined", and the infobar showed "undefined" as its message. When the comment had
// a message holding "saved date: ", the end of the message was written as the date.

// a page saved without its date and saved again with it
{
	const data = extractInfobarData(await resave({ removeSavedDate: true }, {}));
	check("the URL is kept", data.saveUrl, PAGE_URL);
	check("the date is a date", readDate(data.saveDate), "a date");
}

// the same with a message, which comes after the date in the comment
{
	const data = extractInfobarData(await resave({ removeSavedDate: true, infobarTemplate: "message" }, { infobarTemplate: "message" }));
	check("the date is a date before a message", readDate(data.saveDate), "a date");
	check("the message is written", data.infobarContent, "message");
}

// the same with a message that holds "saved date: ", which is not the date
{
	const data = extractInfobarData(await resave({ removeSavedDate: true, infobarTemplate: "last saved date: unknown" }, {}));
	check("the date is a date when the message names one", readDate(data.saveDate), "a date");
}

// control: a page saved with its date keeps that date when saved again
{
	const FIRST_DATE = "Thu Mar 04 2021 05:06:08 GMT+0000 (Coordinated Universal Time)";
	const savedPage = "<!DOCTYPE html><html><!--\n Page saved with SingleFile \n url: " + PAGE_URL + " \n saved date: " + FIRST_DATE + "\n--><head></head><body><h1>page</h1></body></html>";
	const data = extractInfobarData(parse(await save(savedPage, {})));
	check("the first date is kept", data.saveDate.trim(), FIRST_DATE);
}

// control: a page saved again without its date still has none
{
	const data = extractInfobarData(await resave({ removeSavedDate: true }, { removeSavedDate: true }));
	check("no date appears", data.saveDate, undefined);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function resave(firstOptions, secondOptions) {
	const firstContent = await save(PAGE, firstOptions);
	return parse(await save(firstContent, secondOptions));
}

function save(content, options) {
	return capture({ [PAGE_URL]: { body: content } }, { url: PAGE_URL, content, insertSingleFileComment: true, saveUrl: PAGE_URL, ...options });
}

function parse(content) {
	return new globalThis.DOMParser().parseFromString(content, "text/html");
}

function readDate(value) {
	return value && !isNaN(Date.parse(value)) ? "a date" : value;
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
