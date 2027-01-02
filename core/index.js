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

import {
	RESOURCE_URL_ATTRIBUTE_NAMES,
	getEmbeddedResourceSelectors,
	getScriptlessResourceContent,
	removeScriptAttributes,
	testEventAnimation,
	testEmbeddedImageElement,
	displayObjectFallback,
	getProcessorHelperClass,
	cssTree
} from "./processor-helper.js";
import { getReservedResourceNames, isReservedResourceIndex } from "./lib/resource-names.js";
import { getAttributes, getStyle } from "./../modules/element-properties.js";

const DEBUG = false;

const Set = globalThis.Set;
const Map = globalThis.Map;
const JSON = globalThis.JSON;
const URL = globalThis.URL;
const TextDecoder = globalThis.TextDecoder;

let util;

export {
	getClass
};

function getClass(...args) {
	[util] = args;
	return SingleFileClass;
}

class SingleFileClass {
	constructor(options) {
		this.options = options;
		const ProcessorHelper = getProcessorHelperClass(options, util);
		this.processorHelper = new ProcessorHelper();
	}
	async run() {
		const waitForUserScript = globalThis[util.WAIT_FOR_USERSCRIPT_PROPERTY_NAME];
		if (this.options.userScriptEnabled && waitForUserScript) {
			await waitForUserScript(util.ON_BEFORE_CAPTURE_EVENT_NAME, this.options);
		}
		this.runner = new Runner(this.options, this.processorHelper, true);
		await this.runner.loadPage();
		await this.runner.initialize();
		if (this.options.userScriptEnabled && waitForUserScript) {
			await waitForUserScript(util.ON_AFTER_CAPTURE_EVENT_NAME, this.options);
		}
		await this.runner.run();
	}
	cancel() {
		this.cancelled = true;
		if (this.runner) {
			this.runner.cancel();
		}
	}
	getPendingResourcesCount() {
		return util.getPendingDownloadsCount();
	}
	skipPendingResources() {
		if (this.runner) {
			this.runner.skipPendingResources();
		}
		util.skipPendingDownloads();
	}
	getPageData() {
		return this.runner.getPageData();
	}
}

// -------------
// ProgressEvent
// -------------
const PAGE_LOADING = "page-loading";
const PAGE_LOADED = "page-loaded";
const RESOURCES_INITIALIZING = "resource-initializing";
const RESOURCES_INITIALIZED = "resources-initialized";
const RESOURCE_LOADED = "resource-loaded";
const PAGE_ENDED = "page-ended";
const STAGE_STARTED = "stage-started";
const STAGE_ENDED = "stage-ended";

class ProgressEvent {
	constructor(type, detail) {
		return { type, detail, PAGE_LOADING, PAGE_LOADED, RESOURCES_INITIALIZING, RESOURCES_INITIALIZED, RESOURCE_LOADED, PAGE_ENDED, STAGE_STARTED, STAGE_ENDED };
	}
}

// ------
// Runner
// ------
const RESOLVE_URLS_STAGE = 0;
const REPLACE_DATA_STAGE = 1;
const REPLACE_DOCS_STAGE = 2;
const REMOVE_GLYPHS_STAGE = 3;
const POST_PROCESS_STAGE = 4;
const FINALIZE_STAGE = 5;
const STAGES = [{
	sequential: [
		{ action: "recordResourceURLs" },
		{ action: "preProcessPage" },
		{ option: "loadDeferredContentKeepZoomLevel", action: "resetZoomLevel" },
		{ option: "loadDeferredContentKeepEmulatedScreenSize", action: "resetZoomLevel" },
		{ action: "replaceStyleContents" },
		{ action: "replaceInvalidElements" },
		{ action: "resetCharsetMeta" },
		{ action: "resetReferrerMeta" },
		{ option: "saveFavicon", action: "saveFavicon" },
		{ action: "insertFonts" },
		{ action: "insertShadowRootContents" },
		{ action: "replaceCanvasElements" },
		{ action: "setInputValues" },
		{ option: "moveStylesInHead", action: "moveStylesInHead" },
		{ option: "blockScripts", action: "removeEmbedScripts" },
		{ option: "selectedElementsSelector", action: "selectElements" },
		{ option: "selected", action: "removeUnselectedElements" },
		{ option: "blockVideos", action: "insertVideoPosters" },
		{ option: "blockVideos", action: "insertVideoLinks" },
		{ option: "removeFrames", action: "removeFrames" },
		{ action: "removeDiscardedResources" },
		{ option: "removeHiddenElements", action: "removeHiddenElements" },
		{ option: "removeHiddenElements", action: "removeUnusedSymbols" },
		{ action: "saveScrollPosition" },
		{ action: "resolveHrefs" },
		{ option: "removeLinkQueryStrings", action: "removeLinkQueryStrings" },
		{ action: "resolveStyleAttributeURLs" }
	],
	parallel: [
		{ option: "blockVideos", action: "insertMissingVideoPosters" },
		{ action: "resolveStylesheetsURLs" },
		{ option: "!removeFrames", action: "resolveFrameURLs" }
	]
}, {
	sequential: [
		{ action: "restoreHiddenElementsContent" },
		{ action: "replaceResourceURLSelectors" },
		{ option: "applyPrintStylesheets", action: "applyPrintStylesheets" },
		{ option: "removeUnusedStyles", action: "removeUnusedStyles" },
		{ option: "removeAlternativeMedias", action: "removeAlternativeMedias" },
		{ option: "removeUnusedFonts", action: "removeUnusedFonts" }
	],
	parallel: [
		{ action: "processStylesheets" },
		{ action: "processStyleAttributes" },
		{ action: "processPageResources" },
		{ action: "processScripts" },
		{ action: "processWorklets" }
	]
}, {
	sequential: [
		{ option: "removeUnusedStyles", action: "removeUnusedCustomProperties" },
		{ option: "removeAlternativeImages", action: "removeAlternativeImages" },
		{ action: "replaceLostImages" },
		{ action: "groupDuplicateFonts" },
		{ action: "groupDuplicateImages" }
	],
	parallel: [
		{ option: "removeAlternativeFonts", action: "removeAlternativeFonts" },
		{ option: "!removeFrames", action: "processFrames" }
	]
}, {
	sequential: [],
	parallel: [
		{ option: "removeUnusedGlyphs", action: "removeUnusedGlyphs" }
	]
}, {
	sequential: [
		{ action: "replaceStylesheets" },
		{ action: "replaceStyleAttributes" },
		{ action: "insertSVGFragmentStylesheets" },
		{ action: "insertVariables" },
		{ action: "removeEmptyMediaSources" },
		{ action: "removeEmptyMediaAutoplay" },
		{ action: "insertHiddenNodeStyle" },
		{ option: "compressHTML", action: "compressHTML" },
		{ action: "cleanupPage" },
		{ option: "embeddedScript", action: "insertEmbeddedScript" }
	],
	parallel: [
		{ option: "readMaffMetadata", action: "readMAFFMetaData" },
		{ action: "setDocInfo" }
	]
}, {
	sequential: [
		{ action: "loadOptionsFromPage" },
		{ option: "saveFilenameTemplateData", action: "saveFilenameTemplateData" },
	],
	parallel: [
		{ action: "setInfobarContent" }
	]
}];

