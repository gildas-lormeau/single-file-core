import "./dom.js";

// The HTML compression emptied the value of the attributes HTML calls boolean (hidden, disabled,
// checked, selected…), since the value changes nothing for the element. It does for a selector:
// [hidden="hidden"], [disabled="disabled"] or [checked="checked"], common in the stylesheets of
// pages written as XHTML, no longer matched in the saved page, and the rule was kept while its
// attribute value was gone (measured in Chrome 158 and Firefox 161, 2026-12-10: a block shown by
// [hidden="hidden"]{display:block} was hidden once saved). hidden="until-found" lost its meaning
// the same way before it was made an exception. The values are left as the page wrote them.
// The state of the form controls is written back as attributes: a box that is checked and an
// option that is selected keep the value the page wrote, and get the bare attribute otherwise.
import { capture, html, helper } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const PAGE = html(
	"<div id=\"until-found\" hidden=\"until-found\">found</div>" +
	"<div id=\"plain\" hidden=\"hidden\">hidden</div>" +
	"<input id=\"input\" disabled=\"disabled\">" +
	"<input id=\"box\" type=\"checkbox\" checked=\"checked\" " + helper.INPUT_CHECKED_ATTRIBUTE_NAME + "=\"true\">" +
	"<input id=\"ticked\" type=\"checkbox\" " + helper.INPUT_CHECKED_ATTRIBUTE_NAME + "=\"true\">" +
	"<input id=\"cleared\" type=\"checkbox\" checked=\"checked\" " + helper.INPUT_CHECKED_ATTRIBUTE_NAME + "=\"false\">" +
	"<select><option id=\"option\" selected=\"selected\" " + helper.INPUT_VALUE_ATTRIBUTE_NAME + "=\"\">a</option></select>" +
	"<input id=\"empty\" readonly=\"\">",
	"<style>[hidden=\"hidden\"]{display:block}input[disabled=\"disabled\"]{color:gray}</style>");
const RESOURCES = { [PAGE_URL]: { body: PAGE } };

let failed = false;

{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, compressHTML: true });
	check("hidden=hidden keeps its value", /\bhidden="?hidden\b/.test(tag(content, "plain")), true);
	check("disabled=disabled keeps its value", /\bdisabled="?disabled\b/.test(tag(content, "input")), true);
	check("checked=checked keeps its value on a checked box", /\bchecked="?checked\b/.test(tag(content, "box")), true);
	check("control: a box the user ticked gets the bare attribute", /\bchecked(?!=)/.test(tag(content, "ticked")), true);
	check("control: a box the user cleared loses the attribute", /\bchecked/.test(tag(content, "cleared")), false);
	check("selected=selected keeps its value on a selected option", /\bselected="?selected\b/.test(tag(content, "option")), true);
	check("hidden=until-found keeps its value", /\bhidden="?until-found\b/.test(tag(content, "until-found")), true);
	check("the rules reading the values are kept", content.includes("[hidden=\"hidden\"]") || content.includes("[hidden=hidden]"), true);
	check("control: an empty value is written as the bare attribute", /\breadonly(?!=)/.test(tag(content, "empty")), true);
}
{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: PAGE, compressHTML: false });
	check("control: the value is kept without the compression", /\bhidden="?hidden\b/.test(tag(content, "plain")), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function tag(content, id) {
	const match = content.match(new RegExp("<(?:div|input|option)\\b[^>]*\\bid=\"?" + id + "(?![\\w-])[^>]*>"));
	return match ? match[0] : "";
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
