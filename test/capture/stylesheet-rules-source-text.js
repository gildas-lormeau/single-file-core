// What the page script answers when the capture asks for the text of stylesheets
// (processors/hooks/content/content-hooks-frames-web.js). A rule is read through `cssText`, and a
// shorthand holding var() that a longhand partly overrides is serialized with empty longhands:
// `p{margin:var(--m);margin-left:5px}` gives `p { margin-top: ; margin-right: ; margin-bottom: ;
// margin-left: 5px; }` in Chrome 158 and Firefox 161, which reads back as `margin-left` alone. A
// rule inserted with insertRule, the usual way of CSS-in-JS libraries, lost its margins in the
// saved page. The text given to insertRule is now kept and written when the serialization has such
// a hole, as long as it still describes the rule. The text given to replaceSync, which was already
// written for the stylesheets adopted by a shadow root, goes through the same comparison: it was
// written even when a script had changed a rule since. The same request is answered for the
// stylesheets adopted by the document and for the sheet of a <style> element.
//
// The suite does not use dom.js: the test DOM does not serialize rules as browsers do. It hands the
// script a document of plain objects and a stylesheet class whose serialization is the table below,
// measured in the two browsers.

const REQUEST_EVENT = "single-file-request-get-adopted-stylesheets";
const RESPONSE_EVENT = "single-file-response-get-adopted-stylesheets";
const CLEAR_EVENT = "single-file-clear-adopted-stylesheets-cache";
const HOLED_RULE = "p{margin:var(--m);margin-left:5px}";
const HOLED_RULE_TEXT = "p { margin-top: ; margin-right: ; margin-bottom: ; margin-left: 5px; }";
const CHANGED_RULE_TEXT = "p { margin-top: ; margin-right: ; margin-bottom: ; margin-left: 9px; }";
const PLAIN_RULE = "a{color:red}";
const PLAIN_RULE_TEXT = "a { color: red; }";
const SERIALIZED_TEXTS = { [HOLED_RULE]: HOLED_RULE_TEXT, [PLAIN_RULE]: PLAIN_RULE_TEXT };

class Target {
	constructor(parent) {
		this.parent = parent;
		this.listeners = new Map();
	}
	addEventListener(type, listener) {
		this.listeners.set(type, listener);
	}
	removeEventListener(type) {
		this.listeners.delete(type);
	}
	dispatchEvent(event) {
		event.target = this;
		for (let target = this; target; target = event.bubbles ? target.parent : null) {
			const listener = target.listeners.get(event.type);
			if (listener) {
				event.currentTarget = target;
				listener(event);
			}
		}
	}
}

// one rule per line, serialized as the browsers do
class StyleSheet {
	constructor() {
		this.cssRules = [];
		this.disabled = false;
	}
	replaceSync(text) {
		this.cssRules = text.split("\n").filter(ruleText => ruleText && !ruleText.startsWith("@import")).map(ruleText => ({ cssText: SERIALIZED_TEXTS[ruleText] || ruleText }));
	}
	async replace(text) {
		this.replaceSync(text);
	}
	insertRule(text, index = 0) {
		this.cssRules.splice(index, 0, { cssText: SERIALIZED_TEXTS[text] || text });
		return index;
	}
	deleteRule(index) {
		this.cssRules.splice(index, 1);
	}
}

const document = new Target();
document.adoptedStyleSheets = [];
globalThis.document = document;
globalThis.CustomEvent = class {
	constructor(type, init = {}) {
		this.type = type;
		this.detail = init.detail;
		this.bubbles = Boolean(init.bubbles);
	}
	stopPropagation() { }
};
globalThis.MutationObserver = class {
	observe() { }
};
globalThis.Element = class {
	attachShadow() { }
};
globalThis.CSSStyleSheet = StyleSheet;
delete globalThis.FontFace;
delete globalThis.IntersectionObserver;

await import("../../processors/hooks/content/content-hooks-frames-web.js");

let failed = false;

