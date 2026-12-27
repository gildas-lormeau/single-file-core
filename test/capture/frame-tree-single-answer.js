import { Window } from "npm:happy-dom@21.0.4";

// A frame is asked for its content with a message (processors/frame-tree/content/content-frame-tree.js).
// A frame inside a frame of the same origin as the top window was asked twice: once by the top
// window, which walks the document of such a frame itself, and once by that frame, which gets a
// request of its own and asks the frames it holds. Each request made the frame serialize itself and,
// with loadDeferredContent, start its deferred loading again. A frame now answers a capture once and
// acknowledges every request, so that whoever asked stops waiting. Found by reading the code.
//
// With loadDeferredContentKeepZoomLevel or loadDeferredContentKeepEmulatedScreenSize, the deferred
// pass leaves the page zoomed out or at its emulated size until it is told to reset, which only the
// top document was: a scrollable frame stayed as the pass left it after the capture. A frame now
// resets itself when the capture is cleaned up, if the pass ran in it.
//
// The module is loaded as a frame: `top` is another object than the window.

const INIT_REQUEST = "singlefile.frameTree.initRequest";
const ACK_INIT_REQUEST = "singlefile.frameTree.ackInitRequest";
const CLEANUP_REQUEST = "singlefile.frameTree.cleanupRequest";
const RESET_ZOOM_EVENT = "single-file-load-deferred-content-keep-zoom-level-reset";
const KEEP_ZOOM_OPTIONS = { loadDeferredContent: true, loadDeferredContentMaxIdleTime: 1500, loadDeferredContentKeepZoomLevel: true };

const window = new Window();
const responses = [];
const acknowledgements = [];
const events = [];
let messageListener;

window.document.body.innerHTML = "<p>frame text</p>";
globalThis.window = globalThis;
globalThis.document = window.document;
globalThis.Document = window.Document;
globalThis.DOMParser = window.DOMParser;
globalThis.HTMLElement = window.HTMLElement;
globalThis.SVGElement = window.SVGElement;
globalThis.MutationObserver = window.MutationObserver;
globalThis.getComputedStyle = element => window.getComputedStyle(element);
globalThis.stop = () => { };
globalThis.setTimeout = () => 1;
globalThis.clearTimeout = () => { };
globalThis.innerWidth = 1280;
globalThis.innerHeight = 720;
globalThis.scrollX = 0;
globalThis.scrollY = 0;
// the events of the deferred pass are meant for the page world, which is not loaded here: they are only recorded
window.document.dispatchEvent = event => {
	events.push(event.type);
	return true;
};
globalThis.addEventListener = (type, listener) => {
	if (type == "message") {
		messageListener = listener;
	}
};
globalThis.top = { singlefile: { processors: { frameTree: { initResponse: message => responses.push(message) } } } };
const parentWindow = {
	postMessage(message) {
		acknowledgements.push(JSON.parse(message.substring(message.indexOf("{"))));
	}
};

globalThis.parent = parentWindow;
await import("./../../processors/frame-tree/content/content-frame-tree.js");
const { MESSAGE_PREFIX } = await import("./../../core/helper.js");

let failed = false;

await ask("session-1");
check("the frame acknowledges the request", acknowledgements.map(message => message.method), [ACK_INIT_REQUEST]);
check("and answers with its content", contents().length == 1 && contents()[0].includes("frame text"), true);
await ask("session-1");
check("asked again by the same capture, it acknowledges", acknowledgements.length, 2);
check("and does not answer a second time", contents().length, 1);
await ask("session-2");
check("another capture gets its answer", contents().length, 2);
messageListener(createEvent({ method: CLEANUP_REQUEST, windowId: "0.0.0", sessionId: "session-1" }));
await ask("session-1");
check("after its cleanup a capture is forgotten", contents().length, 3);

await ask("session-3", KEEP_ZOOM_OPTIONS);
cleanup("session-3");
check("a frame where the deferred pass did not run is not reset", events.includes(RESET_ZOOM_EVENT), false);
// the document of the frame is now taller than its window, so the pass runs in it
Object.defineProperty(window.document.documentElement, "scrollHeight", { value: 5000 });
await ask("session-4", { loadDeferredContent: true, loadDeferredContentMaxIdleTime: 1500 });
cleanup("session-4");
check("without the options that keep its state, the pass has reset the frame itself", events.includes(RESET_ZOOM_EVENT), false);
await ask("session-5", KEEP_ZOOM_OPTIONS);
check("a frame kept zoomed out is not reset during the capture", events.includes(RESET_ZOOM_EVENT), false);
cleanup("session-5");
check("it is reset when the capture is cleaned up", events.filter(type => type == RESET_ZOOM_EVENT).length, 1);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function cleanup(sessionId) {
	delete globalThis._singleFile_cleaningUp;
	messageListener(createEvent({ method: CLEANUP_REQUEST, windowId: "0.0.0", sessionId }));
}

async function ask(sessionId, options = {}) {
	messageListener(createEvent({ method: INIT_REQUEST, windowId: "0.0.0", sessionId, options }));
	for (let indexTurn = 0; indexTurn < 30; indexTurn++) {
		await Promise.resolve();
	}
}

function createEvent(message) {
	return { data: MESSAGE_PREFIX + JSON.stringify(message), source: parentWindow, preventDefault() { }, stopPropagation() { } };
}

function contents() {
	return responses.flatMap(message => message.frames).filter(frame => frame.content !== undefined).map(frame => frame.content);
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