class Runner {
	constructor(options, processorHelper, root) {
		const rootDocDefined = root && options.doc;
		this.root = root;
		this.options = options;
		this.options.url = this.options.url || (rootDocDefined && this.options.doc.documentURI);
		if (root) {
			this.options.documentURL = rootDocDefined && HTTP_URI_PREFIX.test(this.options.doc.documentURI) ? this.options.doc.documentURI : this.options.url;
		}
		const matchResourceReferrer = this.options.url.match(/^.*\//);
		this.options.resourceReferrer = this.options.passReferrerOnError && matchResourceReferrer && matchResourceReferrer[0];
		this.options.baseURI = rootDocDefined && (testValidURL(this.options.doc.baseURI) ? this.options.doc.baseURI : this.options.url);
		this.options.rootDocument = root;
		this.options.updatedResources = this.options.updatedResources || {};
		this.options.fontTests = new Map();
		this.options.stylesheetReferrers = new Map();
		if (this.options.applyPrintStylesheets) {
			this.options.removeHiddenElements = false;
			delete this.options.usedFonts;
			delete this.options.usedFontsCharacters;
		}
		if (root && !this.options.saveFilenameTemplateData && (this.options.openEditor || /{digest-sha-\d/.test(this.options.filenameTemplate))) {
			this.options.saveFilenameTemplateData = true;
			this.options.omitReferrerInTemplateData = !/{url-referrer/.test(this.options.filenameTemplate);
		}
		this.batchRequest = new BatchRequest();
		this.processor = new Processor(options, processorHelper, this.batchRequest);
		if (rootDocDefined) {
			const docData = util.preProcessDoc(this.options.doc, this.options.win, this.options);
			this.options.canvases = docData.canvases;
			this.options.fonts = docData.fonts;
			this.options.worklets = docData.worklets;
			this.options.stylesheets = docData.stylesheets;
			this.options.linkStylesheets = docData.linkStylesheets;
			this.options.images = docData.images;
			this.options.posters = docData.posters;
			this.options.videos = docData.videos;
			if (!this.options.applyPrintStylesheets) {
				this.options.usedFonts = docData.usedFonts;
				this.options.usedFontsCharacters = docData.usedFontsCharacters;
			}
			this.options.shadowRoots = docData.shadowRoots;
			this.options.referrer = docData.referrer;
			this.options.adoptedStyleSheets = docData.adoptedStyleSheets;
			this.options.manifestData = docData.manifestData;
			this.markedElements = docData.markedElements;
			this.invalidElements = docData.invalidElements;
		}
		if (this.options.saveRawPage && !this.options.removeFrames) {
			this.options.frames = [];
		}
		this.options.content = this.options.content || (rootDocDefined ? util.serialize(this.options.doc) : null);
		if (rootDocDefined) {
			util.removeNestingMarkers(this.options.doc);
		}
		this.onprogress = options.onprogress || (() => { });
	}

	async loadPage() {
		await this.onprogress(new ProgressEvent(PAGE_LOADING, { pageURL: this.options.url, frame: !this.root, options: this.options, }));
		await this.processor.loadPage(this.options.content);
		await this.onprogress(new ProgressEvent(PAGE_LOADED, { pageURL: this.options.url, frame: !this.root, options: this.options }));
	}

	async initialize() {
		await this.onprogress(new ProgressEvent(RESOURCES_INITIALIZING, { pageURL: this.options.url, options: this.options }));
		await this.executeStage(RESOLVE_URLS_STAGE);
		this.pendingPromises = this.executeStage(REPLACE_DATA_STAGE);
		this.pendingPromises.catch(() => { });
		if (this.root && this.options.doc) {
			util.postProcessDoc(this.options.doc, this.markedElements, this.invalidElements);
		}
	}

	cancel() {
		this.cancelled = true;
		this.batchRequest.cancel();
		if (this.root) {
			if (this.options.frames) {
				this.options.frames.forEach(cancelRunner);
			}
		}

		function cancelRunner(resourceData) {
			if (resourceData.runner) {
				resourceData.runner.cancel();
			}
		}
	}

	skipPendingResources() {
		this.batchRequest.skipPendingRequests();
		if (this.root && this.options.frames) {
			this.options.frames.forEach(({ runner }) => {
				if (runner) {
					runner.skipPendingResources();
				}
			});
		}
	}

	async run() {
		if (this.root) {
			this.processor.initialize(this.batchRequest);
			await this.onprogress(new ProgressEvent(RESOURCES_INITIALIZED, { pageURL: this.options.url, max: this.processor.maxResources, options: this.options }));
		}
		await this.batchRequest.run(async detail => {
			detail.pageURL = this.options.url;
			detail.options = this.options;
			await this.onprogress(new ProgressEvent(RESOURCE_LOADED, detail));
		}, this.options);
		await this.pendingPromises;
		this.options.doc = null;
		this.options.win = null;
		await this.executeStage(REPLACE_DOCS_STAGE);
		await this.executeStage(REMOVE_GLYPHS_STAGE);
		await this.executeStage(POST_PROCESS_STAGE);
		await this.executeStage(FINALIZE_STAGE);
		this.processor.finalize();
	}

	getDocument() {
		return this.processor.doc;
	}

	getStyleSheets() {
		return this.processor.stylesheets;
	}

	async getPageData() {
		if (this.root) {
			await this.onprogress(new ProgressEvent(PAGE_ENDED, { pageURL: this.options.url, options: this.options }));
		}
		return this.processor.getPageData();
	}

	async executeStage(step) {
		if (DEBUG) {
			log("**** STARTED STAGE", step, "****");
		}
		const frame = !this.root;
		const stageStartedPromise = this.onprogress(new ProgressEvent(STAGE_STARTED, { pageURL: this.options.url, step, frame, options: this.options }));
		for (const task of STAGES[step].sequential) {
			let startTime;
			if (DEBUG) {
				startTime = Date.now();
				log("  -- STARTED task =", task.action);
			}
			if (!this.cancelled) {
				this.executeTask(task);
			}
			if (DEBUG) {
				log("  -- ENDED   task =", task.action, "delay =", Date.now() - startTime);
			}
		}
		let parallelTasksPromise;
		if (STAGES[step].parallel) {
			parallelTasksPromise = await Promise.all(STAGES[step].parallel.map(async task => {
				let startTime;
				if (DEBUG) {
					startTime = Date.now();
					log("  // STARTED task =", task.action);
				}
				if (!this.cancelled) {
					await this.executeTask(task);
				}
				if (DEBUG) {
					log("  // ENDED task =", task.action, "delay =", Date.now() - startTime);
				}
			}));
		} else {
			parallelTasksPromise = Promise.resolve();
		}
		await stageStartedPromise;
		await this.onprogress(new ProgressEvent(STAGE_ENDED, { pageURL: this.options.url, step, frame, options: this.options }));
		if (DEBUG) {
			log("**** ENDED   STAGE", step, "****");
		}
		return parallelTasksPromise;
	}

	executeTask(task) {
		if (!task.option || (task.option.startsWith("!") ? !this.options[task.option.substring(1)] : this.options[task.option])) {
			return this.processor[task.action]();
		}
	}
}

// ------------
// BatchRequest
// ------------
// what browsers allow per host over HTTP/1.1: HTTP/2 and HTTP/3 let a batch leave at once, and a rate
// limiter in front of the site counts requests (linkedin.com answered 429 to 244 of 800 icons)
const DEFAULT_MAX_PARALLEL_REQUESTS_PER_HOST = 6;

// resolves with the function that frees the slot; a data: URL has no host and never waits
function acquireHostSlot(hostSlots, resourceURL, maxParallelRequests) {
	let host;
	try {
		host = maxParallelRequests > 0 && new URL(resourceURL).host;
	} catch {
		// an unparsable URL fails in the fetch, not here
	}
	if (!host) {
		return Promise.resolve(() => { });
	}
	let slot = hostSlots.get(host);
	if (!slot) {
		slot = { active: 0, waiting: [] };
		hostSlots.set(host, slot);
	}
	const release = () => {
		const next = slot.waiting.shift();
		if (next) {
			next(release);
		} else {
			slot.active--;
		}
	};
	if (slot.active < maxParallelRequests) {
		slot.active++;
		return Promise.resolve(release);
	}
	return new Promise(resolve => slot.waiting.push(resolve));
}

class BatchRequest {
	constructor() {
		this.requests = new Map();
		this.duplicates = new Map();
		this.skippedRequests = new Set();
	}

	addURL(resourceURL, { asBinary, expectedType, groupDuplicates, baseURI, blockMixedContent, contentType, referrerPolicy, stylesheetURL, stylesheetReferrerPolicy, charset } = {}) {
		return new Promise((resolve, reject) => {
			const requestKey = JSON.stringify([resourceURL, asBinary, expectedType, baseURI, blockMixedContent, contentType, referrerPolicy, stylesheetURL, stylesheetReferrerPolicy, charset || undefined]);
			let resourceRequests = this.requests.get(requestKey);
			if (this.cancelled) {
				reject();
			} else {
				const lateRequest = this.running && !resourceRequests;
				if (!resourceRequests) {
					resourceRequests = [];
					this.requests.set(requestKey, resourceRequests);
				}
				const callbacks = { resolve, reject };
				resourceRequests.push(callbacks);
				if (lateRequest) {
					this.processRequest(requestKey).catch(reject);
				}
				if (groupDuplicates) {
					let duplicateRequests = this.duplicates.get(requestKey);
					if (!duplicateRequests) {
						duplicateRequests = [];
						this.duplicates.set(requestKey, duplicateRequests);
					}
					duplicateRequests.push(callbacks);
				}
			}
		});
	}

	getMaxResources() {
		return this.requests.size;
	}

	run(onloadListener, options) {
		this.running = true;
		this.onloadListener = onloadListener;
		this.options = options;
		this.indexResource = 0;
		this.hostSlots = new Map();
		this.displayedImageURLs = new Set((options.images || []).filter(({ naturalSize }) => naturalSize).map(({ currentSrc }) => removeURLHash(currentSrc)));
		return Promise.all([...this.requests.keys()].map(requestKey => this.processRequest(requestKey)));
	}

	async processRequest(requestKey) {
		const options = this.options;
		const maxParallelRequests = options.maxParallelRequestsPerHost === undefined ? DEFAULT_MAX_PARALLEL_REQUESTS_PER_HOST : options.maxParallelRequestsPerHost;
		const [resourceURL, asBinary, expectedType, baseURI, blockMixedContent, contentType, referrerPolicy, stylesheetURL, stylesheetReferrerPolicy, charset] = JSON.parse(requestKey);
		const resourceRequests = this.requests.get(requestKey);
		try {
			while (isReservedResourceIndex(this.indexResource, options.reservedResourceNames)) {
				this.indexResource = this.indexResource + 1;
			}
			const currentIndexResource = this.indexResource;
			this.indexResource = this.indexResource + 1;
			const release = await acquireHostSlot(this.hostSlots, resourceURL, maxParallelRequests);
			if (this.cancelled) {
				release();
				return;
			}
			let content;
			try {
				content = await util.getContent(resourceURL, {
					asBinary,
					inline: !options.compressContent,
					expectedType,
					contentType,
					charset: charset || undefined,
					maxResourceSize: options.maxResourceSize,
					maxResourceSizeEnabled: options.maxResourceSizeEnabled,
					frameId: options.windowId,
					documentURL: options.documentURL,
					imageDisplayed: this.displayedImageURLs.has(removeURLHash(resourceURL)),
					resourceReferrer: options.resourceReferrer,
					referrerPolicy,
					stylesheetURL,
					stylesheetReferrerPolicy,
					baseURI,
					blockMixedContent,
					acceptHeaders: options.acceptHeaders,
					networkTimeout: options.networkTimeout,
					skipped: this.skippedRequests.has(requestKey),
					manifestEntries: options.manifestEntries
				});
			} finally {
				release();
			}
			if (content.manifestEntry) {
				content.manifestEntry.references = resourceRequests.length;
			}
			if (!this.cancelled) {
				const extension = util.getContentTypeExtension(content.contentType) || util.getFilenameExtension(resourceURL, options.filenameReplacedCharacters, options.filenameReplacementCharacter, options.filenameReplacementCharacters);
				if (options.blockScripts && asBinary) {
					content = await getScriptlessResourceContent(content, extension);
				}
				resourceRequests.forEach(callbacks => {
					const duplicateCallbacks = this.duplicates.get(requestKey);
					const duplicate = duplicateCallbacks && duplicateCallbacks.length > 1 && duplicateCallbacks.includes(callbacks);
					callbacks.resolve({ content: content.data, indexResource: currentIndexResource, duplicate, contentType: content.contentType, extension });
				});
			}
		} catch (error) {
			resourceRequests.forEach(resourceRequest => resourceRequest.reject(error));
		}
		this.requests.delete(requestKey);
		this.skippedRequests.delete(requestKey);
		await this.onloadListener({ url: resourceURL });
	}

	skipPendingRequests() {
		if (this.running) {
			this.requests.forEach((resourceRequests, requestKey) => this.skippedRequests.add(requestKey));
		}
	}

	cancel() {
		this.cancelled = true;
		const resourceURLs = [...this.requests.keys()];
		resourceURLs.forEach(requestKey => {
			const resourceRequests = this.requests.get(requestKey);
			resourceRequests.forEach(callbacks => callbacks.reject());
			this.requests.delete(requestKey);
		});
	}
}

// ---------
// Processor
// ---------
const SHADOWROOT_ATTRIBUTE_NAME = "shadowrootmode";
const SHADOWROOT_SELECTOR = "template[" + SHADOWROOT_ATTRIBUTE_NAME + "]";
const STYLESHEET_GROUP_KEY_SEPARATOR = "\u0000";
const SHADOWROOT_DELEGATES_FOCUS = "shadowrootdelegatesfocus";
const SHADOWROOT_CLONABLE = "shadowrootclonable";
const SHADOWROOT_SERIALIZABLE = "shadowrootserializable";
const SLOT_NAME_PREFIX = "single-file-slot-";
const UNASSIGNED_SLOT_NAME = SLOT_NAME_PREFIX + "unassigned";
const SLOT_NAME_SEPARATOR = "-";
const SCRIPT_OPTIONS = "data-single-file-options";
const SINGLE_FILE_ATTRIBUTE_PREFIX = "data-single-file-";
const RELATIONAL_PSEUDO_CLASS_NAME = "has";
const HIDDEN_ELEMENT_CLASS_NAME = "sf-hidden";
const ZOOM_BACKUP_PROPERTY_NAMES = ["transform", "transform-origin", "min-height"];
const ZOOM_BACKUP_PROPERTY_PREFIX = "--sf-";
const ZOOM_BACKUP_MARKER_PROPERTY_NAME = "--sf-zoom";
const HIDDEN_UNTIL_FOUND_VALUE = "until-found";
const HIDDEN_CONTENT_REMOVED_TAG_NAMES = ["script", "style", "link", "template", "noscript"];
const HIDDEN_CONTENT_REMOVED_ATTRIBUTE_NAMES = ["src", "srcset", "srcdoc", "sizes", "poster", "data", "background", "style", "value"];
const STYLESHEET_ELEMENTS_SELECTOR = "style, link[rel*=stylesheet]:not([disabled])";
const DISABLED_TITLED_STYLESHEET_SELECTOR = "link[rel*=stylesheet][title][disabled]";
const STYLESHEET_STATE_ATTRIBUTE_NAMES = ["media", "title"];
const DEFAULT_STYLE_PRAGMA = "default-style";
const REGEXP_ALTERNATE_REL = /(^|\s)alternate(\s|$)/i;
const REGEXP_SCRIPT_MIME_TYPE = /^(?:(?:application|text)\/(?:x-)?(?:java|ecma)script|text\/(?:javascript1\.[0-5]|jscript|livescript))$/;
const PAGE_OPTIONS_SELECTOR = "script[type=\"application/json\"][" + SCRIPT_OPTIONS + "]";
const JSON_ESCAPED_CHARACTER = /</g;
const JSON_CHARACTER_ESCAPE = "\\u003c";
const PAGE_FILENAME_OPTION_TESTS = {
	saveUrl: testURL,
	filenameTemplate: testString,
	filenameReplacedCharacters: testStrings,
	filenameReplacementCharacter: testString,
	filenameReplacementCharacters: testStrings,
	filenameMaxLengthUnit: testString,
	filenameMaxLength: Number.isFinite,
	replaceEmojisInFilename: value => typeof value == "boolean",
	referrer: testString,
	title: testString,
	info: value => Boolean(value) && typeof value == "object" && !Array.isArray(value) && Object.values(value).every(testString)
};
const PAGE_URI_PROTOCOLS = ["http:", "https:", "file:", "content:"];
const REGEXP_LOCAL_PAGE_URL = /^(?:(?:file|content|(?:moz|chrome|safari-web)-extension):|https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?:[:/]|$))/i;
const REGEXP_VIDEO_LINK_URL = /^(?:https?|file|data|blob):/i;
const PAGE_FORMAT_OPTION_NAMES = ["compressContent", "selfExtractingArchive", "disableCompression", "extractDataFromPage"];
const TEMPLATE_FRAMES_SELECTOR = "iframe, frame, object, embed";
const FRAME_CONTENT_ATTRIBUTE_NAMES = ["src", "data"];
const SVG_NAMESPACE_URI = "http://www.w3.org/2000/svg";
const UTF8_CHARSET = "utf-8";
const TAINTED_CANVAS_WARNING_MESSAGE = "SingleFile: canvas elements tainted by a cross-origin resource, dropped from the page:";
const EMPTY_RESOURCE = "data:,";
const BROKEN_IMAGE_ATTRIBUTE_NAME = "data-sf-broken";
const HTML_OBJECT_TYPE_SELECTOR = "[type=\"text/html\"]";
const DISCARDED_OBJECTS_SELECTOR = "applet, object[data]" + getNegatedSelector([HTML_OBJECT_TYPE_SELECTOR, ...getEmbeddedResourceSelectors("data")]) + ", embed[src]" + getNegatedSelector(getEmbeddedResourceSelectors("src"));
const SVG_KEPT_CONTENT_SELECTOR = "style, link, filter[id], clipPath[id], mask[id], linearGradient[id], radialGradient[id], pattern[id], marker[id]";
const SVG_REFERENCE_ATTRIBUTE_NAMES = ["href", "xlink:href"];
const ID_LIST_ATTRIBUTE_NAMES = ["aria-labelledby", "aria-describedby"];
const REGEXP_URL_FRAGMENT = /url\(\s*["']?#([^"')\s]+)/gi;
const REGEXP_URL_IGNORED_CHARACTERS = /[\t\n\r]/g;
const REGEXP_URL_TRAILING_CHARACTERS = /[ \f]+$/;
const HIDDEN_NODE_STYLE = [
	["visibility", "hidden"],
	["width", "0"],
	["height", "0"],
	["min-width", "0"],
	["min-height", "0"],
	["padding", "0"],
	["margin", "0"],
	["border", "0"],
	["overflow", "hidden"],
	["flex", "0 0 0px"],
	["font-size", "0"],
	["line-height", "0"]
];
const HIDDEN_NODE_CLASS_NAME = "sf-unselected";
const HIDDEN_NODE_SELECTOR_SUFFIX = ":not(#_):not(#_):not(#_)";
const HIDDEN_SVG_NODE_STYLE = [["display", "block"], ["visibility", "visible"]];
const IMPORTANT_PRIORITY = "!important";
const REGEXP_IMPORTANT_PRIORITY = /!\s*important/i;
const REGEXP_LEADING_WHITESPACE = /^[ \t\n\f\r]+/;
const ORDER_DEPENDENT_RULE = /@(layer|import)\b/i;
const MANIFEST_TOP_WINDOW_ID = "0";
const WINDOW_ID_SEPARATOR = ".";
const MANIFEST_EXCLUDED_OPTION_NAMES = ["rootDocument", "saveFilenameTemplateData", "omitReferrerInTemplateData", "manifest"];
const MANIFEST_STRING_OPTION_NAMES = ["customStylesheet", "embeddedScript", "filenameTemplate"];

class Processor {
	constructor(options, processorHelper, batchRequest) {
		this.options = options;
		this.processorHelper = processorHelper;
		this.stats = new Stats(options);
		this.baseURI = normalizeURL(options.baseURI || options.url);
		this.batchRequest = batchRequest;
		this.stylesheets = new Map();
		this.styles = new Map();
		this.resourceURLs = new Map();
		this.resources = {
			cssVariables: new Map(),
			fonts: new Map(),
			worklets: new Map(),
			stylesheets: new Map(),
			scripts: new Map(),
			images: new Map(),
			frames: new Map()
		};
		this.fontTests = options.fontTests;
		this.frameManifests = [];
		this.startDate = new Date();
		options.generatedDataURIs = new Set();
		options.manifestEntries = options.manifest ? [] : undefined;
	}

	registerGeneratedDataURI(dataURI) {
		this.options.generatedDataURIs.add(dataURI);
		return dataURI;
	}

	initialize() {
		this.options.saveDate = new Date();
		this.options.saveUrl = this.options.url;
		if (this.options.readMaffMetadata) {
			this.maffMetaDataPromise = this.batchRequest.addURL(util.resolveURL("index.rdf", this.options.baseURI || this.options.url), { expectedType: "document" });
		}
		this.maxResources = this.batchRequest.getMaxResources();
		if (!this.options.removeFrames && this.options.frames) {
			this.options.frames.forEach(frameData => this.maxResources += frameData.runner ? frameData.runner.batchRequest.getMaxResources() : 0);
		}
		this.stats.set("processed", "resources", this.maxResources);
	}

	async loadPage(pageContent, charset) {
		let content;
		if (!pageContent || this.options.saveRawPage) {
			content = await util.getContent(this.baseURI, {
				inline: !this.options.compressContent,
				maxResourceSize: this.options.maxResourceSize,
				maxResourceSizeEnabled: this.options.maxResourceSizeEnabled && !this.options.rootDocument,
				charset,
				frameId: this.options.windowId,
				documentURL: this.options.documentURL,
				resourceReferrer: this.options.resourceReferrer,
				expectedType: "document",
				acceptHeaders: this.options.acceptHeaders,
				networkTimeout: this.options.networkTimeout,
				manifestEntries: this.options.manifestEntries
			});
			pageContent = content.data || "";
		}
		if (this.options.compressContent) {
			this.options.reservedResourceNames = getReservedResourceNames(pageContent, this.options.shadowRoots);
		}
		this.doc = util.parseDocContent(pageContent, this.baseURI);
		util.fixInvalidNesting(this.doc, true, { recreateOnly: true });
		removeInsertedParagraphs(this.doc);
		util.fixInvalidNesting(this.doc, true, { mergeCopies: true });
		if (this.options.selected) {
			removeUnselectedTexts(this.doc);
		}
		if (this.options.saveRawPage) {
			let charset;
			this.doc.querySelectorAll("meta[charset]").forEach(element => {
				if (!charset) {
					charset = element.getAttribute("charset").trim().toLowerCase();
				}
			});
			if (!charset) {
				this.doc.querySelectorAll("meta[http-equiv=\"content-type\"]").forEach(element => {
					const charsetDeclaration = element.content.split(";")[1];
					if (charsetDeclaration && !charset) {
						charset = charsetDeclaration.split("=")[1].trim().toLowerCase();
					}
				});
			}
			if (charset && content.charset && charset != content.charset.toLowerCase()) {
				return this.loadPage(pageContent, charset);
			}
		}
		await this.processorHelper.resizeCanvasImages(this.doc, this.options.canvases, this.options);
		this.workStyleElement = this.doc.createElement("style");
	}

	finalize() {
		this.workStyleElement.remove();
	}

	async getPageData() {
		let commentText;
		util.postProcessDoc(this.doc);
		const url = util.parseURL(this.baseURI);
		let infobarSaveDate = this.options.saveDate, removeSavedDate = this.options.removeSavedDate;
		if (this.options.insertSingleFileComment) {
			const firstComment = this.doc.documentElement.firstChild;
			let infobarURL = this.options.saveUrl;
			if (firstComment.nodeType == 8 && (firstComment.textContent.includes(util.COMMENT_HEADER_LEGACY) || firstComment.textContent.includes(util.COMMENT_HEADER))) {
				const info = this.doc.documentElement.firstChild.textContent.split("\n");
				try {
					const [, , url, saveDate] = info;
					const savedURL = url.split("url: ")[1].trim();
					if (testLocalPage(this.options.url) && testURL(savedURL)) {
						infobarURL = savedURL;
						if (saveDate.trimStart().startsWith("saved date: ")) {
							infobarSaveDate = saveDate.split("saved date: ")[1].trim();
						} else {
							removeSavedDate = true;
						}
					}
					firstComment.remove();
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					// ignored
				}
			}
			const infobarContent = (this.options.infobarContent || "").replace(/\\n/g, "\n").replace(/\\t/g, "\t");
			commentText = "\n " + (this.options.useLegacyCommentHeader ? util.COMMENT_HEADER_LEGACY : util.COMMENT_HEADER) +
				" \n url: " + infobarURL +
				(removeSavedDate ? " " : " \n saved date: " + infobarSaveDate) +
				(infobarContent ? " \n info: " + infobarContent : "") + "\n";
			// the infobar template resolves {page-title} and its kind against the captured page, so
			// this text can carry "-->" and close the comment early, turning the rest into markup.
			// A comment cannot escape its own delimiters, so the run is broken with a space
			commentText = commentText.replace(/--(!?)>/g, "--$1 >");
			const commentNode = this.doc.createComment(commentText);
			this.doc.documentElement.insertBefore(commentNode, this.doc.documentElement.firstChild);
		}
		const legacyInfobarElement = this.doc.querySelector("singlefile-infobar");
		if (legacyInfobarElement) {
			legacyInfobarElement.remove();
		}
		const infobarElement = this.doc.querySelector(util.INFOBAR_TAGNAME);
		if (infobarElement) {
			infobarElement.remove();
		}
		if (this.options.includeInfobar) {
			util.appendInfobar(this.doc, { ...this.options, saveDate: removeSavedDate ? undefined : infobarSaveDate });
		}
		if (this.options.insertCanonicalLink && this.options.saveUrl.match(HTTP_URI_PREFIX)) {
			let canonicalLink = this.doc.querySelector("link[rel=canonical]");
			if (!canonicalLink) {
				canonicalLink = this.doc.createElement("link");
				canonicalLink.setAttribute("rel", "canonical");
				this.doc.head.appendChild(canonicalLink);
			}
			if (canonicalLink && !canonicalLink.href) {
				canonicalLink.href = this.options.saveUrl;
			}
		}
		if (this.options.insertMetaCSP) {
			const metaElement = this.doc.createElement("meta");
			metaElement.httpEquiv = "content-security-policy";
			this.processorHelper.setMetaCSP(metaElement, this.options);
			this.doc.head.appendChild(metaElement);
		}
		if (this.options.insertMetaNoIndex) {
			let metaElement = this.doc.querySelector("meta[name=robots][content*=noindex]");
			if (!metaElement) {
				metaElement = this.doc.createElement("meta");
				metaElement.setAttribute("name", "robots");
				metaElement.setAttribute("content", "noindex");
				this.doc.head.appendChild(metaElement);
			}
		}
		const styleElement = this.doc.createElement("style");
		this.doc.querySelectorAll("img[" + BROKEN_IMAGE_ATTRIBUTE_NAME + "]").forEach(imgElement => {
			if (imgElement.getAttribute("src") != EMPTY_RESOURCE) {
				imgElement.removeAttribute(BROKEN_IMAGE_ATTRIBUTE_NAME);
			}
		});
		const emptyImageSelector = "img[src=\"data:,\"]:not([" + BROKEN_IMAGE_ATTRIBUTE_NAME + "]),source[src=\"data:,\"]";
		if (this.doc.querySelector(emptyImageSelector)) {
			styleElement.textContent = emptyImageSelector + "{display:none!important}";
			this.doc.head.appendChild(styleElement);
		}
		let size;
		if (this.options.displayStats) {
			size = util.getContentSize(this.doc.documentElement.outerHTML);
		}
		const collapsedElementCount = collapseRecreatedElements(this.doc);
		const invalidNesting = collapsedElementCount || this.doc.querySelector(`[${util.NESTING_TRACK_ID_ATTRIBUTE_NAME}]`);
		if (invalidNesting) {
			const scriptElement = this.doc.createElement("script");
			scriptElement.textContent = `(${util.getFixInvalidNestingSource()})(document, "${util.NESTING_TRACK_ID_ATTRIBUTE_NAME}");`;
			const embeddedScriptElement = this.embeddedScriptElement;
			this.doc.body.insertBefore(scriptElement, embeddedScriptElement && embeddedScriptElement.parentNode == this.doc.body ? embeddedScriptElement : null);
		}
		let content = util.serialize(this.doc, this.options.compressHTML);
		if (invalidNesting) {
			const closedParagraphs = getClosedParagraphs(this.doc, content);
			if (closedParagraphs.size) {
				content = util.serialize(this.doc, this.options.compressHTML, closedParagraphs);
			}
		}
		if (this.options.displayStats) {
			const contentSize = util.getContentSize(content);
			this.stats.set("processed", "HTML bytes", contentSize);
			this.stats.add("discarded", "HTML bytes", size - contentSize);
		}
		const filename = await util.formatFilename(content, this.doc, this.options);
		const mimeType = util.getMimeType(this.options);
		const matchTitle = this.baseURI.match(/([^/]*)\/?(\.html?.*)$/) || this.baseURI.match(/\/\/([^/]*)\/?$/);
		const additionalData = this.processorHelper.getAdditionalPageData(this.doc, content, this.resources);
		const pageData = Object.assign({
			stats: this.stats.data,
			title: this.options.title || (this.baseURI && matchTitle ? matchTitle[1] : url.hostname ? url.hostname : ""),
			filename,
			mimeType,
			content,
			comment: commentText,
		}, additionalData);
		if (this.options.addProof) {
			pageData.hash = await util.digest("SHA-256", content);
		}
		if (this.options.manifest) {
			pageData.manifest = this.getManifest();
		}
		if (this.options.retrieveLinks) {
			pageData.links = Array.from(new Set(Array.from(this.doc.links).map(linkElement => linkElement.href)));
		}
		return pageData;
	}

	getManifest() {
		const windowId = this.options.windowId || MANIFEST_TOP_WINDOW_ID;
		const manifestData = this.options.manifestData || {};
		const frame = {
			id: windowId,
			parent: windowId.includes(WINDOW_ID_SEPARATOR) ? windowId.substring(0, windowId.lastIndexOf(WINDOW_ID_SEPARATOR)) : null,
			url: this.baseURI
		};
		if (manifestData.lastModified) {
			frame.lastModified = manifestData.lastModified;
		}
		if (manifestData.navigation) {
			frame.navigation = manifestData.navigation;
		}
		frame.resources = this.options.manifestEntries.map(entry => {
			const timing = manifestData.timings && (manifestData.timings[entry.finalUrl] || manifestData.timings[entry.url]);
			return timing ? Object.assign({}, entry, { timing }) : entry;
		});
		const frames = [frame, ...this.frameManifests];
		if (!this.options.rootDocument) {
			return { frames };
		}
		const manifest = {
			subject: { url: this.options.saveUrl, finalUrl: manifestData.url || this.baseURI, title: this.doc.title },
			time: { captureStarted: this.startDate.toISOString(), captureEnded: new Date().toISOString() }
		};
		if (manifestData.timeOrigin) {
			manifest.time.loaded = manifestData.timeOrigin;
		}
		if (manifestData.environment) {
			manifest.environment = manifestData.environment;
		}
		manifest.options = getManifestOptions(this.options);
		manifest.frames = frames;
		return manifest;
	}

	recordResourceURLs(rootElement = this.doc) {
		RESOURCE_URL_ATTRIBUTE_NAMES.forEach(attributeName =>
			rootElement.querySelectorAll("[" + attributeName + "]").forEach(element => this.recordResourceURL(element, attributeName)));
	}

	recordResourceURL(element, attributeName) {
		if (!this.resourceURLs.has(element)) {
			this.resourceURLs.set(element, new Map());
		}
		this.resourceURLs.get(element).set(attributeName, element.getAttribute(attributeName));
	}

	preProcessPage() {
		const hiddenNodeStylesheetContent = getHiddenNodeStylesheetContent();
		this.doc.querySelectorAll("style").forEach(element => {
			if (element.textContent == hiddenNodeStylesheetContent) {
				element.remove();
				this.hiddenNodeStyleRemoved = true;
			}
		});
		this.doc.querySelectorAll("style[" + util.CUSTOM_STYLESHEET_ATTRIBUTE_NAME + "]").forEach(element => element.removeAttribute(util.CUSTOM_STYLESHEET_ATTRIBUTE_NAME));
		this.doc.body.querySelectorAll(":not(svg) title, meta, link[href][rel*=\"icon\"]").forEach(element => {
			if ((this.options.win && element instanceof this.options.win.HTMLElement) || element instanceof globalThis.HTMLElement) {
				this.doc.head.appendChild(element);
			}
		});
		if (this.options.images && !this.options.saveRawPage) {
			this.doc.querySelectorAll("img[" + util.IMAGE_ATTRIBUTE_NAME + "]").forEach(imgElement => {
				const attributeValue = imgElement.getAttribute(util.IMAGE_ATTRIBUTE_NAME);
				if (attributeValue) {
					const imageData = this.options.images[Number(attributeValue)];
					if (imageData) {
						if (imageData.broken) {
							imgElement.setAttribute(BROKEN_IMAGE_ATTRIBUTE_NAME, "");
						}
						if (this.options.removeHiddenElements && (
							(imageData.size && !imageData.size.pxWidth && !imageData.size.pxHeight) ||
							imgElement.getAttribute(util.HIDDEN_CONTENT_ATTRIBUTE_NAME) == "")
						) {
							imgElement.setAttribute("src", util.EMPTY_RESOURCE);
						} else {
							if (imageData.currentSrc) {
								imgElement.dataset.singleFileOriginURL = imgElement.getAttribute("src");
								imgElement.setAttribute("src", imageData.currentSrc);
								if (imageData.sourceSize && this.options.removeAlternativeImages) {
									["width", "height"].forEach(attributeName => {
										if (imageData.sourceSize[attributeName] != null) {
											imgElement.setAttribute(attributeName, imageData.sourceSize[attributeName]);
										}
									});
								}
							}
							if (this.options.loadDeferredContent) {
								if ((!imgElement.getAttribute("src") || imgElement.getAttribute("src") == util.EMPTY_RESOURCE) && imgElement.getAttribute("data-src")) {
									imageData.src = imgElement.dataset.src;
									imgElement.setAttribute("src", imgElement.dataset.src);
									this.recordResourceURL(imgElement, "src");
									imgElement.removeAttribute("data-src");
								}
							}
						}
					}
				}
			});
			if (this.options.loadDeferredContent) {
				this.doc.querySelectorAll("img[data-srcset]").forEach(imgElement => {
					if (!imgElement.getAttribute("srcset") && imgElement.getAttribute("data-srcset")) {
						imgElement.setAttribute("srcset", imgElement.dataset.srcset);
						this.recordResourceURL(imgElement, "srcset");
						imgElement.removeAttribute("data-srcset");
					}
				});
			}
		}
	}

	loadOptionsFromPage() {
		if (!testLocalPage(this.options.url)) {
			this.doc.querySelectorAll(PAGE_OPTIONS_SELECTOR).forEach(element => element.remove());
		}
		const optionsElement = this.doc.body.querySelector(PAGE_OPTIONS_SELECTOR);
		if (optionsElement) {
			const options = parsePageOptions(optionsElement);
			if (options) {
				const { saveDate, visitDate } = this.options;
				Object.keys(PAGE_FILENAME_OPTION_TESTS).filter(name => Object.hasOwn(options, name) && PAGE_FILENAME_OPTION_TESTS[name](options[name])).forEach(name => this.options[name] = options[name]);
				this.options.saveDate = getPageDate(options.saveDate, saveDate);
				this.options.visitDate = getPageDate(options.visitDate, visitDate);
			}
		}
	}

	saveFilenameTemplateData() {
		const pageOptionsElement = this.doc.body.querySelector(PAGE_OPTIONS_SELECTOR);
		const options = pageOptionsElement && parsePageOptions(pageOptionsElement);
		if (options) {
			PAGE_FORMAT_OPTION_NAMES.forEach(name => options[name] = this.options[name]);
			if (this.options.removeSavedDate) {
				delete options.saveDate;
				delete options.visitDate;
			}
			pageOptionsElement.textContent = stringifyPageOptions(options);
		} else {
			const optionsElement = this.doc.createElement("script");
			optionsElement.type = "application/json";
			optionsElement.setAttribute(SCRIPT_OPTIONS, "");
			optionsElement.textContent = stringifyPageOptions({
				saveUrl: this.options.saveUrl,
				saveDate: this.options.removeSavedDate ? undefined : this.options.saveDate.getTime(),
				visitDate: this.options.removeSavedDate ? undefined : (this.options.visitDate || this.options.saveDate).getTime(),
				filenameTemplate: this.options.filenameTemplate,
				filenameReplacedCharacters: this.options.filenameReplacedCharacters,
				filenameReplacementCharacter: this.options.filenameReplacementCharacter,
				filenameReplacementCharacters: this.options.filenameReplacementCharacters,
				filenameMaxLengthUnit: this.options.filenameMaxLengthUnit,
				filenameMaxLength: this.options.filenameMaxLength,
				replaceEmojisInFilename: this.options.replaceEmojisInFilename,
				compressContent: this.options.compressContent,
				selfExtractingArchive: this.options.selfExtractingArchive,
				disableCompression: this.options.disableCompression,
				extractDataFromPage: this.options.extractDataFromPage,
				referrer: this.options.omitReferrerInTemplateData ? undefined : this.options.referrer,
				title: this.options.title,
				info: this.options.info
			});
			if (pageOptionsElement) {
				pageOptionsElement.parentNode.replaceChild(optionsElement, pageOptionsElement);
			} else if (this.doc.body.firstChild) {
				this.doc.body.insertBefore(optionsElement, this.doc.body.firstChild);
			} else {
				this.doc.body.appendChild(optionsElement);
			}
		}
	}

	replaceStyleContents() {
		if (this.options.stylesheets) {
			this.doc.querySelectorAll("style").forEach(styleElement => {
				const attributeValue = styleElement.getAttribute(util.STYLESHEET_ATTRIBUTE_NAME);
				if (attributeValue) {
					const stylesheetContent = this.options.stylesheets[Number(attributeValue)];
					if (stylesheetContent) {
						styleElement.textContent = stylesheetContent;
					}
				}
			});
		}
		if (this.options.adoptedStyleSheets && this.options.adoptedStyleSheets.length) {
			const lastStylesheetElement = appendAdoptedStylesheets(this.doc.documentElement, this.options.adoptedStyleSheets, this.processorHelper);
			if (lastStylesheetElement !== null) {
				const styleElement = this.doc.createElement("style");
				styleElement.textContent = this.options.adoptedStyleSheets.join("\n");
				if (lastStylesheetElement && this.doc.body.contains(lastStylesheetElement)) {
					this.doc.body.appendChild(styleElement);
				} else {
					this.doc.head.appendChild(styleElement);
				}
			}
		}
	}

	selectElements() {
		let selectedElements = [];
		try {
			selectedElements = Array.from(this.doc.body.querySelectorAll(this.options.selectedElementsSelector));
		} catch {
			// ignored
		}
		if (selectedElements.length) {
			selectedElements.forEach(element => {
				markElement(element);
				element.querySelectorAll("*").forEach(markElement);
				let parentElement = element.parentElement;
				while (parentElement) {
					markElement(parentElement);
					parentElement = parentElement.parentElement;
				}
			});
			if (!this.options.selected) {
				this.removeUnselectedElements();
			}
		}

		function markElement(element) {
			element.setAttribute(util.SELECTED_CONTENT_ATTRIBUTE_NAME, "");
		}
	}

	removeUnselectedElements() {
		this.unselectedElementsRemoved = true;
		this.doc.documentElement.removeAttribute(util.SELECTED_CONTENT_ATTRIBUTE_NAME);
		removeUnreferencedSVGElements(this.doc);
		removeUnmarkedElements(this.doc.body);
		this.doc.body.removeAttribute(util.SELECTED_CONTENT_ATTRIBUTE_NAME);
		this.doc.querySelectorAll("[" + util.FLEX_GAP_ATTRIBUTE_NAME + "]").forEach(element => element.removeAttribute(util.FLEX_GAP_ATTRIBUTE_NAME));

		function removeUnmarkedElements(element) {
			let selectedElementFound = false;
			const outOfFlow = element.hasAttribute(util.FLEX_GAP_ATTRIBUTE_NAME);
			const childElements = Array.from(element.childNodes).filter(node => node.nodeType == 1);
			const shadowRootElement = childElements.find(node => isUnmarkedShadowRoot(node));
			const partiallySelected = childElements.some(node => node != shadowRootElement && !isMarked(node));
			const shadowRootSelected = Boolean(shadowRootElement && shadowRootElement.querySelector("[" + util.SELECTED_CONTENT_ATTRIBUTE_NAME + "]"));
			if (shadowRootElement && (partiallySelected || shadowRootSelected)) {
				markAssignedSlots(element, shadowRootElement, childElements, shadowRootSelected);
			}
			Array.from(element.childNodes).forEach(node => {
				if (node.nodeType == 1) {
					const isSelectedElement = isMarked(node);
					selectedElementFound = selectedElementFound || isSelectedElement;
					if (node == shadowRootElement) {
						if (partiallySelected || shadowRootSelected) {
							removeUnmarkedElements(node);
						}
					} else if (isSelectedElement) {
						node.removeAttribute(util.SELECTED_CONTENT_ATTRIBUTE_NAME);
						removeUnmarkedElements(node);
					} else if (selectedElementFound) {
						removeNode(node, outOfFlow);
					} else {
						hideNode(node, outOfFlow);
					}
				}
			});
		}

		function removeUnreferencedSVGElements(doc) {
			const unusedElements = new Set();
			const unusedElementIds = new Map();
			doc.body.querySelectorAll("svg").forEach(svgElement => {
				if (svgElement.namespaceURI == SVG_NAMESPACE_URI && !isMarked(svgElement) && !svgElement.closest("template") && !svgElement.parentElement.closest("svg") &&
					!svgElement.querySelector("[" + util.SELECTED_CONTENT_ATTRIBUTE_NAME + "]") && !svgElement.querySelector(SVG_KEPT_CONTENT_SELECTOR)) {
					unusedElements.add(svgElement);
					[svgElement, ...svgElement.querySelectorAll("[id]")].forEach(element => {
						const id = element.getAttribute("id");
						if (id) {
							unusedElementIds.set(id, (unusedElementIds.get(id) || []).concat(svgElement));
						}
					});
				}
			});
			if (unusedElements.size) {
				const references = [];
				if (unusedElementIds.size) {
					doc.querySelectorAll("*").forEach(element => getReferencedIds(element).forEach(id => {
						if (unusedElementIds.has(id)) {
							references.push({ element, id });
						}
					}));
				}
				if (unusedElementIds.size) {
					doc.querySelectorAll("style").forEach(styleElement => getURLFragmentIds(styleElement.textContent).forEach(id => {
						if (unusedElementIds.has(id)) {
							unusedElementIds.get(id).forEach(svgElement => unusedElements.delete(svgElement));
						}
					}));
				}
				let elementFound;
				do {
					elementFound = false;
					references.forEach(({ element, id }) => {
						if (testReferenceUsed(element)) {
							unusedElementIds.get(id).forEach(svgElement => elementFound = unusedElements.delete(svgElement) || elementFound);
						}
					});
				} while (elementFound);
				unusedElements.forEach(svgElement => svgElement.remove());
			}

			function testReferenceUsed(element) {
				let used = isMarked(element);
				if (!used) {
					let svgElement = element.closest("svg");
					used = Boolean(svgElement);
					while (svgElement && used) {
						used = !unusedElements.has(svgElement);
						svgElement = svgElement.parentElement && svgElement.parentElement.closest("svg");
					}
				}
				return used;
			}
		}

		function getReferencedIds(element) {
			const ids = [];
			getAttributes(element).forEach(({ name, value }) => {
				if (SVG_REFERENCE_ATTRIBUTE_NAMES.includes(name)) {
					ids.push(...getFragmentIds(value));
				} else if (ID_LIST_ATTRIBUTE_NAMES.includes(name)) {
					ids.push(...value.split(/\s+/));
				} else {
					ids.push(...getURLFragmentIds(value));
				}
			});
			return ids;
		}

		function isMarked(element) {
			return element.getAttribute(util.SELECTED_CONTENT_ATTRIBUTE_NAME) == "";
		}

		function isUnmarkedShadowRoot(element) {
			return element.tagName.toUpperCase() == "TEMPLATE" && element.hasAttribute(SHADOWROOT_ATTRIBUTE_NAME) && !isMarked(element);
		}

		function markAssignedSlots(hostElement, shadowRootElement, childElements, shadowRootSelected) {
			const slotNames = new Set(childElements.filter(isMarked).map(childElement => childElement.getAttribute("slot") || ""));
			if (!shadowRootSelected && Array.from(hostElement.childNodes).some(node => node.nodeType == 3 && node.textContent.trim())) {
				slotNames.add("");
			}
			shadowRootElement.querySelectorAll("slot").forEach(slotElement => {
				if (slotElement.closest(SHADOWROOT_SELECTOR) == shadowRootElement && slotNames.has(slotElement.getAttribute("name") || "")) {
					let element = slotElement;
					while (element && element != shadowRootElement) {
						if (element != slotElement && !isMarked(element)) {
							Array.from(element.childNodes).forEach(node => {
								if (node.nodeType == 3 && node.textContent.trim()) {
									node.remove();
								}
							});
						}
						element.setAttribute(util.SELECTED_CONTENT_ATTRIBUTE_NAME, "");
						element = element.parentElement;
					}
				}
			});
		}

		function removeNode(node, outOfFlow) {
			if ((node.nodeType != 1 || !node.querySelector("svg,style,link")) && canHideNode(node)) {
				node.remove();
			} else {
				hideNode(node, outOfFlow);
			}
		}

		function hideNode(node, outOfFlow) {
			const tagName = node.tagName.toUpperCase();
			if (tagName == "SVG") {
				setHiddenNodeStyle(node, HIDDEN_NODE_STYLE.concat(HIDDEN_SVG_NODE_STYLE));
				setOutOfFlowStyle(node, outOfFlow);
			} else if (canHideNode(node)) {
				if (tagName == "BR" || tagName == "WBR") {
					node.style.setProperty("display", "none", "important");
				} else {
					setHiddenNodeStyle(node);
					setOutOfFlowStyle(node, outOfFlow);
				}
				node.removeAttribute("src");
				node.removeAttribute("srcset");
				node.removeAttribute("srcdoc");
				Array.from(node.childNodes).forEach(childNode => {
					if (childNode.nodeType == 1) {
						removeNode(childNode);
					} else {
						childNode.remove();
					}
				});
			}
		}

		function setHiddenNodeStyle(node, style = HIDDEN_NODE_STYLE) {
			if (node.closest("template") || REGEXP_IMPORTANT_PRIORITY.test(node.getAttribute("style") || "")) {
				style.forEach(([propertyName, value]) => getStyle(node).setProperty(propertyName, value, "important"));
			} else {
				node.classList.add(HIDDEN_NODE_CLASS_NAME);
			}
		}

		function setOutOfFlowStyle(node, outOfFlow) {
			if (outOfFlow) {
				getStyle(node).setProperty("position", "absolute", "important");
			}
		}

		function canHideNode(node) {
			if (node.nodeType == 1) {
				const tagName = node.tagName && node.tagName.toUpperCase();
				return tagName != "SVG" && tagName != "STYLE" && tagName != "LINK";
			}
		}
	}

	insertVideoPosters() {
		if (this.options.posters) {
			this.doc.querySelectorAll("video, video > source").forEach(element => {
				let videoElement;
				if (element.tagName.toUpperCase() == "VIDEO") {
					videoElement = element;
				} else {
					videoElement = element.parentElement;
				}
				const attributeValue = element.getAttribute(util.POSTER_ATTRIBUTE_NAME);
				if (attributeValue) {
					const posterURL = this.options.posters[Number(attributeValue)];
					if (!videoElement.getAttribute("poster") && posterURL && posterURL != EMPTY_RESOURCE) {
						videoElement.setAttribute("poster", this.registerGeneratedDataURI(posterURL));
					}
				}
			});
		}
	}

	insertVideoLinks() {
		const LINK_ICON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABAAgMAAADXB5lNAAABhmlDQ1BJQ0MgcHJvZmlsZQAAKJF9kj1Iw0AYht+mSkUrDnYQcchQnSyIijqWKhbBQmkrtOpgcukfNGlIUlwcBdeCgz+LVQcXZ10dXAVB8AfEydFJ0UVK/C4ptIjx4LiH9+59+e67A4RGhalm1wSgapaRisfEbG5VDLyiDwEAvZiVmKkn0osZeI6ve/j4ehfhWd7n/hz9St5kgE8kjjLdsIg3iGc2LZ3zPnGIlSSF+Jx43KACiR+5Lrv8xrnosMAzQ0YmNU8cIhaLHSx3MCsZKvE0cVhRNcoXsi4rnLc4q5Uaa9XJbxjMaytprtMcQRxLSCAJETJqKKMCCxFaNVJMpGg/5uEfdvxJcsnkKoORYwFVqJAcP/gb/O6tWZiadJOCMaD7xbY/RoHALtCs2/b3sW03TwD/M3Cltf3VBjD3SXq9rYWPgIFt4OK6rcl7wOUOMPSkS4bkSH6aQqEAvJ/RM+WAwVv6EGtu31r7OH0AMtSr5Rvg4BAYK1L2use9ezr79u+ZVv9+AFlNcp0UUpiqAAAACXBIWXMAAC4jAAAuIwF4pT92AAAAB3RJTUUH5AsHAB8H+DhhoQAAABl0RVh0Q29tbWVudABDcmVhdGVkIHdpdGggR0lNUFeBDhcAAAAJUExURQAAAICHi4qKioTuJAkAAAABdFJOUwBA5thmAAAAAWJLR0QCZgt8ZAAAAJJJREFUOI3t070NRCEMA2CnYAOyDyPwpHj/Va7hJ3FzV7zy3ET5JIwoAF6Jk4wzAJAkzxAYG9YRTgB+24wBgKmfrGAKTcEfAY4KRlRoIeBTgKOCERVaCPgU4Khge2GqKOBTgKOCERVaAEC/4PNcnyoSWHpjqkhwKxbcig0Q6AorXYF/+A6eIYD1lVbwG/jdA6/kA2THRAURVubcAAAAAElFTkSuQmCC";
		const ICON_SIZE = util.VIDEO_LINK_SIZE;
		this.doc.querySelectorAll("video").forEach(videoElement => {
			const attributeValue = videoElement.getAttribute(util.VIDEO_ATTRIBUTE_NAME);
			if (attributeValue) {
				const videoData = this.options.videos[Number(attributeValue)];
				const src = (videoData && videoData.src) || videoElement.src;
				if (src && REGEXP_VIDEO_LINK_URL.test(src)) {
					const linkElement = this.doc.createElement("a");
					const imgElement = this.doc.createElement("img");
					const containerElement = videoElement.closest("a") ? this.doc.createElement("object") : linkElement;
					const linkOffset = (videoData && videoData.linkOffset) || { top: 0, left: 0 };
					linkElement.href = src;
					linkElement.target = "_blank";
					containerElement.style.setProperty("z-index", 2147483647, "important");
					containerElement.style.setProperty("position", "absolute", "important");
					const marginTop = linkOffset.top + 8;
					const marginLeft = linkOffset.left + 8;
					containerElement.style.setProperty("margin", marginTop + "px " + -marginLeft + "px " + -marginTop + "px " + marginLeft + "px", "important");
					if (videoData && videoData.blockLevel) {
						containerElement.style.setProperty("display", "block", "important");
					}
					if (containerElement != linkElement) {
						linkElement.style.setProperty("display", "block", "important");
						containerElement.appendChild(linkElement);
					}
					[containerElement, linkElement, imgElement].forEach(element => {
						element.style.setProperty("width", ICON_SIZE, "important");
						element.style.setProperty("height", ICON_SIZE, "important");
						element.style.setProperty("min-width", ICON_SIZE, "important");
						element.style.setProperty("min-height", ICON_SIZE, "important");
						element.style.setProperty("max-width", ICON_SIZE, "important");
						element.style.setProperty("max-height", ICON_SIZE, "important");
					});
					imgElement.src = this.registerGeneratedDataURI(LINK_ICON);
					linkElement.appendChild(imgElement);
					videoElement.insertAdjacentElement("beforebegin", containerElement);
				}
			}
		});
	}

	insertHiddenNodeStyle() {
		if ((this.unselectedElementsRemoved || this.hiddenNodeStyleRemoved) && this.doc.head && this.doc.querySelector("." + HIDDEN_NODE_CLASS_NAME)) {
			const styleElement = this.doc.createElement("style");
			styleElement.textContent = getHiddenNodeStylesheetContent();
			this.doc.head.insertBefore(styleElement, this.doc.head.firstChild);
		}
	}

	removeEmptyMediaSources() {
		this.doc.querySelectorAll("video > source:not([src]), audio > source:not([src])").forEach(element => {
			if (!element.hasAttribute("data-sf-original-src")) {
				element.remove();
			}
		});
	}

	removeEmptyMediaAutoplay() {
		this.doc.querySelectorAll("video[autoplay], audio[autoplay]").forEach(element => {
			const sourceElements = Array.from(element.querySelectorAll("source"));
			if (!hasSource(element) && !sourceElements.some(hasSource)) {
				element.removeAttribute("autoplay");
			}
		});

		function hasSource(element) {
			const src = element.getAttribute("src");
			return Boolean(src) && src != util.EMPTY_RESOURCE;
		}
	}

	removeFrames() {
		const frameElements = this.doc.querySelectorAll("iframe, frame, object[type=\"text/html\"][data]");
		this.stats.set("discarded", "frames", frameElements.length);
		this.stats.set("processed", "frames", frameElements.length);
		this.doc.querySelectorAll("iframe, frame, object[type=\"text/html\"][data]").forEach(element => element.remove());
	}

	removeEmbedScripts() {
		const scriptElements = [];
		getRoots(this.doc).forEach(root => {
			root.querySelectorAll("*").forEach(element => {
				if (testEventAnimation(element)) {
					element.remove();
				} else {
					removeScriptAttributes(element);
				}
			});
			if (root != this.doc) {
				root.querySelectorAll("noscript").forEach(element => element.remove());
				root.querySelectorAll(TEMPLATE_FRAMES_SELECTOR).forEach(element => {
					element.removeAttribute("srcdoc");
					FRAME_CONTENT_ATTRIBUTE_NAMES.filter(attributeName => isDataURL((element.getAttribute(attributeName) || "").trim().toLowerCase())).forEach(attributeName => element.removeAttribute(attributeName));
				});
			}
			root.querySelectorAll("script:not([type=\"application/ld+json\"])").forEach(element => {
				if (!element.matches(PAGE_OPTIONS_SELECTOR) && !testDisplayedDataBlock(element)) {
					scriptElements.push(element);
				}
				element.removeAttribute(util.DISPLAYED_SCRIPT_ATTRIBUTE_NAME);
			});
		});
		this.stats.set("discarded", "scripts", scriptElements.length);
		this.stats.set("processed", "scripts", scriptElements.length);
		scriptElements.forEach(element => removeElement(element));
	}

	removeDiscardedResources() {
		this.doc.querySelectorAll("." + util.SINGLE_FILE_UI_ELEMENT_CLASS).forEach(element => element.remove());
		if (this.options.removeNoScriptTags === false) {
			const noscriptPlaceholders = new Map();
			this.doc.querySelectorAll("noscript").forEach(noscriptElement => {
				const placeholderElement = this.doc.createElement("div");
				placeholderElement.innerHTML = noscriptElement.dataset[util.NO_SCRIPT_PROPERTY_NAME];
				noscriptElement.replaceWith(placeholderElement);
				noscriptPlaceholders.set(placeholderElement, noscriptElement);
			});
			noscriptPlaceholders.forEach((noscriptElement, placeholderElement) => {
				noscriptElement.dataset[util.NO_SCRIPT_PROPERTY_NAME] = placeholderElement.innerHTML;
				placeholderElement.replaceWith(noscriptElement);
			});
		} else {
			this.doc.querySelectorAll("noscript").forEach(element => removeElement(element));
		}
		this.doc.querySelectorAll("meta[http-equiv=refresh], meta[disabled-http-equiv]").forEach(element => element.remove());
		this.doc.querySelectorAll("meta[http-equiv=\"content-security-policy\"]").forEach(element => element.remove());
		const objectElements = Array.from(this.doc.querySelectorAll(DISCARDED_OBJECTS_SELECTOR)).filter(element => this.options.blockImages || !testEmbeddedImageElement(element)).reverse();
		this.stats.set("discarded", "objects", objectElements.length);
		this.stats.set("processed", "objects", objectElements.length);
		objectElements.forEach(element => {
			if (!displayObjectFallback(element)) {
				element.remove();
			}
		});
		const replacedAttributeValue = this.doc.querySelectorAll("link[rel~=preconnect], link[rel~=prerender], link[rel~=dns-prefetch], link[rel~=preload], link[rel~=manifest], link[rel~=prefetch], link[rel~=modulepreload]");
		replacedAttributeValue.forEach(element => {
			const relValue = element
				.getAttribute("rel")
				.replace(/(preconnect|prerender|dns-prefetch|preload|prefetch|manifest|modulepreload)/g, "")
				.trim();
			if (relValue.length) {
				element.setAttribute("rel", relValue);
			} else {
				removeElement(element);
			}
		});
		this.removeUnappliedStylesheets();
		this.doc.querySelectorAll("link[rel*=stylesheet]:not([href]),link[rel*=stylesheet][href=\"\"]").forEach(element => element.remove());
		if (this.options.removeHiddenElements) {
			this.doc.querySelectorAll("input[type=hidden]").forEach(element => removeElement(element));
		}
		if (this.options.removedElementsSelector) {
			try {
				this.doc.querySelectorAll(this.options.removedElementsSelector).forEach(element => element.remove());
			} catch {
				// ignored
			}
		}
		if (!this.options.saveFavicon) {
			this.doc.querySelectorAll("link[rel*=\"icon\"]").forEach(element => element.remove());
		}
		this.doc.querySelectorAll("a[ping], area[ping]").forEach(element => element.removeAttribute("ping"));
		this.doc.querySelectorAll("a[attributionsrc], img[attributionsrc], script[attributionsrc]").forEach(element => element.removeAttribute("attributionsrc"));
		this.doc.querySelectorAll("link[rel=import][href]").forEach(element => element.remove());
		this.doc.querySelectorAll("link[rel=compression-dictionary]").forEach(element => element.remove());
	}

	replaceInvalidElements() {
		this.doc.querySelectorAll("template[" + util.INVALID_ELEMENT_ATTRIBUTE_NAME + "]").forEach(templateElement => {
			const placeHolderElement = this.doc.createElement("span");
			if (templateElement.content) {
				const originalElement = templateElement.content.firstChild;
				if (originalElement) {
					if (originalElement.hasAttributes()) {
						getAttributes(originalElement).forEach(attribute => {
							try {
								placeHolderElement.setAttribute(attribute.name, attribute.value);
								// eslint-disable-next-line no-unused-vars
							} catch (error) {
								// ignored
							}
						});
					}
					originalElement.childNodes.forEach(childNode => placeHolderElement.appendChild(childNode.cloneNode(true)));
				}
				try {
					templateElement.replaceWith(placeHolderElement);
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					if (originalElement) {
						templateElement.replaceWith(originalElement);
					} else {
						templateElement.remove();
					}
				}
			}
		});
	}

	resetCharsetMeta() {
		let charset;
		this.doc.querySelectorAll("meta[charset], meta[http-equiv=\"content-type\"]").forEach(element => {
			const charsetDeclaration = (element.getAttribute("content") || "").split(";")[1];
			if (!charset) {
				charset = element.getAttribute("charset") || (charsetDeclaration && charsetDeclaration.split("=")[1]);
				if (charset) {
					this.charset = charset.trim().toLowerCase();
				}
			}
			element.remove();
		});
		const metaElement = this.doc.createElement("meta");
		metaElement.setAttribute("charset", UTF8_CHARSET);
		if (this.doc.head.firstChild) {
			this.doc.head.insertBefore(metaElement, this.doc.head.firstChild);
		} else {
			this.doc.head.appendChild(metaElement);
		}
	}

	resetReferrerMeta() {
		const metaElement = this.doc.createElement("meta");
		metaElement.setAttribute("name", "referrer");
		metaElement.setAttribute("content", "no-referrer");
		const referrerElements = Array.from(this.doc.querySelectorAll("meta[name=referrer]"));
		const headReferrerElement = referrerElements.find(element => element.parentElement == this.doc.head);
		if (headReferrerElement) {
			headReferrerElement.replaceWith(metaElement);
		} else {
			this.doc.head.appendChild(metaElement);
		}
		referrerElements.forEach(element => element.remove());
	}

	removeUnappliedStylesheets() {
		const stylesheetElements = Array.from(this.doc.querySelectorAll(STYLESHEET_ELEMENTS_SELECTOR));
		const testAlternate = element => element.localName == "link" && REGEXP_ALTERNATE_REL.test(element.getAttribute("rel"));
		const titledElements = stylesheetElements.filter(element => element.getAttribute("title"));
		stylesheetElements.filter(element => testAlternate(element) && !element.getAttribute("title")).forEach(element => removeElement(element));
		if (!titledElements.some(element => element.hasAttribute(util.DISABLED_STYLESHEET_ATTRIBUTE_NAME)) && !this.doc.querySelector(DISABLED_TITLED_STYLESHEET_SELECTOR)) {
			let preferredTitle;
			this.doc.querySelectorAll("meta[http-equiv][content]").forEach(metaElement => {
				if (metaElement.getAttribute("http-equiv").toLowerCase() == DEFAULT_STYLE_PRAGMA && metaElement.getAttribute("content")) {
					preferredTitle = metaElement.getAttribute("content");
				}
			});
			if (preferredTitle === undefined) {
				const preferredElement = titledElements.find(element => !testAlternate(element));
				if (preferredElement) {
					preferredTitle = preferredElement.getAttribute("title");
				}
			}
			titledElements.filter(element => element.getAttribute("title") != preferredTitle).forEach(element => removeElement(element));
		}
		titledElements.forEach(element => {
			element.removeAttribute("title");
			if (testAlternate(element)) {
				element.setAttribute("rel", element.getAttribute("rel").replace(REGEXP_ALTERNATE_REL, " ").trim());
			}
		});
	}

	setInputValues() {
		if (!this.options.saveRawPage) {
			this.doc.querySelectorAll("input, textarea").forEach(input => {
				const value = input.getAttribute(util.INPUT_VALUE_ATTRIBUTE_NAME);
				if (value != null) {
					if (input.tagName.toUpperCase() == "TEXTAREA") {
						input.textContent = value;
					} else {
						input.setAttribute("value", value);
					}
				} else {
					input.removeAttribute("value");
				}
			});
			this.doc.querySelectorAll("input[type=radio], input[type=checkbox]").forEach(input => {
				const value = input.getAttribute(util.INPUT_CHECKED_ATTRIBUTE_NAME);
				if (value == "true") {
					if (!input.hasAttribute("checked")) {
						input.setAttribute("checked", "");
					}
				} else {
					input.removeAttribute("checked");
				}
			});
			this.doc.querySelectorAll("select").forEach(select => {
				select.querySelectorAll("option").forEach(option => {
					const selected = option.getAttribute(util.INPUT_VALUE_ATTRIBUTE_NAME) != null;
					if (selected) {
						if (!option.hasAttribute("selected")) {
							option.setAttribute("selected", "");
						}
					} else {
						option.removeAttribute("selected");
					}
				});
			});
		}
	}

	moveStylesInHead() {
		this.doc.querySelectorAll("style").forEach(stylesheet => {
			if (stylesheet.getAttribute(util.STYLE_ATTRIBUTE_NAME) == "") {
				if (testSiblingPositionKept(stylesheet)) {
					stylesheet.before(createPlaceholderElement(stylesheet));
				}
				this.doc.head.appendChild(stylesheet);
			}
		});
	}

	saveFavicon() {
		let faviconElement = this.doc.querySelector("link[href][rel=\"shortcut icon\"]");
		if (!faviconElement) {
			faviconElement = this.doc.querySelector("link[href][rel=\"icon\"]");
		}
		if (!faviconElement) {
			faviconElement = this.doc.createElement("link");
			faviconElement.setAttribute("type", "image/x-icon");
			faviconElement.setAttribute("rel", "shortcut icon");
			faviconElement.setAttribute("href", "/favicon.ico");
		}
		this.doc.head.appendChild(faviconElement);
	}

	saveScrollPosition() {
		const { x, y } = this.options.scrollPosition || {};
		if (this.options.scrolling == "no" && Number.isFinite(x) && Number.isFinite(y) && (x || y)) {
			const scriptElement = this.doc.createElement("script");
			scriptElement.textContent = "document.currentScript.remove();addEventListener(\"load\",()=>scrollTo(" + x + "," + y + "))";
			this.doc.body.appendChild(scriptElement);
		}
	}

	replaceCanvasElements() {
		if (this.options.canvases) {
			let discardedCount = 0;
			this.doc.querySelectorAll("canvas").forEach(canvasElement => {
				const attributeValue = canvasElement.getAttribute(util.CANVAS_ATTRIBUTE_NAME);
				if (attributeValue) {
					const canvasData = this.options.canvases[Number(attributeValue)];
					if (canvasData) {
						if (canvasData.dataURI) {
							const backgroundStyle = {};
							if (canvasData.backgroundColor) {
								backgroundStyle["background-color"] = canvasData.backgroundColor;
							}
							this.processorHelper.setBackgroundImage(canvasElement, "url(" + this.registerGeneratedDataURI(canvasData.dataURI) + ")", backgroundStyle);
							this.stats.add("processed", "canvas", 1);
						} else if (!canvasData.blank) {
							discardedCount++;
							this.stats.add("discarded", "canvas", 1);
						}
					}
				}
			});
			if (discardedCount) {
				warn(TAINTED_CANVAS_WARNING_MESSAGE, discardedCount);
			}
		}
	}

	insertFonts() {
		if (this.options.fonts && this.options.fonts.length) {
			let firstStylesheet = this.doc.querySelector("style, link[rel=stylesheet]"), previousStyleElement;
			this.options.fonts.forEach(fontData => {
				if (fontData["font-family"] && fontData.src) {
					let stylesheetContent = "@font-face{";
					let stylesContent = "";
					Object.keys(fontData).forEach(fontStyle => {
						if (stylesContent) {
							stylesContent += ";";
						}
						stylesContent += fontStyle + ":" + fontData[fontStyle];
					});
					stylesheetContent += stylesContent + "}";
					const styleElement = this.doc.createElement("style");
					styleElement.textContent = stylesheetContent;
					if (previousStyleElement) {
						previousStyleElement.insertAdjacentElement("afterend", styleElement);
					} else if (firstStylesheet) {
						firstStylesheet.parentElement.insertBefore(styleElement, firstStylesheet);
					} else {
						this.doc.head.appendChild(styleElement);
					}
					previousStyleElement = styleElement;
				}
			});
		}
	}

	removeHiddenElements() {
		const hiddenElements = this.doc.querySelectorAll("[" + util.HIDDEN_CONTENT_ATTRIBUTE_NAME + "]");
		const removedElements = this.doc.querySelectorAll("[" + util.REMOVED_CONTENT_ATTRIBUTE_NAME + "]");
		this.stats.set("discarded", "hidden elements", removedElements.length);
		this.stats.set("processed", "hidden elements", removedElements.length);
		const classedElements = Array.from(hiddenElements).filter(element => {
			const style = getStyle(element);
			if (style.getPropertyValue("display") == "none") {
				return false;
			} else if (style.getPropertyPriority("display") == "important") {
				style.setProperty("display", "none", "important");
				return false;
			} else {
				return !testHiddenByMarkup(element) && !(element.parentElement && element.parentElement.closest("[" + util.HIDDEN_CONTENT_ATTRIBUTE_NAME + "]"));
			}
		});
		if (classedElements.length) {
			const stylesheetContent = "." + HIDDEN_ELEMENT_CLASS_NAME + "{display:none!important}";
			let foundStylesheet = false;
			this.doc.querySelectorAll("style").forEach(styleElement => {
				if (styleElement.textContent == stylesheetContent) {
					foundStylesheet = true;
				}
			});
			if (!foundStylesheet) {
				const styleElement = this.doc.createElement("style");
				styleElement.textContent = stylesheetContent;
				this.doc.head.appendChild(styleElement);
			}
			classedElements.forEach(element => element.classList.add(HIDDEN_ELEMENT_CLASS_NAME));
		}
		this.hiddenContents = [];
		removedElements.forEach(element => {
			if (element.parentNode && !(element.parentElement && element.parentElement.closest("[" + util.REMOVED_CONTENT_ATTRIBUTE_NAME + "]"))) {
				const placeholderNode = this.doc.createComment("");
				element.replaceWith(placeholderNode);
				this.hiddenContents.push({ element, placeholderNode });
			}
		});
	}

	restoreHiddenElementsContent() {
		if (this.hiddenContents && this.hiddenContents.length) {
			let contentTested = false;
			this.stylesheets.forEach(stylesheetInfo => {
				contentTested = contentTested || Boolean(stylesheetInfo.stylesheet && cssTree.find(stylesheetInfo.stylesheet, testRelationalPseudoClass));
			});
			this.hiddenContents.forEach(({ element, placeholderNode }) => {
				if (contentTested) {
					cleanHiddenContent(element);
					placeholderNode.replaceWith(element);
				} else {
					placeholderNode.remove();
				}
			});
		}
		this.hiddenContents = null;
	}

	removeUnusedSymbols() {
		if (this.options.blockScripts) {
			const unusedSymbols = new Map();
			this.doc.querySelectorAll("symbol").forEach(symbolElement => {
				if (symbolElement.namespaceURI == SVG_NAMESPACE_URI && !symbolElement.querySelector("[id]")) {
					const id = symbolElement.getAttribute("id") || "";
					unusedSymbols.set(id, (unusedSymbols.get(id) || []).concat(symbolElement));
				}
			});
			if (unusedSymbols.size) {
				const references = [];
				this.doc.querySelectorAll("*").forEach(element => {
					[element.getAttribute("href"), element.getAttribute("xlink:href")].forEach(href => {
						if (href) {
							getFragmentIds(href).forEach(fragment => references.push({ element, fragment }));
						}
					});
				});
				let symbolFound;
				do {
					symbolFound = false;
					references.forEach(({ element, fragment }) => {
						if (fragment && unusedSymbols.has(fragment) && !testUnusedSymbolDescendant(element)) {
							unusedSymbols.delete(fragment);
							symbolFound = true;
						}
					});
				} while (symbolFound);
				unusedSymbols.forEach(symbolElements => symbolElements.forEach(symbolElement => symbolElement.remove()));
			}

			function testUnusedSymbolDescendant(element) {
				let symbolElement = element.parentElement && element.parentElement.closest("symbol");
				while (symbolElement) {
					const symbolElements = unusedSymbols.get(symbolElement.getAttribute("id") || "");
					if (symbolElements && symbolElements.includes(symbolElement)) {
						return true;
					}
					symbolElement = symbolElement.parentElement && symbolElement.parentElement.closest("symbol");
				}
				return false;
			}
		}
	}

	resolveHrefs() {
		if (this.options.resolveLinks === undefined || this.options.resolveLinks) {
			this.doc.querySelectorAll("a[href], area[href]").forEach(element => {
				const href = element.getAttribute("href").trim();
				if (!testIgnoredPath(href)) {
					let resolvedURL;
					try {
						resolvedURL = util.resolveURL(href, this.options.baseURI || this.options.url);
						// eslint-disable-next-line no-unused-vars
					} catch (error) {
						// ignored
					}
					if (resolvedURL) {
						const url = normalizeURL(this.options.url);
						if (resolvedURL.startsWith(url + "#") && !resolvedURL.startsWith(url + "#!") && !this.options.resolveFragmentIdentifierURLs) {
							resolvedURL = resolvedURL.substring(url.length);
						}
						try {
							element.setAttribute("href", resolvedURL);
							// eslint-disable-next-line no-unused-vars
						} catch (error) {
							// ignored
						}
					}
				}
			});
		}
		this.doc.querySelectorAll("link[href]").forEach(element => {
			const href = element.getAttribute("href").trim();
			if (element.rel.includes("stylesheet") && this.options.saveOriginalURLs && !isDataURL(href)) {
				element.setAttribute("data-sf-original-href", href);
			}
			if (!testIgnoredPath(href)) {
				let resolvedURL;
				try {
					resolvedURL = util.resolveURL(href, this.options.baseURI || this.options.url);
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					// ignored
				}
				if (resolvedURL) {
					try {
						element.setAttribute("href", resolvedURL);
						// eslint-disable-next-line no-unused-vars
					} catch (error) {
						// ignored
					}
				}
			}
		});
	}

	async insertMissingVideoPosters() {
		await Promise.all(Array.from(this.doc.querySelectorAll("video[src], video > source[src]")).map(async element => {
			let videoElement;
			if (element.tagName.toUpperCase() == "VIDEO") {
				videoElement = element;
			} else {
				videoElement = element.parentElement;
			}
			if (!videoElement.poster || videoElement.poster == EMPTY_RESOURCE) {
				const attributeValue = videoElement.getAttribute(util.VIDEO_ATTRIBUTE_NAME);
				if (attributeValue) {
					const videoData = this.options.videos[Number(attributeValue)];
					const src = videoData && videoData.size && (videoData.src || videoElement.src);
					if (src) {
						const blankPosterURI = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='" +
							(videoData.size.videoWidth || videoData.size.pxWidth) + "' height='" +
							(videoData.size.videoHeight || videoData.size.pxHeight) + "'%3E%3C/svg%3E";
						const liveDoc = this.options.doc || (this.options.win && this.options.win.document);
						if (!liveDoc) {
							videoElement.poster = this.registerGeneratedDataURI(blankPosterURI);
							return;
						}
						const temporaryVideoElement = this.doc.createElement("video");
						temporaryVideoElement.src = src;
						temporaryVideoElement.style.setProperty("width", videoData.size.pxWidth + "px", "important");
						temporaryVideoElement.style.setProperty("height", videoData.size.pxHeight + "px", "important");
						temporaryVideoElement.style.setProperty("display", "none", "important");
						temporaryVideoElement.crossOrigin = "anonymous";
						const canvasElement = this.doc.createElement("canvas");
						const context = canvasElement.getContext("2d");
						liveDoc.body.appendChild(temporaryVideoElement);
						return new Promise(resolve => {
							temporaryVideoElement.currentTime = videoData.currentTime;
							temporaryVideoElement.oncanplay = () => {
								canvasElement.width = temporaryVideoElement.videoWidth || videoData.size.videoWidth;
								canvasElement.height = temporaryVideoElement.videoHeight || videoData.size.videoHeight;
								context.drawImage(temporaryVideoElement, 0, 0, canvasElement.width, canvasElement.height);
								try {
									videoElement.poster = this.registerGeneratedDataURI(util.getPosterDataURI(canvasElement) || blankPosterURI);
									// eslint-disable-next-line no-unused-vars
								} catch (error) {
									videoElement.poster = this.registerGeneratedDataURI(blankPosterURI);
									// ignored
								}
								temporaryVideoElement.remove();
								resolve();
							};
							temporaryVideoElement.onerror = () => {
								videoElement.poster = this.registerGeneratedDataURI(blankPosterURI);
								temporaryVideoElement.remove();
								resolve();
							};
						});
					}
				}
			}
		}));
	}

	removeLinkQueryStrings() {
		this.doc.querySelectorAll("a[href*=\"?\"], area[href*=\"?\"]").forEach(element => {
			const href = element.getAttribute("href").trim();
			const scheme = href.match(/^([a-z][a-z0-9+.-]*):/i);
			if (!scheme || HTTP_SCHEMES.includes(scheme[1].toLowerCase())) {
				const fragmentIndex = href.indexOf("#");
				const url = fragmentIndex == -1 ? href : href.substring(0, fragmentIndex);
				const fragment = fragmentIndex == -1 ? "" : href.substring(fragmentIndex);
				element.setAttribute("href", url.replace(/\?.*/, "") + fragment);
			}
		});
	}

	resolveStyleAttributeURLs() {
		this.doc.querySelectorAll("[style]").forEach(element => {
			if (this.options.blockStylesheets) {
				element.removeAttribute("style");
			} else {
				const styleContent = element.getAttribute("style");
				const declarationList = parseStyleAttribute(styleContent);
				this.processorHelper.resolveStylesheetURLs(declarationList, this.baseURI, this.workStyleElement);
				this.styles.set(element, declarationList);
			}
		});
	}

	async resolveStylesheetsURLs() {
		const styleElementGroups = new Map();
		this.doc.querySelectorAll("[" + util.DISABLED_STYLESHEET_ATTRIBUTE_NAME + "]").forEach(element => removeElement(element));
		this.options.inlineStylesheets = new Map();
		this.options.inlineStylesheetsRefs = new Map();
		Array.from(this.doc.querySelectorAll("style")).filter(element => this.processorHelper.testStylesheetElement(element)).forEach(styleElement => {
			const content = styleElement.textContent;
			if (content) {
				const shadowRootElement = styleElement.closest(SHADOWROOT_SELECTOR);
				const hostElement = shadowRootElement && shadowRootElement.parentElement;
				const groupKey = (hostElement ? hostElement.localName : "") + STYLESHEET_GROUP_KEY_SEPARATOR + (this.options.applyPrintStylesheets ? styleElement.getAttribute("media") || "" : "") + STYLESHEET_GROUP_KEY_SEPARATOR + content;
				if (!styleElementGroups.has(groupKey)) {
					styleElementGroups.set(groupKey, []);
				}
				styleElementGroups.get(groupKey).push(styleElement);
			}
		});
		let indexContent = 0;
		styleElementGroups.forEach(styleElements => {
			const content = styleElements[0].textContent;
			const masterIndex = ORDER_DEPENDENT_RULE.test(content) ? 0 : styleElements.length - 1;
			this.options.inlineStylesheets.set(indexContent, {
				styleElement: styleElements[masterIndex],
				content
			});
			styleElements.forEach((styleElement, index) => {
				if (index != masterIndex) {
					this.options.inlineStylesheetsRefs.set(styleElement, indexContent);
				}
			});
			indexContent++;
		});
		const stylesheetElements = Array.from(this.doc.querySelectorAll("style, link[rel*=stylesheet]:not([disabled])")).filter(element => this.processorHelper.testStylesheetElement(element));
		await Promise.all(stylesheetElements.map(async element => {
			const options = Object.assign({}, this.options, { charset: this.charset });
			let mediaText;
			if (element.media) {
				mediaText = element.media.toLowerCase();
			}
			const scope = element.closest(SHADOWROOT_SELECTOR);
			const stylesheetInfo = {
				mediaText,
				scoped: Boolean(scope),
				scope
			};
			await this.processorHelper.resolveStylesheets(element, stylesheetInfo, this.stylesheets, this.baseURI, options, this.workStyleElement, this.resources);
		}));
		const resolvedElements = new Set(stylesheetElements);
		if (Array.from(this.stylesheets.keys()).some(element => !resolvedElements.has(element))) {
			const stylesheets = new Map(this.stylesheets);
			this.stylesheets.clear();
			this.doc.querySelectorAll("style, link[rel*=stylesheet]").forEach(element => {
				if (stylesheets.has(element)) {
					this.stylesheets.set(element, stylesheets.get(element));
					stylesheets.delete(element);
				}
			});
			stylesheets.forEach((stylesheetInfo, element) => this.stylesheets.set(element, stylesheetInfo));
		}
		if (this.options.rootDocument) {
			const newResources = Object.keys(this.options.updatedResources)
				.filter(url => this.options.updatedResources[url].type == "stylesheet" && !this.options.updatedResources[url].retrieved)
				.map(url => this.options.updatedResources[url]);
			await Promise.all(newResources.map(async resource => {
				resource.retrieved = true;
				if (!this.options.blockStylesheets) {
					const stylesheetInfo = {};
					const element = this.doc.createElement("style");
					this.doc.body.appendChild(element);
					element.textContent = resource.content;
					await this.processorHelper.resolveStylesheetElement(element, stylesheetInfo, this.stylesheets, this.baseURI, this.options, this.workStyleElement, this.resources);
				}
			}));
		}
	}

	async resolveFrameURLs() {
		const processorHelper = this.processorHelper;
		const frameElements = Array.from(this.doc.querySelectorAll("iframe, frame, object[type=\"text/html\"][data]"));
		await Promise.all(frameElements.map(async frameElement => {
			const src = frameElement.getAttribute("src");
			let url;
			if (frameElement.tagName.toUpperCase() == "OBJECT") {
				frameElement.setAttribute("data", "data:text/html,");
			} else {
				if (frameElement.hasAttribute("src")) {
					frameElement.setAttribute("src", "");
				}
				frameElement.removeAttribute("srcdoc");
			}
			Array.from(frameElement.childNodes).forEach(node => node.remove());
			if (src && !testIgnoredPath(src)) {
				try {
					url = util.resolveURL(src, this.baseURI);
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					// ignored
				}
				if (this.options.saveOriginalURLs && src && !isDataURL(src)) {
					frameElement.setAttribute("data-sf-original-src", url);
				}

			}
			if (this.options.saveRawPage && url && testValidURL(url)) {
				const frameData = {
					adoptedStyleSheets: [],
					baseURI: url,
					canvases: [],
					fonts: [],
					images: [],
					posters: [],
					scrollPosition: { x: 0, y: 0 },
					shadowRoots: [],
					stylesheets: [],
					url,
					usedFonts: [],
					usedFontsCharacters: [],
					videos: [],
					worklets: []
				};
				this.options.frames.push(frameData);
				frameData.windowId = (this.options.windowId || "0") + "." + this.options.frames.length;
				frameElement.setAttribute(util.WIN_ID_ATTRIBUTE_NAME, frameData.windowId);
				await initializeProcessor(frameData, frameElement, null, Object.assign({}, this.options));
			} else {
				const frameWindowId = frameElement.getAttribute(util.WIN_ID_ATTRIBUTE_NAME);
				if (this.options.frames && frameWindowId) {
					const frameData = this.options.frames.find(frame => frame.windowId == frameWindowId);
					if (frameData && frameData.content) {
						await initializeProcessor(frameData, frameElement, frameWindowId, Object.assign({}, this.options));
					}
				}
			}
		}));
		frameElements.forEach(frameElement => {
			if (!frameElement.getAttribute("src") && !frameElement.getAttribute("srcdoc") && !frameElement.getAttribute("data")) {
				frameElement.removeAttribute("sandbox");
			}
		});

		async function initializeProcessor(frameData, frameElement, frameWindowId, options) {
			options.insertSingleFileComment = false;
			options.insertCanonicalLink = false;
			options.insertMetaNoIndex = false;
			options.saveFavicon = false;
			options.includeInfobar = false;
			options.saveFilenameTemplateData = false;
			options.embeddedScript = null;
			options.selected = false;
			options.selectedElementsSelector = null;
			options.embeddedImage = null;
			options.embeddedPdf = null;
			options.url = frameData.baseURI;
			if (frameData.url && HTTP_URI_PREFIX.test(frameData.url)) {
				options.documentURL = frameData.url;
			}
			options.windowId = frameWindowId;
			options.content = frameData.content;
			options.canvases = frameData.canvases;
			options.fonts = frameData.fonts;
			options.worklets = frameData.worklets;
			options.stylesheets = frameData.stylesheets;
			options.linkStylesheets = null;
			options.images = frameData.images;
			options.posters = frameData.posters;
			options.videos = frameData.videos;
			if (!options.applyPrintStylesheets) {
				options.usedFonts = frameData.usedFonts;
				options.usedFontsCharacters = frameData.usedFontsCharacters;
			}
			options.shadowRoots = frameData.shadowRoots;
			options.scrollPosition = frameData.scrollPosition;
			options.scrolling = frameData.scrolling;
			options.adoptedStyleSheets = frameData.adoptedStyleSheets;
			options.manifestData = frameData.manifestData;
			frameData.runner = new Runner(options, processorHelper);
			frameData.frameElement = frameElement;
			await frameData.runner.loadPage();
			await frameData.runner.initialize();
		}
	}

	insertShadowRootContents() {
		const doc = this.doc;
		const options = this.options;
		const processorHelper = this.processorHelper;
		if (options.shadowRoots && options.shadowRoots.length) {
			processElement(this.doc);
			this.doc.querySelectorAll(SHADOWROOT_SELECTOR).forEach(templateElement => this.recordResourceURLs(templateElement));
		}

		function processElement(element) {
			const shadowRootElements = Array.from(element.querySelectorAll("[" + util.SHADOW_ROOT_ATTRIBUTE_NAME + "]"));
			shadowRootElements.forEach(element => {
				const attributeValue = element.getAttribute(util.SHADOW_ROOT_ATTRIBUTE_NAME);
				if (attributeValue) {
					const shadowRootData = options.shadowRoots[Number(attributeValue)];
					if (shadowRootData) {
						const templateElement = doc.createElement("template");
						templateElement.setAttribute(SHADOWROOT_ATTRIBUTE_NAME, shadowRootData.mode);
						if (shadowRootData.delegatesFocus) {
							templateElement.setAttribute(SHADOWROOT_DELEGATES_FOCUS, shadowRootData.delegatesFocus);
						}
						if (shadowRootData.clonable) {
							templateElement.setAttribute(SHADOWROOT_CLONABLE, shadowRootData.clonable);
						}
						if (shadowRootData.serializable) {
							templateElement.setAttribute(SHADOWROOT_SERIALIZABLE, shadowRootData.serializable);
						}
						const shadowDoc = util.parseDocContent(shadowRootData.content);
						const leadingWhitespace = shadowRootData.content.match(REGEXP_LEADING_WHITESPACE);
						if (leadingWhitespace) {
							templateElement.appendChild(doc.createTextNode(leadingWhitespace[0]));
						}
						if (shadowDoc.head) {
							const metaCharset = shadowDoc.head.querySelector("meta[charset]");
							if (metaCharset) {
								metaCharset.remove();
							}
							shadowDoc.head.childNodes.forEach(node => templateElement.appendChild(shadowDoc.importNode(node, true)));
						}
						if (shadowDoc.body) {
							shadowDoc.body.childNodes.forEach(node => templateElement.appendChild(shadowDoc.importNode(node, true)));
						}
						util.fixInvalidNesting(doc, true, { rootElement: templateElement, recreateOnly: true });
						removeInsertedParagraphs(templateElement);
						util.fixInvalidNesting(doc, true, { rootElement: templateElement, mergeCopies: true });
						if (options.selected) {
							removeUnselectedTexts(templateElement);
						}
						if (templateElement.querySelector(`[${util.NESTING_TRACK_ID_ATTRIBUTE_NAME}]`)) {
							templateElement.setAttribute(SHADOWROOT_ATTRIBUTE_NAME, "open");
						}
						if (shadowRootData.slotAssignment == "manual") {
							const splitSlots = nameAssignedElements(element);
							templateElement.querySelectorAll("[" + util.SLOT_ATTRIBUTE_NAME + "]").forEach(slotElement => {
								const indexSlot = slotElement.getAttribute(util.SLOT_ATTRIBUTE_NAME);
								slotElement.removeAttribute(util.SLOT_ATTRIBUTE_NAME);
								if (splitSlots.has(indexSlot)) {
									splitSlots.get(indexSlot).forEach(position => {
										const splitSlotElement = slotElement.cloneNode(false);
										splitSlotElement.setAttribute("name", SLOT_NAME_PREFIX + indexSlot + SLOT_NAME_SEPARATOR + position);
										slotElement.before(splitSlotElement);
									});
									slotElement.remove();
								} else {
									slotElement.setAttribute("name", SLOT_NAME_PREFIX + indexSlot);
								}
							});
						}
						if (shadowRootData.adoptedStyleSheets && shadowRootData.adoptedStyleSheets.length && appendAdoptedStylesheets(templateElement, shadowRootData.adoptedStyleSheets, processorHelper) !== null) {
							shadowRootData.adoptedStyleSheets.forEach(stylesheetContent => {
								const styleElement = doc.createElement("style");
								styleElement.textContent = stylesheetContent;
								templateElement.appendChild(styleElement);
							});
						}
						processElement(templateElement);
						if (element.firstChild) {
							element.insertBefore(templateElement, element.firstChild);
						} else {
							element.appendChild(templateElement);
						}
					}
				}
			});
		}
	}

	replaceResourceURLSelectors() {
		this.processorHelper.replaceResourceURLSelectors(this.doc, this.stylesheets, this.resourceURLs);
		this.resourceURLs.clear();
	}

	removeUnusedStyles() {
		const keepCustomProperties = !this.options.blockScripts || Boolean(this.options.worklets && this.options.worklets.length);
		this.customPropertiesDeferred = !keepCustomProperties && Array.from(this.doc.querySelectorAll("use")).some(element =>
			SVG_REFERENCE_ATTRIBUTE_NAMES.some(attributeName => {
				const value = element.getAttribute(attributeName);
				return Boolean(value) && !value.startsWith("#");
			}));
		const stats = util.minifyCSSRules(this.doc, this.stylesheets, this.styles, { keepCustomProperties, customPropertiesDeferred: this.customPropertiesDeferred });
		this.stats.set("processed", "CSS rules", stats.processed);
		this.stats.set("discarded", "CSS rules", stats.discarded);
		this.stats.set("discarded", "custom properties", stats.discardedCustomProperties);
	}

	removeUnusedCustomProperties() {
		if (this.customPropertiesDeferred) {
			const stats = util.removeUnusedCustomProperties(this.doc, this.stylesheets, this.styles);
			this.stats.add("discarded", "custom properties", stats.discardedCustomProperties);
		}
	}

	removeUnusedFonts() {
		util.removeUnusedFonts(this.doc, this.stylesheets, this.styles, this.options);
	}

	applyPrintStylesheets() {
		util.applyPrintMedias(this.stylesheets);
	}

	removeAlternativeMedias() {
		const stats = util.minifyMedias(this.stylesheets, { keepPrintStyleSheets: this.options.keepPrintStyleSheets });
		this.stats.set("processed", "medias", stats.processed);
		this.stats.set("discarded", "medias", stats.discarded);
	}

	async processStylesheets() {
		await Promise.all([...this.stylesheets].map(async ([, stylesheetInfo]) => {
			if (stylesheetInfo.stylesheet) {
				await this.processorHelper.processStylesheet(stylesheetInfo.stylesheet.children, this.baseURI, this.options, this.resources, this.batchRequest);
			}
		}));
	}

	async processStyleAttributes() {
		return Promise.all([...this.styles].map(([, stylesheet]) =>
			this.processorHelper.processStyle(stylesheet, this.options, this.resources, this.batchRequest)
		));
	}

	async processPageResources() {
		await this.processorHelper.processPageResources(this.doc, this.baseURI, this.options, this.resources, this.styles, this.batchRequest);
	}

	async processScripts() {
		await Promise.all(Array.from(this.doc.querySelectorAll("script[src]")).map(async element => {
			let resourceURL;
			let scriptSrc;
			scriptSrc = element.getAttribute("src");
			if (this.options.saveOriginalURLs && !isDataURL(scriptSrc)) {
				element.setAttribute("data-sf-original-src", scriptSrc);
			}
			element.removeAttribute("integrity");
			const documentCharset = element.getAttribute(util.SCRIPT_CHARSET_ATTRIBUTE_NAME) || this.charset;
			element.removeAttribute(util.SCRIPT_CHARSET_ATTRIBUTE_NAME);
			if (!this.options.blockScripts) {
				element.textContent = "";
				if (scriptSrc.trim()) {
					try {
						resourceURL = util.resolveURL(scriptSrc, this.baseURI);
						// eslint-disable-next-line no-unused-vars
					} catch (error) {
						// ignored
					}
				} else {
					element.setAttribute("src", "");
				}
				if (testValidURL(resourceURL)) {
					element.removeAttribute("src");
					const charset = element.type == "module" ? UTF8_CHARSET : getScriptCharset(element.getAttribute("charset"), documentCharset);
					element.removeAttribute("charset");
					await this.processorHelper.processScript(element, resourceURL, this.options, charset, this.batchRequest, this.resources);
					if (element.getAttribute("async") == "async" || element.getAttribute(util.ASYNC_SCRIPT_ATTRIBUTE_NAME) == "") {
						element.setAttribute("async", "");
					}
				}
			} else {
				element.removeAttribute("src");
			}
			this.stats.add("processed", "scripts", 1);
		}));
	}

	async processWorklets() {
		if (this.options.worklets.length) {
			const scriptElement = this.doc.createElement("script");
			scriptElement.textContent = "if (CSS && CSS.paintWorklet && CSS.paintWorklet.addModule) {\n";
			await Promise.all(this.options.worklets.map(async ({ moduleURL, options }) => {
				await this.processorHelper.processWorklet(scriptElement, moduleURL, options, this.options, UTF8_CHARSET, this.batchRequest, this.resources);
			}));
			scriptElement.textContent += "}";
			this.doc.head.appendChild(scriptElement);
		}
	}

	removeAlternativeImages() {
		util.removeAlternativeImages(this.doc);
	}

	replaceLostImages() {
		if (this.options.images && !this.options.saveRawPage && !this.options.blockImages) {
			this.doc.querySelectorAll("img[" + util.IMAGE_ATTRIBUTE_NAME + "]").forEach(imgElement => {
				const imageData = this.options.images[Number(imgElement.getAttribute(util.IMAGE_ATTRIBUTE_NAME))];
				if (imageData && imageData.naturalSize && !imageData.broken && imgElement.getAttribute("src") == EMPTY_RESOURCE && imgElement.getAttribute("srcset") == null) {
					const { width, height } = imageData.naturalSize;
					imgElement.setAttribute("src", "data:image/svg+xml,<svg xmlns=\"" + SVG_NAMESPACE_URI + "\" width=\"" + width + "\" height=\"" + height + "\"></svg>");
					const parentElement = imgElement.parentElement;
					if (parentElement && parentElement.tagName.toUpperCase() == "PICTURE") {
						parentElement.querySelectorAll(":scope > source").forEach(sourceElement => {
							if (sourceElement.getAttribute("srcset") == null) {
								sourceElement.remove();
							}
						});
					}
				}
			});
		}
	}

	async removeUnusedGlyphs() {
		await this.processorHelper.removeUnusedGlyphs(this.stylesheets, this.resources.fonts, this.options);
	}

	groupDuplicateFonts() {
		this.processorHelper.groupDuplicateFonts(this.stylesheets, this.resources.fonts, this.options);
	}

	groupDuplicateImages() {
		this.processorHelper.groupDuplicateImages(this.doc, this.stylesheets, this.styles, this.resources.images);
	}

	async removeAlternativeFonts() {
		await this.processorHelper.removeAlternativeFonts(this.doc, this.stylesheets, this.resources.fonts, this.options.fontTests);
	}

	async processFrames() {
		if (this.options.frames) {
			const frameElements = Array.from(this.doc.querySelectorAll("iframe, frame, object[type=\"text/html\"][data]"));
			const capturedFrames = await Promise.all(frameElements.map(async frameElement => {
				const frameWindowId = frameElement.getAttribute(util.WIN_ID_ATTRIBUTE_NAME);
				if (frameWindowId) {
					const frameData = this.options.frames.find(frame => frame.windowId == frameWindowId);
					if (frameData) {
						this.options.frames = this.options.frames.filter(frame => frame.windowId != frameWindowId);
						if (frameData.runner && frameElement.getAttribute(util.HIDDEN_FRAME_ATTRIBUTE_NAME) != "") {
							this.stats.add("processed", "frames", 1);
							await frameData.runner.run();
							const pageData = await frameData.runner.getPageData();
							frameElement.removeAttribute(util.WIN_ID_ATTRIBUTE_NAME);
							return { frameElement, pageData, frameWindowId, frameData };
						} else {
							frameElement.removeAttribute(util.WIN_ID_ATTRIBUTE_NAME);
							this.stats.add("discarded", "frames", 1);
						}
					}
				} else if (frameElement.getAttribute(util.HIDDEN_FRAME_ATTRIBUTE_NAME) == "") {
					this.stats.add("discarded", "frames", 1);
				}
			}));
			capturedFrames.forEach(capturedFrame => {
				if (capturedFrame) {
					const { frameElement, pageData, frameWindowId, frameData } = capturedFrame;
					this.processorHelper.processFrame(frameElement, pageData, this.options, this.resources, frameWindowId, frameData);
					this.stats.addAll(pageData);
					if (pageData.manifest) {
						this.frameManifests.push(...pageData.manifest.frames);
					}
				}
			});
		}
	}

	replaceStylesheets() {
		this.processorHelper.replaceStylesheets(this.doc, this.stylesheets, this.options, this.resources);
		delete this.options.inlineStylesheetsRefs;
		delete this.options.inlineStylesheets;
	}

	insertSVGFragmentStylesheets() {
		this.processorHelper.insertSVGFragmentStylesheets(this.doc);
	}

	replaceStyleAttributes() {
		this.doc.querySelectorAll("[style]").forEach(element => {
			const declarationList = this.styles.get(element);
			if (declarationList) {
				this.styles.delete(element);
				element.setAttribute("style", this.processorHelper.generateStylesheetContent(declarationList, this.options));
			} else {
				element.setAttribute("style", "");
			}
		});
	}

	insertVariables() {
		const { cssVariables } = this.resources;
		if (cssVariables.size) {
			const styleElement = this.doc.createElement("style");
			const firstStyleElement = this.doc.head.querySelector("style");
			if (firstStyleElement) {
				this.doc.head.insertBefore(styleElement, firstStyleElement);
			} else {
				this.doc.head.appendChild(styleElement);
			}
			let stylesheetContent = "";
			const variables = Array.from(cssVariables.entries()).sort(([firstIndex], [secondIndex]) => firstIndex - secondIndex);
			variables.forEach(([indexResource, { content, url }]) => {
				cssVariables.delete(indexResource);
				if (stylesheetContent) {
					stylesheetContent += ";";
				}
				stylesheetContent += `${SINGLE_FILE_VARIABLE_NAME_PREFIX + indexResource}: `;
				if (this.options.saveOriginalURLs) {
					stylesheetContent += `/* original URL: ${url} */ `;
				}
				stylesheetContent += `url("${content}")`;
			});
			styleElement.textContent = ":root{" + stylesheetContent + "}";
		}
	}

	compressHTML() {
		let size;
		if (this.options.displayStats) {
			size = util.getContentSize(this.doc.documentElement.outerHTML);
		}
		util.minifyHTML(this.doc, { PRESERVED_SPACE_ELEMENT_ATTRIBUTE_NAME: util.PRESERVED_SPACE_ELEMENT_ATTRIBUTE_NAME });
		if (this.options.displayStats) {
			this.stats.add("discarded", "HTML bytes", size - util.getContentSize(this.doc.documentElement.outerHTML));
		}
	}

	cleanupPage() {
		this.doc.querySelectorAll("base").forEach(element => element.remove());
		const metaCharset = this.doc.head.querySelector("meta[charset]");
		if (metaCharset) {
			this.doc.head.insertBefore(metaCharset, this.doc.head.firstChild);
			if (this.doc.head.querySelectorAll("*").length == 1 && this.doc.body.childNodes.length == 0) {
				this.doc.head.querySelector("meta[charset]").remove();
			}
		}
	}

	insertEmbeddedScript() {
		const scriptElement = this.doc.createElement("script");
		scriptElement.textContent = this.options.embeddedScript;
		(this.doc.body || this.doc.documentElement).appendChild(scriptElement);
		this.embeddedScriptElement = scriptElement;
	}

	resetZoomLevel() {
		const style = this.doc.documentElement.style;
		if (style.getPropertyValue(ZOOM_BACKUP_MARKER_PROPERTY_NAME)) {
			ZOOM_BACKUP_PROPERTY_NAMES.forEach(propertyName => {
				const value = style.getPropertyValue(ZOOM_BACKUP_PROPERTY_PREFIX + propertyName).trim();
				const priority = style.getPropertyPriority(ZOOM_BACKUP_PROPERTY_PREFIX + propertyName);
				style.setProperty(propertyName, value, priority);
				style.removeProperty(ZOOM_BACKUP_PROPERTY_PREFIX + propertyName);
			});
			style.removeProperty(ZOOM_BACKUP_MARKER_PROPERTY_NAME);
		}
	}

	async readMAFFMetaData() {
		const maffMetaData = await this.maffMetaDataPromise;
		if (maffMetaData && maffMetaData.content) {
			const NAMESPACE_RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
			const maffDoc = util.parseXMLContent(maffMetaData.content);
			const originalURLElement = maffDoc.querySelector("RDF > Description > originalurl");
			const archiveTimeElement = maffDoc.querySelector("RDF > Description > archivetime");
			if (originalURLElement) {
				const value = originalURLElement.getAttributeNS(NAMESPACE_RDF, "resource");
				if (testURL(value)) {
					this.options.saveUrl = value;
				}
			}
			if (archiveTimeElement) {
				const value = archiveTimeElement.getAttributeNS(NAMESPACE_RDF, "resource");
				if (value) {
					const date = new Date(value);
					if (!isNaN(date.getTime())) {
						this.options.saveDate = new Date(value);
					}
				}
			}
		}
	}

	async setDocInfo() {
		const titleElement = this.doc.querySelector("title");
		const descriptionElement = this.doc.querySelector("meta[name=description]");
		const authorElement = this.doc.querySelector("meta[name=author]");
		const creatorElement = this.doc.querySelector("meta[name=creator]");
		const publisherElement = this.doc.querySelector("meta[name=publisher]");
		const headingElement = this.doc.querySelector("h1");
		this.options.title = titleElement ? titleElement.textContent.trim() : "";
		this.options.info = {
			description: descriptionElement && descriptionElement.content ? descriptionElement.content.trim() : "",
			lang: this.doc.documentElement.lang,
			author: authorElement && authorElement.content ? authorElement.content.trim() : "",
			creator: creatorElement && creatorElement.content ? creatorElement.content.trim() : "",
			publisher: publisherElement && publisherElement.content ? publisherElement.content.trim() : "",
			heading: headingElement && headingElement.textContent ? headingElement.textContent.trim() : ""
		};
	}

	async setInfobarContent() {
		this.options.infobarContent = await util.evalTemplate(this.options.infobarTemplate, this.options, null, this.doc, { dontReplaceSlash: true });
	}
}

// ----
// Util
// ----
const DATA_URI_PREFIX = "data:";
const ABOUT_BLANK_URI = "about:blank";
const HTTP_SCHEMES = ["http", "https"];
const BLOB_URI_PREFIX = "blob:";
const HTTP_URI_PREFIX = /^https?:\/\//;
const FILE_URI_PREFIX = /^file:\/\//;
const EXTENSION_URI_PREFIX = /^(chrome|moz|safari-web)-extension:\/\//;
const EMPTY_URL = /^https?:\/\/+\s*$/;
const NOT_EMPTY_URL = /^(https?:\/\/|file:\/\/|blob:|(chrome|moz|safari-web)-extension:\/\/).+/;
const SINGLE_FILE_VARIABLE_NAME_PREFIX = "--sf-img-";
const PARAGRAPH_TAG_NAME = "P";

function normalizeURL(url) {
	if (!url || url.startsWith(DATA_URI_PREFIX)) {
		return url;
	} else {
		return url.split("#")[0];
	}
}

function testHiddenByMarkup(element) {
	const hiddenValue = element.getAttribute("hidden");
	return (hiddenValue !== null && hiddenValue.toLowerCase() != HIDDEN_UNTIL_FOUND_VALUE) || (element.localName == "dialog" && !element.hasAttribute("open")) || element.localName == "style";
}

function testRelationalPseudoClass(node) {
	return node.type == "PseudoClassSelector" && node.name.toLowerCase() == RELATIONAL_PSEUDO_CLASS_NAME;
}

function cleanHiddenContent(element) {
	Array.from(element.childNodes).forEach(childNode => {
		if (childNode.nodeType == 1 && !HIDDEN_CONTENT_REMOVED_TAG_NAMES.includes(childNode.localName)) {
			cleanHiddenContent(childNode);
		} else {
			childNode.remove();
		}
	});
	getAttributes(element).forEach(({ name }) => {
		if (HIDDEN_CONTENT_REMOVED_ATTRIBUTE_NAMES.includes(name.toLowerCase()) || name.startsWith(SINGLE_FILE_ATTRIBUTE_PREFIX)) {
			element.removeAttribute(name);
		}
	});
	if (element.localName == "svg") {
		Array.from(element.childNodes).forEach(childNode => childNode.remove());
	}
	element.classList.remove(HIDDEN_ELEMENT_CLASS_NAME);
	if (!element.classList.length) {
		element.removeAttribute("class");
	}
}

function testDisplayedDataBlock(element) {
	if (element.hasAttribute(util.DISPLAYED_SCRIPT_ATTRIBUTE_NAME)) {
		const type = (element.getAttribute("type") || "").split(";")[0].trim().toLowerCase();
		return type.includes("/") && !REGEXP_SCRIPT_MIME_TYPE.test(type);
	}
	return false;
}

function removeElement(element) {
	if (testSiblingPositionKept(element)) {
		element.replaceWith(createPlaceholderElement(element));
	} else {
		element.remove();
	}
}

function testSiblingPositionKept(element) {
	return Boolean(element.parentElement) && element.parentElement != element.ownerDocument.head;
}

function createPlaceholderElement(element) {
	const placeholderElement = element.ownerDocument.createElementNS(element.namespaceURI, element.localName);
	if (element.localName == "input") {
		placeholderElement.setAttribute("type", "hidden");
	}
	return placeholderElement;
}

function isDataURL(url) {
	return url && (url.startsWith(DATA_URI_PREFIX) || url.startsWith(BLOB_URI_PREFIX));
}

function getFragmentIds(value) {
	const ids = [];
	value = value.replace(REGEXP_URL_IGNORED_CHARACTERS, "").replace(REGEXP_URL_TRAILING_CHARACTERS, "");
	if (value.includes("#")) {
		const fragment = value.substring(value.indexOf("#") + 1);
		ids.push(fragment);
		try {
			ids.push(decodeURIComponent(fragment));
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	}
	return ids;
}

function getURLFragmentIds(value) {
	return Array.from(value.matchAll(REGEXP_URL_FRAGMENT)).map(match => match[1]);
}

function testIgnoredPath(resourceURL) {
	return resourceURL && (resourceURL.startsWith(DATA_URI_PREFIX) || resourceURL == ABOUT_BLANK_URI);
}

function collapseRecreatedElements(doc) {
	const elements = Array.from(doc.querySelectorAll(`[${util.NESTING_RECREATED_ATTRIBUTE_NAME}]`)).reverse();
	elements.forEach(element => {
		const id = element.getAttribute(util.NESTING_TRACK_ID_ATTRIBUTE_NAME);
		element.before(doc.createComment(util.NESTING_START_MARKER + id + " " + util.getNestingMarkerData(element)));
		while (element.firstChild) {
			element.before(element.firstChild);
		}
		element.before(doc.createComment(util.NESTING_END_MARKER + id));
		element.remove();
	});
	return elements.length;
}

function nameAssignedElements(hostElement) {
	const assignedElements = new Map();
	Array.from(hostElement.children).forEach(childElement => {
		const assignedSlot = childElement.getAttribute(util.ASSIGNED_SLOT_ATTRIBUTE_NAME);
		childElement.removeAttribute(util.ASSIGNED_SLOT_ATTRIBUTE_NAME);
		if (assignedSlot === null) {
			childElement.setAttribute("slot", UNASSIGNED_SLOT_NAME);
		} else {
			const [indexSlot, position] = assignedSlot.split(util.ASSIGNED_SLOT_SEPARATOR);
			if (!assignedElements.has(indexSlot)) {
				assignedElements.set(indexSlot, []);
			}
			assignedElements.get(indexSlot).push({ childElement, position: Number(position) });
		}
	});
	const splitSlots = new Map();
	assignedElements.forEach((assigned, indexSlot) => {
		const inTreeOrder = assigned.every((item, index) => !index || assigned[index - 1].position < item.position);
		if (inTreeOrder) {
			assigned.forEach(({ childElement }) => childElement.setAttribute("slot", SLOT_NAME_PREFIX + indexSlot));
		} else {
			assigned.forEach(({ childElement, position }) => childElement.setAttribute("slot", SLOT_NAME_PREFIX + indexSlot + SLOT_NAME_SEPARATOR + position));
			splitSlots.set(indexSlot, assigned.map(({ position }) => position).sort((positionA, positionB) => positionA - positionB));
		}
	});
	return splitSlots;
}

function getManifestOptions(options) {
	const manifestOptions = {};
	Object.keys(options).sort().forEach(name => {
		const value = options[name];
		const primitive = typeof value == "boolean" || typeof value == "number";
		if ((primitive && !MANIFEST_EXCLUDED_OPTION_NAMES.includes(name)) || (typeof value == "string" && MANIFEST_STRING_OPTION_NAMES.includes(name))) {
			manifestOptions[name] = value;
		}
	});
	return manifestOptions;
}

function getHiddenNodeStylesheetContent() {
	const selector = "." + HIDDEN_NODE_CLASS_NAME;
	const getDeclarations = style => style.map(([propertyName, value]) => propertyName + ":" + value + IMPORTANT_PRIORITY).join(";");
	const getRules = suffix => selector + suffix + "{" + getDeclarations(HIDDEN_NODE_STYLE) + "}svg" + selector + suffix + "{" + getDeclarations(HIDDEN_SVG_NODE_STYLE) + "}";
	return "@layer " + HIDDEN_NODE_CLASS_NAME + "{" + getRules("") + "}" + getRules(HIDDEN_NODE_SELECTOR_SUFFIX);
}

function removeUnselectedTexts(rootNode) {
	rootNode.querySelectorAll("[" + util.SELECTED_TEXT_ATTRIBUTE_NAME + "]").forEach(element => {
		const selectedTextIndexes = element.getAttribute(util.SELECTED_TEXT_ATTRIBUTE_NAME).split(" ");
		element.removeAttribute(util.SELECTED_TEXT_ATTRIBUTE_NAME);
		let textIndex = 0, textNodes = [], textFound = false;
		Array.from(element.childNodes).concat([null]).forEach(node => {
			if (node && node.nodeType == 3) {
				textNodes.push(node);
				textFound = textFound || /\S/.test(node.textContent);
			} else {
				if (textFound) {
					if (!selectedTextIndexes.includes(String(textIndex))) {
						textNodes.forEach(textNode => textNode.remove());
					}
					textIndex++;
				}
				textNodes = [];
				textFound = false;
			}
		});
	});
}

function removeInsertedParagraphs(doc) {
	getInsertedParagraphs(doc).forEach((_, paragraph) => paragraph.remove());
}

function getClosedParagraphs(doc, content) {
	const parsedDoc = util.parseDocContent(content);
	const trackIds = new Set();
	getRoots(parsedDoc).forEach(root => getInsertedParagraphs(root).forEach(trackId => trackIds.add(trackId)));
	return new Set(Array.from(doc.querySelectorAll(`[${util.NESTING_TRACK_ID_ATTRIBUTE_NAME}]`)).filter(element =>
		element.tagName == PARAGRAPH_TAG_NAME && trackIds.has(element.getAttribute(util.NESTING_TRACK_ID_ATTRIBUTE_NAME))));
}

function getRoots(root) {
	return [root, ...Array.from(root.querySelectorAll("template")).filter(templateElement => templateElement.content).flatMap(templateElement => getRoots(templateElement.content))];
}

function getInsertedParagraphs(doc) {
	const trackedElements = new Map();
	doc.querySelectorAll(`[${util.NESTING_TRACK_ID_ATTRIBUTE_NAME}]`).forEach(element =>
		trackedElements.set(element.getAttribute(util.NESTING_TRACK_ID_ATTRIBUTE_NAME), element));
	const displacedElements = new Set();
	trackedElements.forEach((element, trackId) => {
		const parentTrackId = getParentTrackId(trackId);
		const expectedParent = trackedElements.get(parentTrackId);
		if (expectedParent && element.parentElement != expectedParent && !element.contains(expectedParent) &&
			getExpectedParagraphTrackId(trackedElements, parentTrackId)) {
			displacedElements.add(element);
		}
	});
	const insertedParagraphs = new Map();
	displacedElements.forEach(element => {
		let sibling = element.nextSibling;
		while (sibling && (sibling.nodeType != 1 || displacedElements.has(sibling))) {
			sibling = sibling.nextSibling;
		}
		if (sibling && sibling.tagName == PARAGRAPH_TAG_NAME && !sibling.attributes.length && !sibling.childNodes.length) {
			const trackId = element.getAttribute(util.NESTING_TRACK_ID_ATTRIBUTE_NAME);
			insertedParagraphs.set(sibling, getExpectedParagraphTrackId(trackedElements, getParentTrackId(trackId)));
		}
	});
	return insertedParagraphs;
}

function getExpectedParagraphTrackId(trackedElements, trackId) {
	let element = trackedElements.get(trackId);
	while (element) {
		if (element.tagName == PARAGRAPH_TAG_NAME) {
			return trackId;
		}
		trackId = getParentTrackId(trackId);
		element = trackId ? trackedElements.get(trackId) : null;
	}
}

function getParentTrackId(trackId) {
	return trackId.split(".").slice(0, -1).join(".");
}

function getPageDate(value, defaultDate) {
	const date = typeof value == "number" || testString(value) ? new Date(value) : undefined;
	return date === undefined || isNaN(date.getTime()) ? defaultDate : date;
}

function getNegatedSelector(selectors) {
	return selectors.map(selector => ":not(" + selector + ")").join("");
}

function appendAdoptedStylesheets(rootElement, adoptedStyleSheets, processorHelper) {
	const stylesheetElements = Array.from(rootElement.querySelectorAll(STYLESHEET_ELEMENTS_SELECTOR)).filter(element => processorHelper.testStylesheetElement(element) && !element.closest("." + util.SINGLE_FILE_UI_ELEMENT_CLASS));
	const lastStylesheetElement = stylesheetElements[stylesheetElements.length - 1];
	if (lastStylesheetElement && lastStylesheetElement.localName == "style" && !STYLESHEET_STATE_ATTRIBUTE_NAMES.some(attributeName => lastStylesheetElement.getAttribute(attributeName))) {
		lastStylesheetElement.textContent = processorHelper.closeStylesheetContent(lastStylesheetElement.textContent) + "\n" + adoptedStyleSheets.join("\n");
		return null;
	}
	return lastStylesheetElement;
}

function testString(value) {
	return typeof value == "string";
}

function testStrings(value) {
	return Array.isArray(value) && value.every(testString);
}

function testURL(value) {
	try {
		return testString(value) && PAGE_URI_PROTOCOLS.includes(new URL(value).protocol);
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		return false;
	}
}

function removeURLHash(url = "") {
	const indexHash = url.indexOf("#");
	return indexHash == -1 ? url : url.substring(0, indexHash);
}

function testLocalPage(url) {
	return REGEXP_LOCAL_PAGE_URL.test(url);
}

function stringifyPageOptions(options) {
	return JSON.stringify(options).replace(JSON_ESCAPED_CHARACTER, JSON_CHARACTER_ESCAPE);
}

function parsePageOptions(optionsElement) {
	try {
		const options = JSON.parse(optionsElement.textContent);
		if (options && typeof options == "object" && !Array.isArray(options)) {
			return options;
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function parseStyleAttribute(content) {
	try {
		return cssTree.parse(content, { context: "declarationList", parseCustomProperty: true });
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		return cssTree.parse("", { context: "declarationList", parseCustomProperty: true });
	}
}

function testValidPath(resourceURL) {
	return resourceURL && !resourceURL.match(EMPTY_URL);
}

function getScriptCharset(...charsets) {
	for (const charset of charsets) {
		if (charset) {
			try {
				return new TextDecoder(charset.trim()).encoding;
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				// ignored
			}
		}
	}
}

function testValidURL(resourceURL) {
	return testValidPath(resourceURL) && (resourceURL.match(HTTP_URI_PREFIX) || resourceURL.match(FILE_URI_PREFIX) || resourceURL.match(EXTENSION_URI_PREFIX) || resourceURL.startsWith(BLOB_URI_PREFIX)) && resourceURL.match(NOT_EMPTY_URL);
}

function log(...args) {
	console.log("S-File <core>   ", ...args); // eslint-disable-line no-console
}

function warn(...args) {
	console.warn("S-File <core>   ", ...args); // eslint-disable-line no-console
}

// -----
// Stats
// -----
const STATS_DEFAULT_VALUES = {
	discarded: {
		"HTML bytes": 0,
		"hidden elements": 0,
		scripts: 0,
		objects: 0,
		"audio sources": 0,
		"video sources": 0,
		frames: 0,
		"CSS rules": 0,
		canvas: 0,
		stylesheets: 0,
		resources: 0,
		medias: 0
	},
	processed: {
		"HTML bytes": 0,
		"hidden elements": 0,
		scripts: 0,
		objects: 0,
		"audio sources": 0,
		"video sources": 0,
		frames: 0,
		"CSS rules": 0,
		canvas: 0,
		stylesheets: 0,
		resources: 0,
		medias: 0
	}
};

class Stats {
	constructor(options) {
		this.options = options;
		if (options.displayStats) {
			this.data = JSON.parse(JSON.stringify(STATS_DEFAULT_VALUES));
		}
	}
	set(type, subType, value) {
		if (this.options.displayStats) {
			this.data[type][subType] = value;
		}
	}
	add(type, subType, value) {
		if (this.options.displayStats) {
			this.data[type][subType] += value;
		}
	}
	addAll(pageData) {
		if (this.options.displayStats) {
			Object.keys(this.data.discarded).forEach(key => this.add("discarded", key, pageData.stats.discarded[key] || 0));
			Object.keys(this.data.processed).forEach(key => this.add("processed", key, pageData.stats.processed[key] || 0));
		}
	}
}