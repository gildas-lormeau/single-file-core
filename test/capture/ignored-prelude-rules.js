import "./dom.js";

// A browser ignores an @import that is not at the start of its stylesheet: inside a block
// (`@media`, `@layer`, a style rule), after a style rule or another at-rule, or after a `@layer`
// statement that itself follows an @import (css-cascade-5, "@import rules must precede all other
// valid at-rules and style rules [...] ignoring @charset and @layer statement rules"). Every
// @import was inlined, so a stylesheet the page never applied was applied in the saved page
// (measured in Chrome 158 with default options, 2026-12-09). An ignored @import is now removed
// before anything is fetched. A rule the browser drops (an unknown at-rule, a style rule whose
// selector it rejects) ends nothing, so an @import after it is still inlined.
//
// A `@namespace` rule follows the same kind of rule: it is ignored after a style rule or another
// at-rule, and without a string or a url() it declares nothing. Left in the sheet, an ignored
// `@namespace` became valid when the removal of unused styles removed the rule before it, and the
// selectors using its prefix started to match (measured in Chrome 158 with default options,
// 2026-12-09). It is removed with the ignored imports. A rule using a prefix its sheet does not
// declare is dropped whole by the browser: it is saved as written, where it lost its unmatched
// selectors and the selector that was left applied.
import { capture, captureArchive, html } from "./common.js";

const PAGE_URL = "https://example.com/page.html";
const BASE_URL = "https://example.com/";
const NAMES = ["first", "in-media", "in-layer", "in-rule", "after-rule", "after-layer", "after-statement", "after-media", "after-unknown", "nested", "nested-late", "wrapped", "wrapped-inner"];
const STYLES = {
	valid: "@charset \"utf-8\"; @layer base; @import url(first.css); @import url(nested.css) screen;",
	inMedia: "@media screen { @import url(in-media.css); .x { margin: 0; } }",
	inLayer: "@layer block { @import url(in-layer.css); }",
	inRule: "p { @import url(in-rule.css); margin: 0; }",
	afterRule: "p { margin: 0; } @import url(after-rule.css);",
	afterLayer: "@layer block { p { margin: 0; } } @import url(after-layer.css);",
	afterStatement: "@import url(first.css); @layer late; @import url(after-statement.css);",
	afterMedia: "@media print { p { margin: 0; } } @import url(after-media.css);",
	afterUnknown: "@unknown-rule x; @import url(after-unknown.css);",
	wrapped: "@import url(wrapped.css) layer(theme) screen;"
};
const RESOURCES = { [PAGE_URL]: { body: "" } };
NAMES.forEach(name => RESOURCES[BASE_URL + name + ".css"] = { body: "." + name + " { color: red; }", contentType: "text/css" });
RESOURCES[BASE_URL + "nested.css"].body = "@import url(first.css); .nested { color: red; } @import url(nested-late.css);";
RESOURCES[BASE_URL + "wrapped.css"].body = "@import url(wrapped-inner.css); .wrapped { color: red; } @import url(nested-late.css);";

let failed = false;

for (const [label, save] of [["", saveInline], [" (archive)", saveArchive]]) {
	check("an @import at the start of the sheet is inlined" + label, await save(STYLES.valid), ["first", "nested"]);
	check("inside @media it is ignored" + label, await save(STYLES.inMedia), []);
	check("inside a @layer block" + label, await save(STYLES.inLayer), []);
	check("inside a style rule" + label, await save(STYLES.inRule), []);
	check("after a style rule" + label, await save(STYLES.afterRule), []);
	check("after a @layer block" + label, await save(STYLES.afterLayer), []);
	check("after a @layer statement that follows an @import" + label, await save(STYLES.afterStatement), ["first"]);
	check("after another at-rule" + label, await save(STYLES.afterMedia), []);
	check("an unknown at-rule ends nothing" + label, await save(STYLES.afterUnknown), ["after-unknown"]);
	check("the imports of an imported sheet follow the same rule, under its layer and media" + label, await save(STYLES.wrapped), ["wrapped", "wrapped-inner"]);
}
{
	const content = await capture(RESOURCES, { url: PAGE_URL, content: html("<style>" + STYLES.inMedia + STYLES.afterRule + "</style>"), removeUnusedStyles: false, compressCSS: true });
	check("no ignored @import is left in the saved sheet", content.includes("@import"), false);
	check("control: the rules around it are kept", content.includes("@media screen{.x{margin:0}}") && content.includes("p{margin:0}"), true);
}
{
	const SVG = "http://www.w3.org/2000/svg";
	const body = "<svg><rect/></svg><p id=\"text\">text</p>";
	check("a @namespace after a style rule is removed, with the rule before it or without", await saveStyles(".absent{margin:0}@namespace svg url(" + SVG + ");svg|rect{fill:red}", body), "svg|rect{fill:red}");
	check("a @namespace after another at-rule is removed", await saveStyles("@media screen{p{margin:0}}@namespace svg url(" + SVG + ");", body), "@media screen{p{margin:0}}");
	check("a @namespace inside a block is removed", await saveStyles("@media screen{@namespace svg url(" + SVG + ");p{margin:0}}", body), "@media screen{p{margin:0}}");
	check("a @namespace without a string or a url() is removed", await saveStyles("@namespace svg;p{margin:0}", body), "p{margin:0}");
	check("control: a @namespace at the start of the sheet is kept", (await saveStyles("@charset \"utf-8\";@namespace svg url(" + SVG + ");svg|rect{fill:red}", body)).includes("@namespace svg url(" + SVG + ");svg|rect{fill:red}"), true);
	check("control: after an @import and a layer statement too", (await saveStyles("@layer base;@import url(first.css);@namespace svg url(" + SVG + ");svg|rect{fill:red}", body)).includes("@namespace svg url(" + SVG + ");svg|rect{fill:red}"), true);
	check("a rule using an undeclared prefix is saved as written", await saveStyles("#text,nope|zzz{color:red}", body), "#text,nope|zzz{color:red}");
	check("control: with a declared prefix its unmatched selectors are removed", (await saveStyles("@namespace svg url(" + SVG + ");#text,svg|zzz{color:red}", body)).endsWith("#text{color:red}"), true);
	check("control: the universal and the empty prefix need no declaration", await saveStyles("#text,*|zzz,|zzz{color:red}", body), "#text{color:red}");
}

async function saveStyles(styles, body) {
	const page = html(body, "<style>" + styles + "</style>");
	const content = await capture(RESOURCES, { url: PAGE_URL, content: page, removeUnusedStyles: true, compressCSS: true });
	return Array.from(content.matchAll(/<style>(.*?)<\/style>/gs)).map(match => match[1]).join("");
}

async function saveInline(styles) {
	const page = html("<style>" + styles + "</style>");
	return getNames(await capture(RESOURCES, { url: PAGE_URL, content: page, removeUnusedStyles: false }));
}

async function saveArchive(styles) {
	const page = html("<style>" + styles + "</style>");
	const { content, resources } = await captureArchive(RESOURCES, { url: PAGE_URL, content: page, removeUnusedStyles: false });
	return getNames(content + Array.from(resources.stylesheets.values()).map(resource => resource.content).join("\n"));
}

function getNames(content) {
	return NAMES.filter(name => content.includes("." + name + "{") || content.includes("." + name + " {"));
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
