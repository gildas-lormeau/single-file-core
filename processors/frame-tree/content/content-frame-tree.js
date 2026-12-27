/*
 * Copyright 2010-2022 Gildas Lormeau
 * contact : gildas.lormeau <at> gmail.com
 * 
 * This file is part of SingleFile.
 *
 *   The code in this file is free software: you can redistribute it and/or 
 *   modify it under the terms of the GNU Affero General Public License 
 *   (GNU AGPL) as published by the Free Software Foundation, either version 3
 *   of the License, or (at your option) any later version.
 * 
 *   The code in this file is distributed in the hope that it will be useful, 
 *   but WITHOUT ANY WARRANTY; without even the implied warranty of 
 *   MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero 
 *   General Public License for more details.
 *
 *   As additional permission under GNU AGPL version 3 section 7, you may 
 *   distribute UNMODIFIED VERSIONS OF THIS file without the copy of the GNU 
 *   AGPL normally required by section 4, provided you include this license 
 *   notice and a URL through which recipients can access the Corresponding 
 *   Source.
 */

import * as lazy from "./../../lazy/content/content-lazy-loader.js";
import {
	ON_BEFORE_CAPTURE_EVENT_NAME,
	ON_AFTER_CAPTURE_EVENT_NAME,
	WIN_ID_ATTRIBUTE_NAME,
	HIDDEN_FRAME_ATTRIBUTE_NAME,
	WAIT_FOR_USERSCRIPT_PROPERTY_NAME,
	MESSAGE_PREFIX,
	preProcessDoc,
	serialize,
	postProcessDoc,
	getShadowRoot,
	testInvokedElement,
	initUserScriptHandler
} from "./../../../core/helper.js";

const helper = {
	ON_BEFORE_CAPTURE_EVENT_NAME,
	ON_AFTER_CAPTURE_EVENT_NAME,
	WIN_ID_ATTRIBUTE_NAME,
	HIDDEN_FRAME_ATTRIBUTE_NAME,
	WAIT_FOR_USERSCRIPT_PROPERTY_NAME,
	preProcessDoc,
	serialize,
	postProcessDoc,
	getShadowRoot,
	testInvokedElement
};

const FRAMES_CSS_SELECTOR = "iframe, frame, object[type=\"text/html\"][data]";
const ALL_ELEMENTS_CSS_SELECTOR = "*";
const INIT_REQUEST_MESSAGE = "singlefile.frameTree.initRequest";
const ACK_INIT_REQUEST_MESSAGE = "singlefile.frameTree.ackInitRequest";
const CLEANUP_REQUEST_MESSAGE = "singlefile.frameTree.cleanupRequest";
const INIT_RESPONSE_MESSAGE = "singlefile.frameTree.initResponse";
const GET_OPTIONS_MESSAGE = "singlefile.frameTree.getOptions";
const FRAME_OPTION_NAMES = [
	"removeHiddenElements",
	"removeUnusedFonts",
	"compressHTML",
	"autoSaveExternalSave",
	"moveStylesInHead",
	"blockVideos",
	"customStylesheet",
	"manifest",
	"loadDeferredContent",
	"loadDeferredContentMaxIdleTime",
	"loadDeferredContentKeepZoomLevel",
	"loadDeferredContentMinZoomFactor",
	"loadDeferredContentDispatchScrollEvent",
	"loadDeferredContentBlockCookies",
	"loadDeferredContentBlockStorage",
	"loadDeferredContentKeepEmulatedScreenSize",
	"removeUnusedGlyphs"
];
const TARGET_ORIGIN = "*";
const TIMEOUT_INIT_REQUEST_MESSAGE = 2000;
const TIMEOUT_FRAME_MESSAGE = 13000;
const KEPT_CONTENT_SELECTOR = "details";
const TIMEOUT_TYPES = ["requestTimeouts", "responseTimeouts", "frameTimeouts"];
const TIMEOUT_INIT_RESPONSE_MESSAGE = 10000;
const TOP_WINDOW_ID = "0";
const WINDOW_ID_SEPARATOR = ".";
const SESSION_ID_LENGTH = 32;
const FRAME_TOKEN_LENGTH = 4;
const MAX_PENDING_MESSAGES = 1000;
const TOP_WINDOW = globalThis.window == globalThis.top;

