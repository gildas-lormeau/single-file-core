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

import * as hooksFrames from "./../../hooks/content/content-hooks-frames.js";
import {
	LAZY_SRC_ATTRIBUTE_NAME,
	SINGLE_FILE_UI_ELEMENT_CLASS
} from "./../../../core/helper.js";
const helper = {
	LAZY_SRC_ATTRIBUTE_NAME,
	SINGLE_FILE_UI_ELEMENT_CLASS
};

const MAX_IDLE_TIMEOUT_CALLS = 10;
const ATTRIBUTES_MUTATION_TYPE = "attributes";
const CHILD_LIST_MUTATION_TYPE = "childList";
const STYLESHEET_TAG_NAMES = ["STYLE", "LINK"];
const SCROLLABLE_OVERFLOW_VALUES = ["auto", "scroll", "overlay"];
const SCROLLABLE_ELEMENT_MIN_SIZE_RATIO = 1 / 3;
const SCROLLABLE_ELEMENT_MIN_OVERFLOW = 2;

const browser = globalThis.browser;
const document = globalThis.document;
const MutationObserver = globalThis.MutationObserver;
const timeouts = new Map();

let idleTimeoutCalls;
let lastTimeoutId = 0;
let started = false;

if (browser && browser.runtime && browser.runtime.onMessage && browser.runtime.onMessage.addListener) {
	browser.runtime.onMessage.addListener(message => {
		if (message.method == "singlefile.lazyTimeout.onTimeout") {
			const timeoutData = timeouts.get(message.type);
			if (timeoutData && (message.id === undefined || message.id === timeoutData.id)) {
				timeouts.delete(message.type);
				try {
					timeoutData.callback();
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					clearRegularTimeout(message.type);
				}
			}
		}
	});
}

export {
	process,
	testStarted,
	resetZoomLevel
};

async function process(options) {
	if (document.documentElement) {
		timeouts.clear();
		const bodyHeight = document.body ? Math.max(document.body.scrollHeight, document.documentElement.scrollHeight) : document.documentElement.scrollHeight;
		const bodyWidth = document.body ? Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) : document.documentElement.scrollWidth;
		if (bodyHeight > globalThis.innerHeight || bodyWidth > globalThis.innerWidth) {
			const maxScrollY = Math.max(bodyHeight - (globalThis.innerHeight * 1.5), 0);
			const maxScrollX = Math.max(bodyWidth - (globalThis.innerWidth * 1.5), 0);
			if (globalThis.scrollY < maxScrollY || globalThis.scrollX < maxScrollX) {
				return triggerLazyLoading(options);
			}
		} else if (findScrollableElement()) {
			return triggerLazyLoading(options);
		}
	}
}

function findScrollableElement() {
	const minHeight = globalThis.innerHeight * SCROLLABLE_ELEMENT_MIN_SIZE_RATIO;
	const minWidth = globalThis.innerWidth * SCROLLABLE_ELEMENT_MIN_SIZE_RATIO;
	let elements = [document.documentElement];
	while (elements.length) {
		const descendants = [];
		for (const element of elements) {
			for (const child of element.children) {
				if (child.clientHeight >= minHeight && child.clientWidth >= minWidth) {
					if (isScrollable(child)) {
						return child;
					}
					descendants.push(child);
				}
			}
		}
		elements = descendants;
	}
}

function isScrollable(element) {
	const style = globalThis.getComputedStyle(element);
	return (SCROLLABLE_OVERFLOW_VALUES.includes(style.overflowY) && element.scrollHeight - element.clientHeight >= SCROLLABLE_ELEMENT_MIN_OVERFLOW) ||
		(SCROLLABLE_OVERFLOW_VALUES.includes(style.overflowX) && element.scrollWidth - element.clientWidth >= SCROLLABLE_ELEMENT_MIN_OVERFLOW);
}

function resetZoomLevel(options) {
	started = false;
	hooksFrames.loadDeferredContentResetZoomLevel(options);
}

function testStarted() {
	return started;
}