{
	const stylesheet = new StyleSheet();
	stylesheet.insertRule(PLAIN_RULE);
	stylesheet.insertRule(HOLED_RULE, 1);
	check("an inserted rule serialized with a hole is answered as it was inserted", request(getHost([stylesheet])), [PLAIN_RULE_TEXT + "\n" + HOLED_RULE]);
}
{
	const stylesheet = new StyleSheet();
	stylesheet.insertRule(HOLED_RULE);
	stylesheet.cssRules[0].cssText = CHANGED_RULE_TEXT;
	check("an inserted rule a script changed since is answered as the browser serializes it", request(getHost([stylesheet])), [CHANGED_RULE_TEXT]);
}
{
	const stylesheet = new StyleSheet();
	stylesheet.replaceSync(HOLED_RULE);
	check("control: the text given to replaceSync is answered", request(getHost([stylesheet])), [HOLED_RULE]);
	const changedStylesheet = new StyleSheet();
	changedStylesheet.replaceSync(PLAIN_RULE);
	changedStylesheet.cssRules[0].cssText = "a { color: blue; }";
	check("the text given to replaceSync is not answered once a rule was changed", request(getHost([changedStylesheet])), ["a { color: blue; }"]);
	// A constructed stylesheet ignores @import (the fake above does the same), but the text given to
	// replaceSync holds it. Written into a <style> element of the saved page, the import was read
	// again: the imported sheet applied in the saved page and not in the live one (measured in
	// Chrome 158 and Firefox 161, 2026-12-10).
	const importStylesheet = new StyleSheet();
	importStylesheet.replaceSync("@import url(a.css);\n" + PLAIN_RULE);
	check("the text given to replaceSync is not answered when it holds an @import", request(getHost([importStylesheet])), [PLAIN_RULE_TEXT]);
}
{
	const replacedStylesheet = new StyleSheet();
	replacedStylesheet.replaceSync(HOLED_RULE);
	const insertedStylesheet = new StyleSheet();
	insertedStylesheet.insertRule(HOLED_RULE);
	const disabledStylesheet = new StyleSheet();
	disabledStylesheet.insertRule(PLAIN_RULE);
	disabledStylesheet.disabled = true;
	document.adoptedStyleSheets = [replacedStylesheet, insertedStylesheet, disabledStylesheet];
	check("the stylesheets adopted by the document are answered, without the disabled one", request(document), [HOLED_RULE, HOLED_RULE]);
	document.adoptedStyleSheets = [];
	check("control: a document without adopted stylesheets gets no answer", request(document), undefined);
}
{
	const styleElement = new Target(document);
	styleElement.localName = "style";
	styleElement.sheet = new StyleSheet();
	styleElement.sheet.replaceSync(HOLED_RULE);
	styleElement.sheet.insertRule(HOLED_RULE, 1);
	check("the sheet of a style element is answered, an inserted rule as it was inserted", request(styleElement), [HOLED_RULE_TEXT + "\n" + HOLED_RULE]);
	styleElement.sheet.cssRules[1].cssText = CHANGED_RULE_TEXT;
	check("an answer is kept until the capture clears it", request(styleElement), [HOLED_RULE_TEXT + "\n" + HOLED_RULE]);
	document.dispatchEvent(new globalThis.CustomEvent(CLEAR_EVENT));
	check("a new capture reads the rules again", request(styleElement), [HOLED_RULE_TEXT + "\n" + CHANGED_RULE_TEXT]);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function getHost(adoptedStyleSheets) {
	const host = new Target(document);
	host.shadowRoot = new Target();
	host.shadowRoot.adoptedStyleSheets = adoptedStyleSheets;
	return host;
}

function request(target) {
	let answer;
	const answerTarget = target.shadowRoot || target;
	answerTarget.addEventListener(RESPONSE_EVENT, event => answer = event.detail.adoptedStyleSheets);
	target.dispatchEvent(new globalThis.CustomEvent(REQUEST_EVENT, { bubbles: true }));
	answerTarget.removeEventListener(RESPONSE_EVENT);
	return answer;
}

function check(label, actual, expected) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${JSON.stringify(actual)}${ok ? "" : " (expected " + JSON.stringify(expected) + ")"}`);
	failed ||= !ok;
}
