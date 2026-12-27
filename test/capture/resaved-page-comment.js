import { capture, html } from "./common.js";
import { extractInfobarData } from "../../core/infobar.js";

// a page saved before is opened from the disk
const PAGE_URL = "file:///home/user/page.html";
const PAGE = html("<h1>page</h1>");

let failed = false;

// A page saved by SingleFile starts with a comment holding its URL and the date it was saved. When
// such a page is saved again, the URL and the date are read from that comment and written into the
// new one, so the copy still says where and when the page was first saved. A page saved with
// removeSavedDate has no date line in its comment: saving it again with the date wrote
// "saved date: undefined", and the infobar showed "undefined" as its message. When the comment had
// a message holding "saved date: ", the end of the message was written as the date. The date of the
// second save is not the capture date of the content, so such a page is saved again without a date.

// a page saved without its date and saved again with it
{
	const doc = await resave({ removeSavedDate: true }, {});
	check("the URL is kept", extractInfobarData(doc).saveUrl, PAGE_URL);
	check("no date is written", readDateLine(doc), undefined);
}

// the same with a message, which comes where the date line would be in the comment
{
	const doc = await resave({ removeSavedDate: true, infobarTemplate: "message" }, { infobarTemplate: "message" });
	check("no date is written before a message", readDateLine(doc), undefined);
	check("the message is written", extractInfobarData(doc).infobarContent, "message");
}

// the same with a message that holds "saved date: ", which is not the date
{
	const doc = await resave({ removeSavedDate: true, infobarTemplate: "last saved date: unknown" }, {});
	check("no date is written when the message names one", readDateLine(doc), undefined);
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

// the line of the date ends with a space when a message follows it, and the space was read as
// part of the date: every new save added one to the line
{
	const options = { infobarTemplate: "message" };
	const firstContent = await save(PAGE, options);
	const thirdContent = await save(await save(firstContent, options), options);
	check("the line of the date is the same after three saves", readDateLine(parse(thirdContent)), readDateLine(parse(firstContent)));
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

function readDateLine(doc) {
	return doc.documentElement.firstChild.textContent.split("\n").find(line => line.trimStart().startsWith("saved date: "));
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
