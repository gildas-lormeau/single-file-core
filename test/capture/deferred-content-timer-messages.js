// In the extensions the timers of the deferred-content pass run in the background: the page side
// (processors/lazy/content/content-lazy-loader.js) asks for a timer with a message and is told with
// another when it fires. Two things went wrong on the page side:
// - a timer that was cleared kept its entry, so a notification already on its way still ran its
//   callback, and the pass could end twice, the second time possibly once the capture had started;
// - a notification named only the type of its timer, so the one of a timer that had been set again
//   in the meantime ran the callback of the new timer, before its time.
// Each timer now carries an id, sent with the request and expected back in the notification, and
// clearing a timer forgets it at once. A notification without an id, from a background that does
// not send one, is accepted as before.
//
// The suite does not use dom.js: it hands the module a document of plain objects and a recorded
// `browser.runtime`, as deferred-content-timers.js does with the timers.

const WINDOW_HEIGHT = 720;
const IMAGE_LOADED_EVENT = "single-file-image-loaded";
const END_EVENT = "single-file-load-deferred-content-end";
const SET_TIMEOUT = "singlefile.lazyTimeout.setTimeout";
const CLEAR_TIMEOUT = "singlefile.lazyTimeout.clearTimeout";
const ON_TIMEOUT = "singlefile.lazyTimeout.onTimeout";
const OPTIONS = { loadDeferredContentMaxIdleTime: 1500 };

const messages = [];
const events = [];
const listeners = new Map();
let notify;

globalThis.browser = {
	runtime: {
		sendMessage(message) {
			messages.push(message);
			return Promise.resolve({});
		},
		onMessage: {
			addListener(listener) {
				notify = listener;
			}
		}
	}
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
	dispatchEvent(event) {
		events.push(event.type);
	}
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

let ended = false;
process(OPTIONS).then(() => ended = true);
await settle();
const firstRequests = requests();
check("the pass asks for an idle timer and a maximum timer", firstRequests.map(message => message.type), ["idleTimeout", "maxTimeout"]);
check("each request carries its own id", firstRequests.every(message => typeof message.id == "number") && new Set(firstRequests.map(message => message.id)).size, 2);
const firstMaximumId = firstRequests[1].id;

// an image has loaded: the maximum timer is set again
listeners.get(IMAGE_LOADED_EVENT)({ detail: 1 });
await settle();
const maximumRequests = requests().filter(message => message.type == "maxTimeout");
check("a timer set again gets a new id", maximumRequests.length == 2 && maximumRequests[1].id != firstMaximumId, true);
notify({ method: ON_TIMEOUT, type: "maxTimeout", id: firstMaximumId });
await settle();
check("the notification of the timer it replaced is ignored", endCount(), 0);
notify({ method: ON_TIMEOUT, type: "maxTimeout", id: maximumRequests[1].id });
await settle();
check("its own notification ends the pass", endCount(), 1);
check("ending the pass clears the idle timer", messages.some(message => message.method == CLEAR_TIMEOUT && message.type == "idleTimeout"), true);
notify({ method: ON_TIMEOUT, type: "idleTimeout", id: firstRequests[0].id });
await settle();
check("the notification of a cleared timer is ignored", endCount(), 1);
const endRequest = requests().filter(message => message.type == "endTimeout").pop();
check("the pass asks for its last timer", Boolean(endRequest), true);
check("the capture still waits for it", ended, false);
notify({ method: ON_TIMEOUT, type: "endTimeout" });
await settle();
check("a notification without an id is accepted, and the capture goes on", ended, true);

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");

function requests() {
	return messages.filter(message => message.method == SET_TIMEOUT);
}

function endCount() {
	return events.filter(type => type == END_EVENT).length;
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