const browser = globalThis.browser;
const RUNTIME_MESSAGING = Boolean(browser && browser.runtime && browser.runtime.sendMessage);
const top = globalThis.top;
const MessageChannel = globalThis.MessageChannel;
const document = globalThis.document;
const JSON = globalThis.JSON;
const MutationObserver = globalThis.MutationObserver;
const DOMParser = globalThis.DOMParser;

let sessions = globalThis.sessions;
if (!sessions) {
	sessions = globalThis.sessions = new Map();
}
let windowId;
if (TOP_WINDOW) {
	windowId = TOP_WINDOW_ID;
	if (browser && browser.runtime && browser.runtime.onMessage && browser.runtime.onMessage.addListener) {
		browser.runtime.onMessage.addListener(message => {
			if (message.method == INIT_RESPONSE_MESSAGE) {
				initResponse(message);
				return Promise.resolve({});
			} else if (message.method == ACK_INIT_REQUEST_MESSAGE) {
				acknowledgeRequest(message);
				return Promise.resolve({});
			} else if (message.method == GET_OPTIONS_MESSAGE) {
				const session = sessions.get(message.sessionId);
				if (session) {
					return Promise.resolve({ options: session.options });
				}
			}
		});
	}
}
init();
initUserScriptHandler();
new MutationObserver(init).observe(document, { childList: true });

export {
	getAsync,
	getSync,
	cleanup,
	initResponse,
	TIMEOUT_INIT_REQUEST_MESSAGE
};

function init() {
	globalThis.addEventListener("message", onMessage, true);
}

async function onMessage(event) {
	if (typeof event.data == "string" && event.data.startsWith(MESSAGE_PREFIX)) {
		event.preventDefault();
		event.stopPropagation();
		const message = JSON.parse(event.data.substring(MESSAGE_PREFIX.length));
		if (!testMessageSource(message, event.source)) {
			return;
		}
		if (message.method == INIT_REQUEST_MESSAGE) {
			if (event.source) {
				sendMessage(event.source, { method: ACK_INIT_REQUEST_MESSAGE, windowId: message.windowId, sessionId: message.sessionId, token: message.token });
			}
			if (!TOP_WINDOW && testFirstRequest(message)) {
				globalThis.stop();
				if (!message.options && RUNTIME_MESSAGING) {
					message.options = await getOptions(message.sessionId);
				}
				if (message.options) {
					sessions.get(message.sessionId).options = message.options;
					if (message.options.loadDeferredContent) {
						lazy.process(message.options);
					}
					await initRequestAsync(message);
				}
			}
		} else if (message.method == ACK_INIT_REQUEST_MESSAGE) {
			acknowledgeRequest(message);
		} else if (message.method == CLEANUP_REQUEST_MESSAGE) {
			cleanupRequest(message);
		} else if (message.method == INIT_RESPONSE_MESSAGE && sessions.get(message.sessionId)) {
			const port = event.ports[0];
			port.onmessage = event => initResponse(event.data);
		}
	}
}

function testMessageSource({ method }, source) {
	if (method == INIT_REQUEST_MESSAGE || method == CLEANUP_REQUEST_MESSAGE) {
		return testAncestorWindow(source, globalThis.window);
	} else if (method == ACK_INIT_REQUEST_MESSAGE) {
		return testAncestorWindow(globalThis.window, source);
	} else {
		return !RUNTIME_MESSAGING;
	}
}

function testAncestorWindow(ancestorWindow, descendantWindow) {
	let currentWindow = descendantWindow;
	while (currentWindow && currentWindow != currentWindow.parent) {
		currentWindow = currentWindow.parent;
		if (currentWindow == ancestorWindow) {
			return true;
		}
	}
	return false;
}

