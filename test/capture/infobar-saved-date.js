import { capture, html } from "./common.js";
import { extractInfobarData, refreshInfobarInfo } from "../../core/infobar.js";

// a page saved before is opened from the disk
const PAGE_URL = "file:///home/user/page.html";
const PAGE = html("<h1>page</h1>");
const FIRST_DATE = "Thu Mar 04 2021 05:06:08 GMT+0000 (Coordinated Universal Time)";
const NO_INFO = "No info";

let failed = false;

// With includeInfobar, the infobar is written into the saved page with its text: the message, or
// the date when there is no message. The script of the infobar writes the text again from the
// comment at the top of the page when the page is opened, but the first text stays in the file, and
// it is what a reader without scripts sees. It was always the date of the save: removeSavedDate
// removed the date from the comment and left it in the infobar, and a page saved again showed the
// date of the second save there while its comment kept the first one.

// control: the infobar of a page saved with its date holds that date
{
	const content = await save(PAGE, { includeInfobar: true });
	const date = readCommentDate(content);
	check("the comment holds a date", Boolean(date), true);
	check("the infobar holds the date of the comment", readInfobarText(content), date);
}

// a page saved without its date has no date in its infobar
{
	const content = await save(PAGE, { includeInfobar: true, removeSavedDate: true });
	check("the comment holds no date", readCommentDate(content), undefined);
	check("the infobar holds no date", readInfobarText(content), NO_INFO);
	check("no date is left in the markup of the infobar", readInfobar(content).includes("GMT"), false);
}

// the same without the comment, which is not what removes the date
{
	const content = await save(PAGE, { includeInfobar: true, removeSavedDate: true, insertSingleFileComment: false });
	check("the infobar holds no date without the comment", readInfobarText(content), NO_INFO);
}

// control: without the comment, the infobar still holds the date
{
	const content = await save(PAGE, { includeInfobar: true, insertSingleFileComment: false });
	check("the infobar holds a date without the comment", readInfobarText(content).includes("GMT"), true);
}

// a message is written whatever the date
{
	const content = await save(PAGE, { includeInfobar: true, removeSavedDate: true, infobarTemplate: "message" });
	check("the infobar holds the message", readInfobarText(content), "message");
}

// a page saved again keeps the date of the first save in its comment: the infobar holds the same
{
	const savedPage = "<!DOCTYPE html><html><!--\n Page saved with SingleFile \n url: " + PAGE_URL + " \n saved date: " + FIRST_DATE + "\n--><head></head><body><h1>page</h1></body></html>";
	const content = await save(savedPage, { includeInfobar: true });
	check("the comment keeps the first date", readCommentDate(content), FIRST_DATE);
	check("the infobar holds the first date", readInfobarText(content), FIRST_DATE);
}

// a page saved without its date and saved again has no date in its comment, nor in its infobar
{
	const content = await save(await save(PAGE, { includeInfobar: true, removeSavedDate: true }), { includeInfobar: true });
	check("the comment of the page saved again holds no date", readCommentDate(content), undefined);
	check("the infobar of the page saved again holds no date", readInfobarText(content), NO_INFO);
}

// When the page is opened, the script of the infobar writes its text again from the comment. With
// neither a message nor a date it wrote nothing, and the infobar showed its link to the saved URL
// next to an empty text, while the file said "No info". The function is written into the saved page
// as text, so it is run here from its text, where it cannot use anything from its module.
{
	const refresh = new Function("return " + refreshInfobarInfo.toString())();
	check("the displayed text without a date", await display(refresh, { includeInfobar: true, removeSavedDate: true }), NO_INFO);
	check("the displayed text with a message", await display(refresh, { includeInfobar: true, removeSavedDate: true, infobarTemplate: "message" }), "message");
	const content = await save(PAGE, { includeInfobar: true });
	check("the displayed text with a date", await display(refresh, { includeInfobar: true }, content), readCommentDate(content));
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function save(content, options) {
	return capture({ [PAGE_URL]: { body: content } }, { url: PAGE_URL, content, insertSingleFileComment: true, saveUrl: PAGE_URL, ...options });
}

// builds the infobar the way a browser does from the saved page, with a shadow root holding the two
// elements the script writes into, then runs the script on it with the data read from the comment
async function display(refresh, options, savedContent) {
	const content = savedContent || await save(PAGE, options);
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	const shadowRoot = doc.querySelector("single-file-infobar").attachShadow({ mode: "open" });
	shadowRoot.innerHTML = "<div class=infobar-content><span>text of the file</span><a class=infobar-link-icon></a></div>";
	refresh(doc, extractInfobarData(doc));
	return shadowRoot.querySelector(".infobar-content span").textContent.trim();
}

function readCommentDate(content) {
	const doc = new globalThis.DOMParser().parseFromString(content, "text/html");
	const line = doc.documentElement.firstChild.textContent.split("\n").find(line => line.trimStart().startsWith("saved date: "));
	return line && line.split("saved date: ")[1].trim();
}

function readInfobar(content) {
	return content.substring(content.indexOf("<single-file-infobar"));
}

// the text is the content of the span that comes before the link to the saved URL
function readInfobarText(content) {
	const match = readInfobar(content).match(/<span>([^<]*)<\/span>\s*<a[^>]*infobar-link-icon/);
	return match ? match[1] : undefined;
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
