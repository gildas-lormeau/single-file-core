// Without `browser.runtime` (the command line tool, or an extension whose background does not
// answer), the timers of the deferred-content pass in processors/lazy/content/content-lazy-loader.js
// are plain setTimeout calls. setRegularTimeout stored the callback where it meant to store the id
// setTimeout returns, so clearTimeout was given a function and cancelled nothing: a timer set again
// fired once per call, and the pass could end several times, possibly once the capture had started.
// In the extensions the background replaces a timer set again; the page side now does the same.
//
// The suite does not use dom.js: it hands the module a document of plain objects, as
// deferred-content-scrollable-element.js does, and replaces the timers by recorders.

const WINDOW_HEIGHT = 720;
const IMAGE_LOADED_EVENT = "single-file-image-loaded";
const OPTIONS = { loadDeferredContentMaxIdleTime: 1500 };

const timers = new Map();
const clearedValues = [];
const listeners = new Map();
let lastTimerId = 0;

globalThis.setTimeout = (callback, delay) => {
	lastTimerId++;
	timers.set(lastTimerId, { callback, delay });
	return lastTimerId;
};
globalThis.clearTimeout = value => {
	clearedValues.push(value);
	timers.delete(value);
};
const documentElement = { scrollHeight: 5000, scrollWidth: 1280, clientHeight: WINDOW_HEIGHT, clientWidth: 1280, children: [], style: {} };
globalThis.window = globalThis;
globalThis.document = {
	documentElement,
	body: documentElement,
	addEventListener(type, listener) {
		listeners.set(type, listener);
	},
	removeEventListener() { },
	dispatchEvent() { }
};
globalThis.Document = class { };
globalThis.MutationObserver = class {
	observe() { }
	disconnect() { }
};
globalThis.getComputedStyle = element => element.style;
globalThis.innerWidth = 1280;
globalThis.innerHeight = WINDOW_HEIGHT;
globalThis.scrollX = 0;
globalThis.scrollY = 0;

const { process } = await import("./../../processors/lazy/content/content-lazy-loader.js");

let failed = false;

process(OPTIONS);
await settle();
check("the pass listens to the images of the page", listeners.has(IMAGE_LOADED_EVENT), true);
check("it starts with an idle timer and a maximum timer", Array.from(timers.values()).map(timer => timer.delay), [3000, 15000]);
for (let indexEvent = 0; indexEvent < 3; indexEvent++) {
	listeners.get(IMAGE_LOADED_EVENT)({ detail: 1 });
	await settle();
}
check("a timer set again replaces the previous one", Array.from(timers.values()).map(timer => timer.delay).sort((a, b) => a - b), [1500, 3000, 15000]);
check("clearTimeout is given the ids setTimeout returned", clearedValues.length > 0 && clearedValues.every(value => typeof value == "number"), true);

async function settle() {
	for (let indexTurn = 0; indexTurn < 20; indexTurn++) {
		await Promise.resolve();
	}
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