function triggerLazyLoading(options) {
	idleTimeoutCalls = 0;
	started = true;
	return new Promise(async resolve => { // eslint-disable-line  no-async-promise-executor
		let loadingImages;
		const pendingImages = new Set();
		const observer = new MutationObserver(async mutations => {
			const attributeMutations = mutations.filter(mutation => mutation.type == ATTRIBUTES_MUTATION_TYPE);
			const insertedStylesheets = mutations.filter(mutation => mutation.type == CHILD_LIST_MUTATION_TYPE &&
				Array.from(mutation.addedNodes).some(node => node.tagName && STYLESHEET_TAG_NAMES.includes(node.tagName.toUpperCase()) &&
					(!node.classList || !node.classList.contains(helper.SINGLE_FILE_UI_ELEMENT_CLASS))));
			const updated = attributeMutations.filter(mutation => {
				if (mutation.attributeName == "src" && mutation.target.tagName && mutation.target.tagName.toUpperCase() == "IMG") {
					mutation.target.setAttribute(helper.LAZY_SRC_ATTRIBUTE_NAME, mutation.target.src);
					mutation.target.addEventListener("load", onResourceLoad);
				}
				if (mutation.attributeName == "src" || mutation.attributeName == "srcset" ||
					(mutation.target.tagName && mutation.target.tagName.toUpperCase() == "SOURCE")) {
					return !mutation.target.classList || !mutation.target.classList.contains(helper.SINGLE_FILE_UI_ELEMENT_CLASS);
				}
			});
			if (updated.length || insertedStylesheets.length) {
				loadingImages = true;
				await deferForceLazyLoadEnd(observer, options, cleanupAndResolve);
				if (!pendingImages.size) {
					await deferLazyLoadEnd(observer, options, cleanupAndResolve);
				}
			}
		});
		try {
			await setIdleTimeout(options.loadDeferredContentMaxIdleTime * 2);
			await deferForceLazyLoadEnd(observer, options, cleanupAndResolve);
			observer.observe(document, { subtree: true, childList: true, attributes: true });
			document.addEventListener(hooksFrames.LOAD_IMAGE_EVENT, onImageLoadEvent);
			document.addEventListener(hooksFrames.IMAGE_LOADED_EVENT, onImageLoadedEvent);
			hooksFrames.loadDeferredContentStart(options);
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			cleanupAndResolve();
		}

		async function setIdleTimeout(delay) {
			await setAsyncTimeout("idleTimeout", async () => {
				if (!loadingImages) {
					clearAsyncTimeout("loadTimeout");
					clearAsyncTimeout("maxTimeout");
					lazyLoadEnd(observer, options, cleanupAndResolve);
				} else if (idleTimeoutCalls < MAX_IDLE_TIMEOUT_CALLS) {
					idleTimeoutCalls++;
					clearAsyncTimeout("idleTimeout");
					await setIdleTimeout(Math.max(500, delay / 2));
				}
			}, delay);
		}

		function onResourceLoad(event) {
			const element = event.target;
			element.removeAttribute(helper.LAZY_SRC_ATTRIBUTE_NAME);
			element.removeEventListener("load", onResourceLoad);
		}

		async function onImageLoadEvent(event) {
			loadingImages = true;
			await deferForceLazyLoadEnd(observer, options, cleanupAndResolve);
			await deferLazyLoadEnd(observer, options, cleanupAndResolve);
			if (event.detail) {
				pendingImages.add(event.detail);
			}
		}

		async function onImageLoadedEvent(event) {
			await deferForceLazyLoadEnd(observer, options, cleanupAndResolve);
			await deferLazyLoadEnd(observer, options, cleanupAndResolve);
			pendingImages.delete(event.detail);
			if (!pendingImages.size) {
				await deferLazyLoadEnd(observer, options, cleanupAndResolve);
			}
		}

		function cleanupAndResolve(value) {
			observer.disconnect();
			document.removeEventListener(hooksFrames.LOAD_IMAGE_EVENT, onImageLoadEvent);
			document.removeEventListener(hooksFrames.IMAGE_LOADED_EVENT, onImageLoadedEvent);
			resolve(value);
		}
	});
}

async function deferLazyLoadEnd(observer, options, resolve) {
	await setAsyncTimeout("loadTimeout", () => lazyLoadEnd(observer, options, resolve), options.loadDeferredContentMaxIdleTime);
}

async function deferForceLazyLoadEnd(observer, options, resolve) {
	await setAsyncTimeout("maxTimeout", async () => {
		await clearAsyncTimeout("loadTimeout");
		await lazyLoadEnd(observer, options, resolve);
	}, options.loadDeferredContentMaxIdleTime * 10);
}

async function lazyLoadEnd(observer, options, resolve) {
	await clearAsyncTimeout("idleTimeout");
	hooksFrames.loadDeferredContentEnd(options);
	await setAsyncTimeout("endTimeout", async () => {
		await clearAsyncTimeout("maxTimeout");
		resolve();
	}, options.loadDeferredContentMaxIdleTime / 2);
	observer.disconnect();
}

async function setAsyncTimeout(type, callback, delay) {
	if (browser && browser.runtime && browser.runtime.sendMessage) {
		if (!timeouts.get(type) || !timeouts.get(type).pending) {
			lastTimeoutId++;
			const timeoutData = { callback, pending: true, id: lastTimeoutId };
			timeouts.set(type, timeoutData);
			try {
				await browser.runtime.sendMessage({ method: "singlefile.lazyTimeout.setTimeout", type, delay, id: timeoutData.id });
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				setRegularTimeout(type, callback, delay);
			}
			timeoutData.pending = false;
		}
	} else {
		setRegularTimeout(type, callback, delay);
	}
}

function setRegularTimeout(type, callback, delay) {
	const timeoutId = timeouts.get(type);
	if (timeoutId) {
		globalThis.clearTimeout(timeoutId);
	}
	timeouts.set(type, globalThis.setTimeout(callback, delay));
}

async function clearAsyncTimeout(type) {
	if (browser && browser.runtime && browser.runtime.sendMessage) {
		const timeoutData = timeouts.get(type);
		if (timeoutData && timeoutData.callback) {
			timeouts.delete(type);
		}
		try {
			await browser.runtime.sendMessage({ method: "singlefile.lazyTimeout.clearTimeout", type });
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			clearRegularTimeout(type);
		}
	} else {
		clearRegularTimeout(type);
	}
}

function clearRegularTimeout(type) {
	const previousTimeoutId = timeouts.get(type);
	timeouts.delete(type);
	if (previousTimeoutId) {
		globalThis.clearTimeout(previousTimeoutId);
	}
}