function getAsync(options) {
	return new Promise((resolve, reject) => {
		const sessionId = getNewSessionId();
		options = getFrameOptions(options);
		sessions.set(sessionId, {
			frames: [],
			requestTimeouts: {},
			responseTimeouts: {},
			frameTimeouts: {},
			options,
			resolve: frames => {
				frames.sessionId = sessionId;
				resolve(frames);
			}
		});
		initRequestAsync({ windowId, sessionId, options }).catch(reject);
	});
}

function getSync(options) {
	const sessionId = getNewSessionId();
	options = getFrameOptions(options);
	sessions.set(sessionId, {
		frames: [],
		requestTimeouts: {},
		responseTimeouts: {},
		options
	});
	initRequestSync({ windowId, sessionId, options });
	const frames = sessions.get(sessionId).frames;
	frames.sessionId = sessionId;
	return frames;
}

function cleanup(sessionId) {
	clearFrameTimeouts(sessionId);
	sessions.delete(sessionId);
	cleanupRequest({ windowId, sessionId, options: { sessionId } });
}

function getNewSessionId() {
	return getRandomToken(SESSION_ID_LENGTH);
}

function getRandomToken(length) {
	return globalThis.crypto.getRandomValues(new Uint32Array(length)).join("");
}

function getFrameOptions(options) {
	const frameOptions = JSON.parse(JSON.stringify(options, FRAME_OPTION_NAMES));
	if (options.applyPrintStylesheets) {
		frameOptions.removeHiddenElements = false;
	}
	return frameOptions;
}

