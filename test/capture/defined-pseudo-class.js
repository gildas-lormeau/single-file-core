import "./dom.js";

// no custom element is defined in a saved page, since its scripts are gone, so :defined is rewritten
// to keep the rules that relied on it. It used to be removed, or replaced by * when it stood alone.
// :defined weighs as much as a class, so the rewritten rule lost that weight: x-el:defined followed by
// a plain x-el rule was applied on the live page and overridden in the saved one, and the pass
// removing unused styles then dropped it as overridden. The replacement is a selector that matches
// every element and has the weight of a class, :not() of an attribute no element carries.
// :not(:defined) still matches nothing, on purpose: it usually hides the elements whose script has
// not run yet, and a saved page that kept it would hide them for good.
import { capture, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const REPLACEMENT = ":not([data-single-file-undefined])";
const STYLES =
	"x-first:defined { color: red; } x-first { color: blue; }" +
	":is(x-second:defined) { color: red; } x-second { color: blue; }" +
	".parent { x-third:defined { color: red; } x-third { color: blue; } }" +
	":defined > .child { color: red; }" +
	"x-fourth:DEFINED { color: red; }" +
	"x-fifth:not(:defined) { color: red; }" +
	"x-sixth { color: red; } x-sixth { color: blue; }" +
	"x-seventh::part(a):defined { color: red; }" +
	"x-eighth:defined::part(a) { color: red; }";
const PAGE = html(
	"<style>" + STYLES + "</style>" +
	"<x-first>1</x-first><x-second>2</x-second><div class=\"parent\"><x-third>3</x-third></div>" +
	"<div><span class=\"child\">4</span></div><x-fourth>4</x-fourth><x-fifth>5</x-fifth><x-sixth>6</x-sixth>");
const RESOURCES = { [PAGE_URL]: { body: PAGE } };

let failed = false;

for (const removeUnusedStyles of [true, false]) {
	const label = removeUnusedStyles ? "" : " (unused styles kept)";
	const content = compact(await capture(RESOURCES, { url: PAGE_URL, content: PAGE, removeUnusedStyles, compressCSS: true }));
	check("the rule keeps the weight of :defined after a type" + label, content.includes("x-first" + REPLACEMENT + "{color:red}"), true);
	check("inside :is()" + label, content.includes(":is(x-second" + REPLACEMENT + "){color:red}"), true);
	check("in a nested rule" + label, content.includes("x-third" + REPLACEMENT + "{color:red}"), true);
	check("when it stands alone" + label, content.includes(REPLACEMENT + ">.child{color:red}"), true);
	check("whatever its case" + label, content.includes("x-fourth" + REPLACEMENT + "{color:red}"), true);
	check("no :defined is left" + label, /:defined/i.test(content), false);
}
{
	const content = compact(await capture(RESOURCES, { url: PAGE_URL, content: PAGE, removeUnusedStyles: true, compressCSS: true }));
	check(":not(:defined) still matches nothing and is removed", content.includes("x-fifth:not"), false);
	check("control: an overridden rule of the same weight is removed", content.includes("x-sixth{color:red}"), false);
	check("control: the rule overriding it is kept", content.includes("x-sixth{color:blue}"), true);
}

{
	// Only a few pseudo-classes may follow a pseudo-element: Chrome 158 answers true to
	// CSS.supports("selector(x-el::part(a):defined)") and false with :not([attribute]) in its place,
	// so the replacement would make the saved page drop the whole rule. There :defined is removed.
	const content = compact(await capture(RESOURCES, { url: PAGE_URL, content: PAGE, removeUnusedStyles: false, compressCSS: true }));
	check("after a pseudo-element, :defined is removed", content.includes("x-seventh::part(a){color:red}"), true);
	check("before a pseudo-element, it is replaced", content.includes("x-eighth" + REPLACEMENT + "::part(a){color:red}"), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function compact(content) {
	return content.replace(/\s*([{}>;:,])\s*/g, "$1").replace(/;}/g, "}");
}

function check(label, actual, expected) {
	const ok = actual === expected;
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${actual}${ok ? "" : " (expected " + expected + ")"}`);
	failed ||= !ok;
}
