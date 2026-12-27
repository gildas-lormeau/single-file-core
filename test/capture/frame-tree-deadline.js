// The top window collects the frames of a page in processors/frame-tree/content/content-frame-tree.js:
// every frame announces the frames it holds and then sends its own content, and the capture goes on
// when each announced frame has answered. The top window gives a frame it asked itself 2 s to
// acknowledge the request and 10 s to answer. A frame inside another frame is asked by its parent,
// whose session only watches for the acknowledgement: when such a frame acknowledged and its answer
// never came (its walk threw, its options never arrived, it went away), nothing ended the wait and
// the capture never finished. Found by reading the code; no page doing it was found.
// The top window now gives every announced frame a deadline, after which the frame is taken as empty.
//
// getAsync also had no way to fail: an error in the walk of the top document left its promise
// pending for ever. It now rejects with the error.
//
// The suite does not use dom.js: the module is given a document of plain objects, one frame whose
// document is out of reach, and recorded timers.

const INIT_REQUEST = "singlefile.frameTree.initRequest";
const ACK_INIT_REQUEST = "singlefile.frameTree.ackInitRequest";
const FRAME_SELECTOR_TEST = /iframe/;

const timers = new Map();
const postedMessages = [];
let lastTimerId = 0, messageListener, frameElements, failingDocument = false;

globalThis.setTimeout = (callback, delay) => {
	lastTimerId++;
	timers.set(lastTimerId, { callback, delay });
	return lastTimerId;
};
globalThis.clearTimeout = timerId => timers.delete(timerId);
globalThis.addEventListener = (type, listener) => {
	if (type == "message") {
		messageListener = listener;
	}
};
globalThis.window = globalThis;
globalThis.top = globalThis;
globalThis.document = {
	documentElement: { dataset: {} },
	addEventListener() { },
	removeEventListener() { },
	dispatchEvent() { },
	querySelectorAll(selector) {
		if (failingDocument) {
			throw new Error("the walk failed");
		}
		return FRAME_SELECTOR_TEST.test(selector) ? frameElements : [];
	}
};
globalThis.Document = class { };
globalThis.MutationObserver = class {
	observe() { }
	disconnect() { }
};

const frameTree = await import("./../../processors/frame-tree/content/content-frame-tree.js");
// the frames answer the top window through this path when they can reach it, as the top window does for itself
globalThis.singlefile = { processors: { frameTree } };

let failed = false;

{
	frameElements = [createFrameElement()];
	let frames;
	frameTree.getAsync({}).then(result => frames = result);
	await settle();
	const request = postedMessages.map(parseMessage).find(message => message.method == INIT_REQUEST);
	check("the frame of the page is asked", request && request.windowId, "0.0");
	const { sessionId, token } = request;
	const prefix = postedMessages[0].substring(0, postedMessages[0].indexOf("{"));
	// the frame acknowledges, announces a frame of its own, then answers
	messageListener({ data: prefix + JSON.stringify({ method: ACK_INIT_REQUEST, windowId: "0.0", sessionId, token }), source: frameElements[0].contentWindow, preventDefault() { }, stopPropagation() { } });
	frameTree.initResponse({ frames: [{ windowId: "0.0.0" }], sessionId, token });
	frameTree.initResponse({ frames: [{ windowId: "0.0", content: "frame content", processed: true }], sessionId, token });
	await settle();
	check("the capture waits for the frame inside the frame", frames, undefined);
	check("the timers of the frame that answered are cleared", pendingDelays(), [13000]);
	// the frame inside the frame acknowledged to its parent and never answers
	Array.from(timers.values()).forEach(timer => timer.callback());
	await settle();
	check("at its deadline the capture goes on", Boolean(frames), true);
	check("with the content of the frame that answered", frames && frames.find(frame => frame.windowId == "0.0").content, "frame content");
	check("and the silent frame taken as empty", frames && frames.find(frame => frame.windowId == "0.0.0"), { windowId: "0.0.0", processed: true });
}
{
	timers.clear();
	postedMessages.length = 0;
	frameElements = [createFrameElement()];
	frameTree.getAsync({});
	await settle();
	const { sessionId } = parseMessage(postedMessages[0]);
	check("a frame that has not answered has its timers running", pendingDelays(), [2000, 13000]);
	frameTree.cleanup(sessionId);
	check("the cleanup of the capture clears them", pendingDelays(), []);
}
{
	failingDocument = true;
	let error;
	await Promise.race([frameTree.getAsync({}).catch(walkError => error = walkError), settle()]);
	await settle();
	check("an error in the walk of the top document is given to the caller", error && error.message, "the walk failed");
	let cloneError;
	const cyclicOptions = { removeHiddenElements: true };
	cyclicOptions.loadDeferredContent = cyclicOptions;
	let promise;
	try {
		promise = frameTree.getAsync(cyclicOptions);
	} catch {
		// the call itself must not throw: its callers wait for the promise
	}
	if (promise) {
		await promise.catch(optionsError => cloneError = optionsError);
	}
	check("options that cannot be copied reject the promise instead of throwing", Boolean(cloneError), true);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function createFrameElement() {
	const attributes = new Map();
	return {
		contentWindow: {
			parent: globalThis,
			postMessage(message) {
				postedMessages.push(message);
			}
		},
		ownerDocument: { defaultView: { getComputedStyle: () => ({ getPropertyValue: () => "" }) } },
		getBoundingClientRect: () => ({ width: 300, height: 150 }),
		getAttribute: name => attributes.has(name) ? attributes.get(name) : null,
		setAttribute: (name, value) => attributes.set(name, String(value)),
		removeAttribute: name => attributes.delete(name)
	};
}

function parseMessage(message) {
	return JSON.parse(message.substring(message.indexOf("{")));
}

function pendingDelays() {
	return Array.from(timers.values()).map(timer => timer.delay).sort((a, b) => a - b);
}

async function settle() {
	for (let indexTurn = 0; indexTurn < 30; indexTurn++) {
		await Promise.resolve();
	}
}

function check(label, actual, expected) {
	const pass = JSON.stringify(actual) == JSON.stringify(expected);
	console.log((pass ? "PASS " : "FAIL ") + label + ": " + JSON.stringify(actual));
	if (!pass) {
		console.log("     expected: " + JSON.stringify(expected));
		failed = true;
	}
}