async function getOptions(sessionId) {
	try {
		const response = await browser.runtime.sendMessage({ method: GET_OPTIONS_MESSAGE, sessionId });
		return response && response.options;
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function initRequestSync(message) {
	const sessionId = message.sessionId;
	delete globalThis._singleFile_cleaningUp;
	if (!TOP_WINDOW) {
		windowId = globalThis.frameId = message.windowId;
	}
	processFrames(document, message.options, windowId, sessionId, false);
	if (!TOP_WINDOW) {
		sendInitResponse({ frames: [getFrameData(document, globalThis, windowId, message.options, message.scrolling)], sessionId, requestedFrameId: getRequestedFrameId(document) && windowId });
		clearRequestedFrameId(document);
	}
}

async function initRequestAsync(message) {
	const sessionId = message.sessionId;
	delete globalThis._singleFile_cleaningUp;
	if (!TOP_WINDOW) {
		windowId = globalThis.frameId = message.windowId;
	}
	processFrames(document, message.options, windowId, sessionId, message.waitForFrames !== false);
	if (!TOP_WINDOW) {
		sendInitResponse({ frames: [getFrameData(document, globalThis, windowId, message.options, message.scrolling)], sessionId, requestedFrameId: getRequestedFrameId(document) && windowId });
		clearRequestedFrameId(document);
	}
}

function cleanupRequest(message) {
	if (!globalThis._singleFile_cleaningUp) {
		globalThis._singleFile_cleaningUp = true;
		const sessionId = message.sessionId;
		if (!TOP_WINDOW) {
			const session = sessions.get(sessionId);
			if (session && session.options && (session.options.loadDeferredContentKeepZoomLevel || session.options.loadDeferredContentKeepEmulatedScreenSize) && lazy.testStarted()) {
				lazy.resetZoomLevel(session.options);
			}
			clearFrameTimeouts(sessionId);
			sessions.delete(sessionId);
		}
		cleanupFrames(getFrames(document), message.windowId, sessionId);
	}
}

function initResponse(message) {
	const session = sessions.get(message.sessionId);
	if (session) {
		const windowIds = message.frames.map(({ windowId }) => windowId);
		if (message.requestedFrameId) {
			windowIds.push(message.requestedFrameId);
		}
		if (windowIds.every(windowId => testFrameToken(session, windowId, message.token))) {
			processInitResponse(message);
		} else {
			addPendingMessage(session, message);
		}
	}
}

function processInitResponse(message) {
	message.frames.forEach(frameData => clearFrameTimeout("responseTimeouts", message.sessionId, frameData.windowId));
	const windowData = sessions.get(message.sessionId);
	if (windowData) {
		if (message.requestedFrameId) {
			windowData.requestedFrameId = message.requestedFrameId;
		}
		const frameTokens = message.frames.filter(({ token }) => token);
		frameTokens.forEach(({ windowId, token }) => registerFrameToken(windowData, windowId, token));
		message.frames.forEach(messageFrameData => {
			let frameData = windowData.frames.find(frameData => messageFrameData.windowId == frameData.windowId);
			if (!frameData) {
				frameData = { windowId: messageFrameData.windowId };
				windowData.frames.push(frameData);
				createFrameTimeout(message.sessionId, frameData.windowId);
			}
			if (!frameData.processed) {
				frameData.content = messageFrameData.content;
				frameData.baseURI = messageFrameData.baseURI;
				frameData.title = messageFrameData.title;
				frameData.url = messageFrameData.url;
				frameData.canvases = messageFrameData.canvases;
				frameData.fonts = messageFrameData.fonts;
				frameData.worklets = messageFrameData.worklets;
				frameData.stylesheets = messageFrameData.stylesheets;
				frameData.images = messageFrameData.images;
				frameData.posters = messageFrameData.posters;
				frameData.videos = messageFrameData.videos;
				frameData.usedFonts = messageFrameData.usedFonts;
				frameData.usedFontsCharacters = messageFrameData.usedFontsCharacters;
				frameData.shadowRoots = messageFrameData.shadowRoots;
				frameData.processed = messageFrameData.processed;
				frameData.scrollPosition = messageFrameData.scrollPosition;
				frameData.scrolling = messageFrameData.scrolling;
				frameData.adoptedStyleSheets = messageFrameData.adoptedStyleSheets;
				frameData.manifestData = messageFrameData.manifestData;
				if (frameData.processed) {
					clearFrameTimeout("frameTimeouts", message.sessionId, frameData.windowId);
				}
			}
		});
		const remainingFrames = windowData.frames.filter(frameData => !frameData.processed).length;
		if (!remainingFrames) {
			windowData.frames = windowData.frames.sort((frame1, frame2) => frame2.windowId.split(WINDOW_ID_SEPARATOR).length - frame1.windowId.split(WINDOW_ID_SEPARATOR).length);
			if (windowData.resolve) {
				if (windowData.requestedFrameId) {
					windowData.frames.forEach(frameData => {
						if (frameData.windowId == windowData.requestedFrameId) {
							frameData.requestedFrame = true;
						}
					});
				}
				windowData.resolve(windowData.frames);
			}
		}
		if (frameTokens.length) {
			processPendingMessages(windowData);
		}
	}
}

function processFrames(doc, options, parentWindowId, sessionId, waitForFrames) {
	const frameElements = getFrames(doc);
	markHiddenFrames(frameElements, options);
	processFramesAsync(doc, frameElements, options, parentWindowId, sessionId, waitForFrames);
	if (frameElements.length) {
		processFramesSync(doc, frameElements, options, parentWindowId, sessionId, waitForFrames);
	}
}

function processFramesAsync(doc, frameElements, options, parentWindowId, sessionId, waitForFrames) {
	const frames = [];
	const tokens = new Map();
	if (!sessions.get(sessionId)) {
		sessions.set(sessionId, { requestTimeouts: {} });
	}
	const session = sessions.get(sessionId);
	const { requestTimeouts } = session;
	frameElements.forEach((frameElement, frameIndex) => {
		if (isHiddenFrame(frameElement)) {
			return;
		}
		const windowId = parentWindowId + WINDOW_ID_SEPARATOR + frameIndex;
		frameElement.setAttribute(helper.WIN_ID_ATTRIBUTE_NAME, windowId);
		const token = getRandomToken(FRAME_TOKEN_LENGTH);
		tokens.set(windowId, token);
		registerFrameToken(session, windowId, token);
		frames.push({ windowId, token });
	});
	sendInitResponse({ frames, sessionId, requestedFrameId: getRequestedFrameId(doc) && parentWindowId });
	frameElements.forEach((frameElement, frameIndex) => {
		if (isHiddenFrame(frameElement)) {
			return;
		}
		const windowId = parentWindowId + WINDOW_ID_SEPARATOR + frameIndex;
		try {
			sendMessage(frameElement.contentWindow, { method: INIT_REQUEST_MESSAGE, windowId, sessionId, token: tokens.get(windowId), options: RUNTIME_MESSAGING ? undefined : options, scrolling: frameElement.scrolling, waitForFrames });
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		setFrameFallback(sessionId, windowId, () => getSrcdocFrameData(frameElement, windowId, options, sessionId));
		requestTimeouts[windowId] = globalThis.setTimeout(() => sendInitResponse({ frames: [getFrameFallback(sessionId, windowId) || { windowId, processed: true }], sessionId }), TIMEOUT_INIT_REQUEST_MESSAGE);
	});
	clearRequestedFrameId(doc);
}

function processFramesSync(doc, frameElements, options, parentWindowId, sessionId, waitForFrames) {
	const frames = [];
	frameElements.forEach((frameElement, frameIndex) => {
		if (isHiddenFrame(frameElement)) {
			return;
		}
		const windowId = parentWindowId + WINDOW_ID_SEPARATOR + frameIndex;
		let frameDoc, frameWindow;
		try {
			frameDoc = frameElement.contentDocument;
			frameWindow = frameElement.contentWindow;
			frameWindow.stop();
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		if (frameDoc) {
			try {
				clearFrameTimeout("requestTimeouts", sessionId, windowId);
				processFrames(frameDoc, options, windowId, sessionId, waitForFrames);
				frames.push(getFrameData(frameDoc, frameWindow, windowId, options, frameElement.scrolling));
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				frames.push({ windowId, processed: true });
			}
		} else if (!waitForFrames) {
			// the frame is cross-origin or sandboxed, so its document is out of reach. Re-parsing
			// srcdoc is the only source left here, and it is markup only: no script has run and
			// nothing is rendered. When there is time to wait, the fallback is kept for the frames
			// that never answer instead, so a frame that does answer wins with its rendered data
			const fallbackFrameData = getFrameFallback(sessionId, windowId);
			if (fallbackFrameData) {
				clearFrameTimeout("requestTimeouts", sessionId, windowId);
				frames.push(fallbackFrameData);
			}
		}
	});
	sendInitResponse({ frames, sessionId, requestedFrameId: getRequestedFrameId(doc) && parentWindowId });
	clearRequestedFrameId(doc);
}

function getRequestedFrameId(doc) {
	const dataset = doc.documentElement.dataset;
	return dataset && dataset.requestedFrameId;
}

function clearRequestedFrameId(doc) {
	const dataset = doc.documentElement.dataset;
	if (dataset) {
		delete dataset.requestedFrameId;
	}
}

function clearFrameTimeout(type, sessionId, windowId) {
	const session = sessions.get(sessionId);
	if (session && session[type]) {
		const timeout = session[type][windowId];
		if (timeout) {
			globalThis.clearTimeout(timeout);
			delete session[type][windowId];
		}
	}
}

function createFrameTimeout(sessionId, windowId) {
	const session = sessions.get(sessionId);
	if (session && session.frameTimeouts && session.resolve) {
		session.frameTimeouts[windowId] = globalThis.setTimeout(() => processInitResponse({ frames: [{ windowId, processed: true }], sessionId }), TIMEOUT_FRAME_MESSAGE);
	}
}

function clearFrameTimeouts(sessionId) {
	const session = sessions.get(sessionId);
	if (session) {
		TIMEOUT_TYPES.forEach(type => {
			if (session[type]) {
				Object.keys(session[type]).forEach(windowId => clearFrameTimeout(type, sessionId, windowId));
			}
		});
	}
}

function testFirstRequest({ sessionId, token }) {
	let session = sessions.get(sessionId);
	if (!session) {
		session = { requestTimeouts: {} };
		sessions.set(sessionId, session);
	}
	const firstRequest = !session.requested;
	if (firstRequest) {
		session.requested = true;
		session.token = token;
	}
	return firstRequest;
}

function acknowledgeRequest(message) {
	const session = sessions.get(message.sessionId);
	if (session) {
		if (testFrameToken(session, message.windowId, message.token)) {
			clearFrameTimeout("requestTimeouts", message.sessionId, message.windowId);
			createFrameResponseTimeout(message.sessionId, message.windowId);
		} else {
			addPendingMessage(session, message);
		}
	}
}

function registerFrameToken(session, windowId, token) {
	if (!session.frameTokens) {
		session.frameTokens = new Map();
	}
	const tokens = session.frameTokens.get(windowId) || new Set();
	tokens.add(token);
	session.frameTokens.set(windowId, tokens);
}

function testFrameToken({ frameTokens }, windowId, token) {
	let currentWindowId = String(windowId);
	while (frameTokens && token && currentWindowId) {
		const tokens = frameTokens.get(currentWindowId);
		if (tokens && tokens.has(token)) {
			return true;
		}
		currentWindowId = currentWindowId.substring(0, currentWindowId.lastIndexOf(WINDOW_ID_SEPARATOR));
	}
	return false;
}

function addPendingMessage(session, message) {
	if (!session.pendingMessages) {
		session.pendingMessages = [];
	}
	if (session.pendingMessages.length < MAX_PENDING_MESSAGES) {
		session.pendingMessages.push(message);
	}
}

function processPendingMessages(session) {
	const pendingMessages = session.pendingMessages || [];
	session.pendingMessages = [];
	pendingMessages.forEach(message => {
		if (message.method == ACK_INIT_REQUEST_MESSAGE) {
			acknowledgeRequest(message);
		} else {
			initResponse(message);
		}
	});
}

function createFrameResponseTimeout(sessionId, windowId) {
	const session = sessions.get(sessionId);
	if (session && session.responseTimeouts) {
		session.responseTimeouts[windowId] = globalThis.setTimeout(() => sendInitResponse({ frames: [getFrameFallback(sessionId, windowId) || { windowId, processed: true }], sessionId: sessionId }), TIMEOUT_INIT_RESPONSE_MESSAGE);
	}
}

function setFrameFallback(sessionId, windowId, getFallbackFrameData) {
	const session = sessions.get(sessionId);
	if (session) {
		if (!session.frameFallbacks) {
			session.frameFallbacks = {};
		}
		session.frameFallbacks[windowId] = getFallbackFrameData;
	}
}

function getFrameFallback(sessionId, windowId) {
	const session = sessions.get(sessionId);
	const getFallbackFrameData = session && session.frameFallbacks && session.frameFallbacks[windowId];
	if (getFallbackFrameData) {
		return getFallbackFrameData();
	}
}

function getSrcdocFrameData(frameElement, windowId, options, sessionId) {
	const srcdoc = frameElement.getAttribute("srcdoc");
	if (srcdoc) {
		try {
			const frameDoc = new DOMParser().parseFromString(srcdoc, "text/html");
			processFrames(frameDoc, options, windowId, sessionId, false);
			return getFrameData(frameDoc, globalThis, windowId, options, frameElement.scrolling);
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	}
}

function cleanupFrames(frameElements, parentWindowId, sessionId) {
	frameElements.forEach((frameElement, frameIndex) => {
		const windowId = parentWindowId + WINDOW_ID_SEPARATOR + frameIndex;
		frameElement.removeAttribute(helper.WIN_ID_ATTRIBUTE_NAME);
		frameElement.removeAttribute(helper.HIDDEN_FRAME_ATTRIBUTE_NAME);
		try {
			sendMessage(frameElement.contentWindow, { method: CLEANUP_REQUEST_MESSAGE, windowId, sessionId });
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	});
	frameElements.forEach((frameElement, frameIndex) => {
		const windowId = parentWindowId + WINDOW_ID_SEPARATOR + frameIndex;
		let frameDoc;
		try {
			frameDoc = frameElement.contentDocument;
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		if (frameDoc) {
			try {
				cleanupFrames(getFrames(frameDoc), windowId, sessionId);
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				// ignored
			}
		}
	});
}

function sendInitResponse(message) {
	if (TOP_WINDOW) {
		processInitResponse(message);
		return;
	}
	const session = sessions.get(message.sessionId);
	message.method = INIT_RESPONSE_MESSAGE;
	message.token = session && session.token;
	try {
		top.singlefile.processors.frameTree.initResponse(message);
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		sendMessage(top, message, true);
	}
}

function sendMessage(targetWindow, message, useChannel) {
	if (targetWindow == top && browser && browser.runtime && browser.runtime.sendMessage) {
		browser.runtime.sendMessage(message);
	} else {
		if (useChannel) {
			const channel = new MessageChannel();
			targetWindow.postMessage(MESSAGE_PREFIX + JSON.stringify({ method: message.method, sessionId: message.sessionId }), TARGET_ORIGIN, [channel.port2]);
			channel.port1.postMessage(message);
		} else {
			targetWindow.postMessage(MESSAGE_PREFIX + JSON.stringify(message), TARGET_ORIGIN);
		}
	}
}

function getFrameData(document, win, windowId, options, scrolling) {
	const docData = helper.preProcessDoc(document, win, options);
	const content = helper.serialize(document);
	helper.postProcessDoc(document, docData.markedElements, docData.invalidElements);
	const baseURI = document.baseURI.split("#")[0];
	return {
		windowId,
		content,
		baseURI,
		url: document.documentURI,
		title: document.title,
		canvases: docData.canvases,
		fonts: docData.fonts,
		worklets: docData.worklets,
		stylesheets: docData.stylesheets,
		images: docData.images,
		posters: docData.posters,
		videos: docData.videos,
		usedFonts: docData.usedFonts,
		usedFontsCharacters: docData.usedFontsCharacters,
		shadowRoots: docData.shadowRoots,
		scrollPosition: docData.scrollPosition,
		scrolling,
		adoptedStyleSheets: docData.adoptedStyleSheets,
		manifestData: docData.manifestData,
		processed: true
	};
}

function getFrames(document) {
	let frames = Array.from(document.querySelectorAll(FRAMES_CSS_SELECTOR));
	document.querySelectorAll(ALL_ELEMENTS_CSS_SELECTOR).forEach(element => {
		const shadowRoot = helper.getShadowRoot(element);
		if (shadowRoot) {
			frames = frames.concat(...getFrames(shadowRoot));
		}
	});
	return frames;
}

// hidden frames are marked and left out of the tree: their content is dropped anyway when hidden
// elements are removed, and each one would otherwise cost up to the ack timeout; the frames keep
// their index in the list, which is what the cleanup numbers them by
function markHiddenFrames(frameElements, options) {
	frameElements.forEach(frameElement => {
		if (options.removeHiddenElements && testHiddenFrame(frameElement) && !testKeptFrame(frameElement)) {
			frameElement.setAttribute(helper.HIDDEN_FRAME_ATTRIBUTE_NAME, "");
		} else {
			frameElement.removeAttribute(helper.HIDDEN_FRAME_ATTRIBUTE_NAME);
		}
	});
}

function testKeptFrame(frameElement) {
	try {
		return Boolean(frameElement.closest(KEPT_CONTENT_SELECTOR)) || helper.testInvokedElement(frameElement, frameElement.ownerDocument, {});
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		return false;
	}
}

function isHiddenFrame(frameElement) {
	return frameElement.getAttribute(helper.HIDDEN_FRAME_ATTRIBUTE_NAME) == "";
}

// a frame is a replaced element: nothing in it can overflow its box, and its document cannot undo
// the visibility set on the element, so a frame with no box or not painted shows nothing, whatever it
// holds; an opacity of 0 is left alone, it is how an embed fades in once loaded
function testHiddenFrame(frameElement) {
	try {
		const win = frameElement.ownerDocument.defaultView;
		const computedStyle = win.getComputedStyle(frameElement);
		if (computedStyle.getPropertyValue("display") == "none" || computedStyle.getPropertyValue("visibility") == "hidden") {
			return true;
		}
		const boundingRect = frameElement.getBoundingClientRect();
		return !boundingRect.width && !boundingRect.height;
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		return false;
	}
}