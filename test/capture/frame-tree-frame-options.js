// What the top window decides for the frames of a page before it asks them
// (processors/frame-tree/content/content-frame-tree.js), read in the code, not seen on a page:
// - a frame with no box is left out as hidden, but the content of a closed <details> and of a
//   popover or dialog a button invokes is kept by the removal of hidden elements, and a frame in it
//   was saved empty. Such a frame is asked like the others;
// - with applyPrintStylesheets the capture keeps the hidden elements, since what is hidden on screen
//   may be printed, but the frames were still walked with removeHiddenElements: a frame hidden on
//   screen was left out and the frames dropped their own hidden content. They are now asked
//   without it;
// - removeUnusedGlyphs was not among the options sent to the frames, so a frame of another origin
//   never recorded the characters it draws.
//
// The suite does not use dom.js: the module is given a document of plain objects, as
// frame-tree-deadline.js does.

const INIT_REQUEST = "singlefile.frameTree.initRequest";
const FRAME_SELECTOR_TEST = /iframe/;

const postedMessages = [];
let frameElements, invokers = [];

globalThis.setTimeout = () => 1;
globalThis.clearTimeout = () => { };
globalThis.addEventListener = () => { };
globalThis.window = globalThis;
globalThis.top = globalThis;
globalThis.document = {
	documentElement: { dataset: {} },
	addEventListener() { },
	removeEventListener() { },
	dispatchEvent() { },
	querySelectorAll(selector) {
		if (FRAME_SELECTOR_TEST.test(selector)) {
			return frameElements;
		}
		return selector.includes("popovertarget") ? invokers : [];
	}
};
globalThis.Document = class { };
globalThis.MutationObserver = class {
	observe() { }
	disconnect() { }
};

const frameTree = await import("./../../processors/frame-tree/content/content-frame-tree.js");
globalThis.singlefile = { processors: { frameTree } };

let failed = false;

check("control: a frame with a box is asked", await getRequests([createFrameElement("shown", { width: 300, height: 150 })], { removeHiddenElements: true }), ["shown"]);
check("control: a frame with no box is left out", await getRequests([createFrameElement("hidden")], { removeHiddenElements: true }), []);
check("a frame with no box inside a <details> is asked", await getRequests([createFrameElement("details", { ancestors: ["details"] })], { removeHiddenElements: true }), ["details"]);
invokers = [{ hasAttribute: name => name == "popovertarget", getAttribute: () => "menu" }];
check("a frame with no box inside an invoked popover is asked", await getRequests([createFrameElement("popover", { ancestors: ["[popover][id], dialog[id]"], ancestorId: "menu" })], { removeHiddenElements: true }), ["popover"]);
check("control: inside a popover nothing invokes it is left out", await getRequests([createFrameElement("other", { ancestors: ["[popover][id], dialog[id]"], ancestorId: "other" })], { removeHiddenElements: true }), []);
invokers = [];
check("with the print stylesheets applied a frame with no box is asked", await getRequests([createFrameElement("printed")], { removeHiddenElements: true, applyPrintStylesheets: true }), ["printed"]);
{
	await getRequests([createFrameElement("options", { width: 300, height: 150 })], { removeHiddenElements: true, applyPrintStylesheets: true, removeUnusedGlyphs: true, unknownOption: true });
	const { options } = parseMessage(postedMessages[0].message);
	check("and the frames are asked to keep their hidden elements", options.removeHiddenElements, false);
	check("removeUnusedGlyphs is sent to the frames", options.removeUnusedGlyphs, true);
	check("control: an option the frames do not read is not sent", "unknownOption" in options || "applyPrintStylesheets" in options, false);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

async function getRequests(elements, options) {
	postedMessages.length = 0;
	frameElements = elements;
	frameTree.getAsync(options);
	for (let indexTurn = 0; indexTurn < 30; indexTurn++) {
		await Promise.resolve();
	}
	return postedMessages.filter(({ message }) => parseMessage(message).method == INIT_REQUEST).map(({ name }) => name);
}

function createFrameElement(name, { width = 0, height = 0, ancestors = [], ancestorId } = {}) {
	const attributes = new Map();
	const element = {
		contentWindow: {
			postMessage(message) {
				postedMessages.push({ name, message });
			}
		},
		getBoundingClientRect: () => ({ width, height }),
		closest: selector => ancestors.includes(selector) ? { id: ancestorId } : null,
		getAttribute: attributeName => attributes.has(attributeName) ? attributes.get(attributeName) : null,
		setAttribute: (attributeName, value) => attributes.set(attributeName, String(value)),
		removeAttribute: attributeName => attributes.delete(attributeName)
	};
	element.ownerDocument = { defaultView: { getComputedStyle: () => ({ getPropertyValue: () => "" }) }, querySelectorAll: selector => globalThis.document.querySelectorAll(selector) };
	return element;
}

function parseMessage(message) {
	return JSON.parse(message.substring(message.indexOf("{")));
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
