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
	normalizeFontFamily,
	getFontWeight,
	getFontStretch,
	getStylesheetsInCascadeOrder,
	getDataURI
} from "./../helper.js";
import { serialize as serializeSrcset } from "./../../vendor/html-srcset-parser.js";
import { getNestedChildren } from "./../../modules/css-nested-rules.js";
import { decodeName } from "./../../modules/css-identifier.js";
import { getAttributes } from "./../../modules/element-properties.js";

const DATA_URI_PREFIX = "data:";
const ABOUT_BLANK_URI = "about:blank";
const REGEXP_URL_HASH = /(#.+?)$/;
const REGEXP_URL_FRAGMENT = /url\(\s*["']?#([^"')\s]+)/gi;
const REGEXP_XML_ENCODING = /^(?:\u00ef\u00bb\u00bf)?\s*<\?xml[^>]*?encoding\s*=\s*["']([^"']+)["']/i;
const BLOB_URI_PREFIX = "blob:";
const HTTP_URI_PREFIX = /^https?:\/\//;
const FILE_URI_PREFIX = /^file:\/\//;
const EXTENSION_URI_PREFIX = /^(chrome|moz|safari-web)-extension:\/\//;
const EMPTY_URL = /^https?:\/\/+\s*$/;
const NOT_EMPTY_URL = /^(https?:\/\/|file:\/\/|blob:|(chrome|moz|safari-web)-extension:\/\/).+/;
const REFERRER_POLICY_ELEMENTS = ["IMG", "LINK", "SCRIPT"];
const UTF8_CHARSET = "utf-8";
const REGEXP_URL_FUNCTION = /(url|local|-sf-url-original)\(.*?\)\s*(,|$)/g;
const REGEXP_URL_SIMPLE_QUOTES_FN = /url\s*\(\s*'(.*?)'\s*\)/i;
const REGEXP_URL_DOUBLE_QUOTES_FN = /url\s*\(\s*"(.*?)"\s*\)/i;
const REGEXP_URL_NO_QUOTES_FN = /url\s*\(\s*(.*?)\s*\)/i;
const REGEXP_SIMPLE_QUOTES_STRING = /^'(.*?)'$/;
const REGEXP_DOUBLE_QUOTES_STRING = /^"(.*?)"$/;
const REGEXP_URL_FUNCTION_WOFF = /^url\(\s*["']?data:font\/(woff2?)/;
const REGEXP_URL_FUNCTION_WOFF_ALT = /^url\(\s*["']?data:application\/x-font-(woff)/;
const REGEXP_FONT_FORMAT = /\.([^.?#]+)((\?|#).*?)?$/;
const REGEXP_FONT_FORMAT_VALUE = /format\(\s*([^)]*?)\s*\)/;
const REGEXP_FONT_TECH_VALUE = /tech\(\s*([^)]*?)\s*\)/;
const REGEXP_FONT_FORMAT_SUPPORTS = /^(\S+)\s+supports\s+(.+)$/;
const REGEXP_FONT_SRC = /(.*?)\s*,?$/;
const MEDIA_ALL = "all";
const Blob = globalThis.Blob;
const URL = globalThis.URL;
const atob = globalThis.atob;
const TextDecoder = globalThis.TextDecoder;
const TextEncoder = globalThis.TextEncoder;
const Uint8Array = globalThis.Uint8Array;
const Image = globalThis.Image;
const OffscreenCanvas = globalThis.OffscreenCanvas;
const DEFAULT_IMAGE_QUALITY = 0.8;
const UNLINKED_IMAGE_TAG_NAMES = ["OBJECT", "EMBED"];
const LINKED_IMAGES_CSP_SOURCES = " http: https:";
const BASE64_DATA_URI_MARKER = ";base64,";
const PNG_CONTENT_TYPE = "image/png";
const STYLE_TAG_NAME = "style";
const CSS_CONTENT_TYPE = "text/css";
const REGEXP_EVENT_ATTRIBUTE_NAME = /^on[a-z]+$/;
const JAVASCRIPT_URI_PROTOCOL = "javascript:";
const DISABLED_SCRIPT_URI = "javascript:void(0)";
const SCRIPT_URI_ATTRIBUTE_NAMES = ["href", "src", "action", "formaction", "data"];
const IMPORT_RULE_NAME = "import";
const LAYER_RULE_NAME = "layer";
const NAMESPACE_RULE_NAME = "namespace";
const RULE_NAMES_ENDING_IMPORTS = ["media", "supports", "font-face", "keyframes", "page", "layer", "container", "property", "counter-style", "font-feature-values", "font-palette-values", "scope", "starting-style", "position-try", "view-transition"];
const SELECTOR_SUPPORTS_PREFIX = "selector(";
const SELECTOR_SUPPORTS_SUFFIX = ")";
const FRAGMENT_URL_PREFIX = "#";
const IMAGE_SET_FUNCTION_NAMES = ["image-set", "-webkit-image-set"];
const DEFINED_PSEUDO_CLASS_NAME = "defined";
const DEFINED_PSEUDO_CLASS_REPLACEMENT = ":not([data-single-file-undefined])";
const RESOURCE_URL_SELECTOR_ATTRIBUTE_NAME = "data-sf-url-selector";
const RESOURCE_URL_ATTRIBUTE_NAMES = ["src", "srcset", "poster", "background", "href", "data", RESOURCE_URL_SELECTOR_ATTRIBUTE_NAME];
const EMBEDDED_SVG_TYPE_SELECTORS = ["[type=\"image/svg+xml\"]", "[type=\"image/svg-xml\"]"];
const EMBEDDED_PDF_TYPE_SELECTORS = ["[type=\"application/pdf\"]"];
const EMBEDDED_SVG_CONTENT_TYPE = "image/svg+xml";
const EMBEDDED_PDF_CONTENT_TYPE = "application/pdf";
const EMBEDDED_SVG_EXTENSION = ".svg";
const EMBEDDED_PDF_EXTENSION = ".pdf";
const EMBEDDED_CONTENT_TYPES = [EMBEDDED_SVG_CONTENT_TYPE, EMBEDDED_PDF_CONTENT_TYPE];
const REGEXP_EMBEDDED_IMAGE_CONTENT_TYPE = /^image\/(?!svg)/;
const REGEXP_EMBEDDED_IMAGE_URL = /^[^?#]*\.(?:a?png|jpe?g|gif|webp|avif|bmp|ico|jxl|tiff?|hei[cf])(?:[?#]|$)/i;
const EMBEDDED_IMAGE_EXTENSION = ".png";
const EMPTY_OBJECT_SELECTOR = "object[data=\"data:,\"]:not([type=\"text/html\"])";
const EMBEDDED_DATA_URI_SELECTOR = "object[data^=\"data:\" i], embed[src^=\"data:\" i]";
const SVG_SCRIPT_ELEMENTS_SELECTOR = "script, iframe, frame, object, embed, meta, base, link, form";
const SVG_LINK_ELEMENT_NAMES = ["a", "area"];
const SVG_ANIMATION_ELEMENT_NAMES = ["animate", "set"];
const SVG_ANIMATION_VALUE_ATTRIBUTE_NAMES = ["from", "to", "by", "values"];
const SVG_FRAGMENT_ELEMENT_NAMES = ["a", "animate", "animateMotion", "animateTransform", "circle", "clipPath", "defs", "desc", "ellipse", "feBlend", "feColorMatrix", "feComponentTransfer", "feComposite", "feConvolveMatrix", "feDiffuseLighting", "feDisplacementMap", "feDistantLight", "feDropShadow", "feFlood", "feFuncA", "feFuncB", "feFuncG", "feFuncR", "feGaussianBlur", "feImage", "feMerge", "feMergeNode", "feMorphology", "feOffset", "fePointLight", "feSpecularLighting", "feSpotLight", "feTile", "feTurbulence", "filter", "g", "image", "line", "linearGradient", "marker", "mask", "metadata", "mpath", "path", "pattern", "polygon", "polyline", "radialGradient", "rect", "set", "stop", "style", "svg", "switch", "symbol", "text", "textPath", "title", "tspan", "use", "view"];
const SVG_TEXT_ELEMENT_NAMES = ["desc", "metadata", "title"];
const ANIMATION_TARGET_ATTRIBUTE_NAME = "attributeName";
const XLINK_NAMESPACE = "http://www.w3.org/1999/xlink";
const DATA_URI_PROTOCOL = "data:";
const DATA_URI_BASE64_SUFFIX = ";base64";
const DATA_URI_SIGNATURE_MAX_LENGTH = 8192;
const URL_SCHEME_SEPARATOR = ":";
const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";
const XML_PARSER_ERROR_SELECTOR = "parsererror";
const REGEXP_CONTENT_TYPE_CHARSET = /;\s*charset\s*=\s*"?([^";,\s]+)/i;
const MARKUP_PREFIX_BYTES = [0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20, 0xef, 0xbb, 0xbf, 0xfe, 0xff];
const MARKUP_START_BYTE = 0x3c;
const MARKUP_SIGNATURE_MAX_OFFSET = 1024;
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d];
const PDF_SIGNATURE_MAX_OFFSET = 1024;
const PERCENT_BYTE = 0x25;
const REGEXP_HEX_BYTE = /^[0-9a-f]{2}$/i;
const REGEXP_URL_REMOVED_CHARACTERS = /[\t\n\r]/g;
const SCRIPT_URI_SEPARATOR = ";";
const REGEXP_BASE64_DATA_URI = /;\s*base64\s*$/i;
const REGEXP_WHITE_SPACE = /\s/g;
const EMBEDDED_DATA_URI_PREFIXES = EMBEDDED_CONTENT_TYPES.map(contentType => "data:" + contentType);
const EMBEDDED_TAG_NAMES = ["OBJECT", "EMBED"];
const TYPE_ATTRIBUTE_NAME = "type";
const REGEXP_DATA_URI_CONTENT_TYPE = /^data:([^;,]*)/i;
const JPEG_CONTENT_TYPE = "image/jpeg";
const WEBP_CONTENT_TYPE = "image/webp";
const PNG_SIGNATURE_LENGTH = 8;
const PNG_CHUNK_HEADER_LENGTH = 8;
const PNG_CHUNK_CRC_LENGTH = 4;
const PNG_ANIMATION_CHUNK_TYPE = "acTL";
const PNG_IMAGE_DATA_CHUNK_TYPE = "IDAT";
const WEBP_FIRST_CHUNK_OFFSET = 12;
const WEBP_EXTENDED_CHUNK_TYPE = "VP8X";
const WEBP_FLAGS_OFFSET = 20;
const WEBP_ANIMATION_FLAG = 2;
const WEBP_HEADER_BASE64_LENGTH = 28;
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const XMLNS_NAMESPACE = "http://www.w3.org/2000/xmlns/";
const SVG_ROOT_ID_PREFIX = "sf-svg-";
const SVG_VIEW_HASH_PREFIX = "#svgView(";
const SVG_NOT_DRAWN_TAG_NAMES = ["style", "defs", "view", "title", "desc", "metadata", "symbol", "script", "lineargradient", "radialgradient", "pattern", "clippath", "mask", "filter", "marker"];
const SVG_DEFAULT_ASPECT_RATIO = "xMidYMid meet";
const SVG_DEFAULT_ASPECT_RATIOS = [SVG_DEFAULT_ASPECT_RATIO, "xMidYMid"];
const SVG_NO_ASPECT_RATIO = "none";
const REGEXP_SVG_LENGTH = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:px)?$/;
const SVG_DEFINITION_TAG_NAMES = ["lineargradient", "radialgradient", "pattern", "clippath", "mask", "filter", "marker"];
const SVG_REFERENCE_ATTRIBUTE_NAMES = ["href", "xlink:href"];
const SVG_UNSCOPED_AT_RULE_NAMES = ["keyframes", "-webkit-keyframes", "font-face", "font-feature-values", "counter-style", "property", "page"];
const TARGET_PSEUDO_CLASS = ":target";
const XML_DECLARATION_MAX_LENGTH = 256;
const CSS_ESCAPE_CHARACTER = "\\";
const CSS_COMMENT_END = "*/";
const CSS_URL_END = ")";
const CSS_COMMENT_MIN_LENGTH = 4;
const CSS_BLOCK_END = "}";
const CSS_STATEMENT_END = ";";
const CSS_EMPTY_BLOCK = "{}";
const CSS_UNMATCHED_BLOCK_END = "]";

const inlinedSVGFragments = new WeakMap();
const svgFragmentStylesheets = new WeakMap();
const svgDocuments = new WeakMap();

let util, cssTree;

export {
	FRAGMENT_URL_PREFIX,
	RESOURCE_URL_ATTRIBUTE_NAMES,
	getEmbeddedResourceSelectors,
	setEmbeddedResourceType,
	getDataURIContentType,
	testEmbeddedElement,
	testEmbeddedImageElement,
	displayObjectFallback,
	getScriptlessEmbeddedContent,
	getScriptlessResourceContent,
	removeScriptAttributes,
	testEventAnimation,
	getScriptlessEmbeddedDataURI,
	getProcessorHelperCommonClass,
	removeIgnoredPreludeRules,
	getUpdatedResourceContent,
	normalizeURL,
	matchCharsetEquals,
	getCharset,
	getUrlFunctions,
	getImportFunctions,
	closeStylesheetContent,
	isDataURL,
	replaceOriginalURLs,
	testIgnoredPath,
	testValidPath,
	testValidURL,
	parseStylesheet,
	getLinkedImageURL,
	isLinkedImageURL,
	getLinkedImagesCSPSources,
	resizeImage,
	toDataURI,
	getReferrerPolicy,
	getStylesheetReferrer,
	getURLHash,
	getSVGFragment,
	getSVGDocument,
	getSVGFragmentDataURI
};

function getProcessorHelperCommonClass(utilInstance, cssTreeInstance) {
	util = utilInstance;
	cssTree = cssTreeInstance;
	return ProcessorHelperCommon;
}

class ProcessorHelperCommon {
	async processPageResources(doc, baseURI, options, resources, styles, batchRequest) {
		const displayedSrcsetElements = options.removeAlternativeImages && !options.blockImages ? keepDisplayedSrcsets(doc, baseURI, options) : new Set();
		const processAttributeArgs = [
			["link[href][rel*=\"icon\"]", "href", true],
			[getTagSelector("object", getEmbeddedSVGSelectors("data")), "data"],
			["img[src], input[src][type=image]", "src", false, true],
			[getTagSelector("embed", getEmbeddedSVGSelectors("src")), "src"],
			["video[poster]", "poster"],
			["*[background]", "background"],
			["image, feImage", "xlink:href"],
			["image, feImage", "href"]
		];
		let resourcePromises = processAttributeArgs.map(([selector, attributeName, removeElementIfMissing, processDuplicates]) =>
			this.processAttribute(doc, doc.querySelectorAll(selector), attributeName, baseURI, options, "image", resources, removeElementIfMissing, batchRequest, styles, processDuplicates)
		);
		resourcePromises = resourcePromises.concat([
			this.processXLinks(doc.querySelectorAll("use"), doc, baseURI, options, resources, styles, batchRequest, "xlink:href"),
			this.processXLinks(doc.querySelectorAll("use"), doc, baseURI, options, resources, styles, batchRequest, "href"),
			this.processSrcset(doc.querySelectorAll("img[srcset], source[srcset]"), baseURI, options, resources, batchRequest, displayedSrcsetElements)
		]);
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll(getTagSelector("object", getEmbeddedPDFSelectors("data"))), "data", baseURI, options, null, resources, false, batchRequest, styles));
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll(getTagSelector("embed", getEmbeddedPDFSelectors("src"))), "src", baseURI, options, null, resources, false, batchRequest, styles));
		resourcePromises.push(this.processAttribute(doc, getEmbeddedImageElements(doc, "object[data]"), "data", baseURI, options, "image", resources, false, batchRequest, styles));
		resourcePromises.push(this.processAttribute(doc, getEmbeddedImageElements(doc, "embed[src]"), "src", baseURI, options, "image", resources, true, batchRequest, styles));
		if (options.blockScripts) {
			resourcePromises.push(processEmbeddedDataURIs(doc));
		}
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll("audio[src], audio > source[src]"), "src", baseURI, options, "audio", resources, false, batchRequest, styles));
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll("video[src], video > source[src]"), "src", baseURI, options, "video", resources, false, batchRequest, styles));
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll("audio track[src], video track[src]"), "src", baseURI, options, "track", resources, false, batchRequest, styles));
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll("model[src], model > source[src]"), "src", baseURI, options, "model", resources, false, batchRequest, styles));
		resourcePromises.push(this.processAttribute(doc, doc.querySelectorAll("model[environmentmap]"), "environmentmap", baseURI, options, "model", resources, false, batchRequest, styles));
		await Promise.all(resourcePromises);
		displayedSrcsetElements.forEach(imgElement => {
			const src = imgElement.getAttribute("src");
			const srcset = imgElement.getAttribute("srcset");
			if (src && srcset && srcset.startsWith(src + " ")) {
				imgElement.removeAttribute("src");
			}
		});
		doc.querySelectorAll(EMPTY_OBJECT_SELECTOR).forEach(displayObjectFallback);
		doc.querySelectorAll("[" + util.DISPLAYED_OBJECT_ATTRIBUTE_NAME + "]").forEach(element => element.removeAttribute(util.DISPLAYED_OBJECT_ATTRIBUTE_NAME));
		if (options.saveFavicon) {
			this.processShortcutIcons(doc);
		}
	}

	insertSVGFragmentStylesheets(doc) {
		(svgFragmentStylesheets.get(doc) || []).forEach(({ defsElement, stylesheetContent }) => {
			if (defsElement.parentElement) {
				const styleElement = doc.createElementNS(SVG_NAMESPACE, "style");
				styleElement.textContent = stylesheetContent;
				defsElement.insertBefore(styleElement, defsElement.firstChild);
			}
		});
		svgFragmentStylesheets.delete(doc);
	}

	async processXLinks(resourceElements, doc, baseURI, options, resources, styles, batchRequest, referenceAttributeName) {
		await Promise.all(Array.from(resourceElements).map(async resourceElement => {
			let attributeName = referenceAttributeName;
			let originalResourceURL = resourceElement.getAttribute(attributeName);
			if (originalResourceURL == null) {
				attributeName = "href";
				originalResourceURL = resourceElement.getAttribute(attributeName);
			}
			if (options.saveOriginalURLs && !isDataURL(originalResourceURL)) {
				resourceElement.setAttribute("data-sf-original-href", originalResourceURL);
			}
			let resourceURL = normalizeURL(originalResourceURL);
			if (testValidPath(resourceURL) && !testIgnoredPath(resourceURL)) {
				resourceElement.setAttribute(attributeName, util.EMPTY_RESOURCE);
				if (!options.blockImages) {
					if (resourceURL.trim()) {
						try {
							resourceURL = util.resolveURL(resourceURL, baseURI);
							// eslint-disable-next-line no-unused-vars
						} catch (error) {
							// ignored
						}
					}
					if (testValidURL(resourceURL)) {
						const hashMatch = originalResourceURL.match(REGEXP_URL_HASH);
						if (originalResourceURL.startsWith(baseURI + "#")) {
							resourceElement.setAttribute(attributeName, hashMatch[0]);
						} else {
							const hash = hashMatch && hashMatch[0] ? hashMatch[0] : "";
							const fileURL = removeURLHash(resourceURL);
							const containerElement = getRootSVGElement(resourceElement);
							const fragmentKey = fileURL + hash;
							const inlineFragment = async () => {
								const response = await batchRequest.addURL(resourceURL, { expectedType: "image" });
								const svgDoc = util.parseSVGContent(response.content);
								const rootElement = svgDoc.documentElement;
								const fragmentElement = hash ? getFragmentElement(svgDoc, hash) : rootElement && rootElement.localName == "svg" && rootElement;
								if (fragmentElement && removeScripts(fragmentElement)) {
									const { id, defsElement, definitionFound } = insertSVGFragment(doc, svgDoc, containerElement, fragmentElement, fileURL);
									await Promise.all(SVG_REFERENCE_ATTRIBUTE_NAMES.map(imageAttributeName =>
										this.processAttribute(doc, defsElement.querySelectorAll("image, feImage"), imageAttributeName, fileURL, options, "image", resources, false, batchRequest, styles)));
									return { id, containerElement, shared: Boolean(options.blockScripts) && !definitionFound };
								}
								return {};
							};
							let documentFragments = inlinedSVGFragments.get(doc);
							if (!documentFragments) {
								documentFragments = new Map();
								inlinedSVGFragments.set(doc, documentFragments);
							}
							let inlinedFragment = documentFragments.get(fragmentKey);
							if (inlinedFragment) {
								const firstFragment = await inlinedFragment;
								if (firstFragment.id && !firstFragment.shared && firstFragment.containerElement != containerElement) {
									let containerFragments = inlinedSVGFragments.get(containerElement);
									if (!containerFragments) {
										containerFragments = new Map();
										inlinedSVGFragments.set(containerElement, containerFragments);
									}
									inlinedFragment = containerFragments.get(fragmentKey);
									if (!inlinedFragment) {
										inlinedFragment = inlineFragment();
										containerFragments.set(fragmentKey, inlinedFragment);
									}
								}
							} else {
								inlinedFragment = inlineFragment();
								documentFragments.set(fragmentKey, inlinedFragment);
							}
							const { id } = await inlinedFragment;
							if (id) {
								resourceElement.setAttribute(attributeName, "#" + id);
							}
						}
					}
				}
			} else if (resourceURL == options.url) {
				resourceElement.setAttribute(attributeName, originalResourceURL.substring(resourceURL.length));
			}
		}));
	}

	async processStylesheet(cssRules, baseURI, options, resources, batchRequest, fontFaceInvalid = false) {
		const promises = [];
		const removedRules = [];
		const processorHelper = this;
		for (let cssRule = cssRules.head; cssRule; cssRule = cssRule.next) {
			const ruleData = cssRule.data;
			if (ruleData.type == "Atrule" && ruleData.name == "charset") {
				removedRules.push(cssRule);
			} else if (ruleData.block && ruleData.block.children) {
				if (ruleData.type == "Atrule" && decodeName(ruleData.name) == "font-face") {
					if (fontFaceInvalid) {
						removedRules.push(cssRule);
					} else {
						promises.push(processFontFaceRule(ruleData));
					}
				} else if (ruleData.type == "Rule") {
					removeFontFaceRules(ruleData.block.children);
					promises.push(processorHelper.processStyle(ruleData, options, resources, batchRequest));
				} else if (ruleData.type == "Atrule" && getNestedChildren(ruleData)) {
					promises.push(processorHelper.processStylesheet(ruleData.block.children, baseURI, options, resources, batchRequest, fontFaceInvalid || decodeName(ruleData.name) == "scope"));
				} else {
					promises.push(processorHelper.processStyle(ruleData, options, resources, batchRequest));
				}
			} else if (ruleData.type == "Declaration") {
				promises.push(processorHelper.processStyle(ruleData, options, resources, batchRequest));
			}
		}
		removedRules.forEach(cssRule => cssRules.remove(cssRule));
		await Promise.all(promises);

		async function processFontFaceRule(ruleData) {
			const urls = getUrlFunctions(ruleData);
			await Promise.all(urls.map(async urlNode => {
				const originalResourceURL = urlNode.value;
				if (!options.blockFonts) {
					const resourceURL = normalizeURL(originalResourceURL);
					if (!testIgnoredPath(resourceURL) && testValidURL(resourceURL)) {
						await processorHelper.processFont(resourceURL, urlNode, originalResourceURL, baseURI, options, resources, batchRequest);
					}
				} else {
					urlNode.value = util.EMPTY_RESOURCE;
				}
			}));
		}
	}

	async processSrcset(resourceElements, baseURI, options, resources, batchRequest, displayedSrcsetElements = new Set()) {
		await Promise.all(Array.from(resourceElements).map(async resourceElement => {
			const originSrcset = resourceElement.getAttribute("srcset");
			const srcset = util.parseSrcset(originSrcset);
			if (options.saveOriginalURLs && !isDataURL(originSrcset)) {
				resourceElement.setAttribute("data-sf-original-srcset", originSrcset);
			}
			if (options.blockImages && options.linkBlockedImages) {
				const newSrcset = srcset
					.map(srcsetValue => Object.assign({}, srcsetValue, { url: getLinkedImageURL(resourceElement, normalizeURL(srcsetValue.url), baseURI, options) }))
					.filter(srcsetValue => srcsetValue.url)
					.map(srcsetValue => serializeSrcset([srcsetValue]))
					.join(", ");
				if (newSrcset) {
					resourceElement.setAttribute("srcset", newSrcset);
				} else {
					resourceElement.removeAttribute("srcset");
					resourceElement.removeAttribute("sizes");
				}
			} else if (!options.blockImages && (!options.removeAlternativeImages || displayedSrcsetElements.has(resourceElement))) {
				const srcsetValues = await Promise.all(srcset.map(async srcsetValue => {
					let resourceURL = normalizeURL(srcsetValue.url);
					if (!testIgnoredPath(resourceURL)) {
						if (testValidPath(resourceURL)) {
							try {
								resourceURL = util.resolveURL(resourceURL, baseURI);
								// eslint-disable-next-line no-unused-vars
							} catch (error) {
								// ignored
							}
							if (testValidURL(resourceURL)) {
								return this.processImageSrcset(resourceURL, srcsetValue, resources, batchRequest, resourceElement);
							} else {
								return "";
							}
						} else {
							return "";
						}
					} else {
						return serializeSrcset([Object.assign({}, srcsetValue, { url: resourceURL })]);
					}
				}));
				const newSrcset = srcsetValues.filter(srcsetValue => srcsetValue).join(", ");
				if (newSrcset) {
					resourceElement.setAttribute("srcset", newSrcset);
				} else {
					resourceElement.removeAttribute("srcset");
					resourceElement.removeAttribute("sizes");
					if (resourceElement.tagName.toUpperCase() == "IMG" && resourceElement.getAttribute("src") == null) {
						resourceElement.setAttribute("src", util.EMPTY_RESOURCE);
					}
				}
			} else {
				resourceElement.removeAttribute("srcset");
				resourceElement.removeAttribute("sizes");
			}
		}));
	}

	setAttributeEmpty(resourceElement, attributeName, expectedType) {
		if (expectedType == "video" || expectedType == "audio") {
			resourceElement.removeAttribute(attributeName);
		} else {
			resourceElement.setAttribute(attributeName, util.EMPTY_RESOURCE);
		}
	}

	async resizeCanvasImages(doc, canvases, options) {
		if (canvases && options.imageReductionFactor > 1) {
			await Promise.all(canvases.map(async canvasData => {
				if (canvasData && canvasData.dataURI) {
					canvasData.dataURI = await resizeImage(doc, canvasData.dataURI, options);
				}
			}));
		}
	}

	setBackgroundImage(element, url, style) {
		element.style.setProperty("background-blend-mode", "normal", "important");
		element.style.setProperty("background-clip", "content-box", "important");
		element.style.setProperty("background-position", style && style["background-position"] ? style["background-position"] : "center", "important");
		element.style.setProperty("background-color", style && style["background-color"] ? style["background-color"] : "transparent", "important");
		element.style.setProperty("background-image", url, "important");
		element.style.setProperty("background-size", style && style["background-size"] ? style["background-size"] : "100% 100%", "important");
		element.style.setProperty("background-origin", "content-box", "important");
		element.style.setProperty("background-repeat", "no-repeat", "important");
		element.style.setProperty("background-attachment", "scroll", "important");
	}

	async getStylesheetContent(resourceURL, options, stylesheetReferrer = {}) {
		const content = await util.getContent(resourceURL, {
			inline: !options.compressContent,
			maxResourceSize: options.maxResourceSize,
			maxResourceSizeEnabled: options.maxResourceSizeEnabled,
			validateTextContentType: true,
			frameId: options.frameId,
			documentURL: options.documentURL,
			charset: options.charset,
			resourceReferrer: options.resourceReferrer,
			stylesheetURL: stylesheetReferrer.stylesheetURL,
			stylesheetReferrerPolicy: stylesheetReferrer.stylesheetReferrerPolicy,
			baseURI: options.baseURI,
			blockMixedContent: options.blockMixedContent,
			expectedType: "stylesheet",
			acceptHeaders: options.acceptHeaders,
			networkTimeout: options.networkTimeout,
			manifestEntries: options.manifestEntries
		});
		if (!(matchCharsetEquals(content.data, content.charset) || matchCharsetEquals(content.data, options.charset))) {
			options = Object.assign({}, options, { charset: getCharset(content.data) });
			return util.getContent(resourceURL, {
				inline: !options.compressContent,
				maxResourceSize: options.maxResourceSize,
				maxResourceSizeEnabled: options.maxResourceSizeEnabled,
				validateTextContentType: true,
				frameId: options.frameId,
				documentURL: options.documentURL,
				charset: options.charset,
				resourceReferrer: options.resourceReferrer,
				stylesheetURL: stylesheetReferrer.stylesheetURL,
				stylesheetReferrerPolicy: stylesheetReferrer.stylesheetReferrerPolicy,
				baseURI: options.baseURI,
				blockMixedContent: options.blockMixedContent,
				expectedType: "stylesheet",
				acceptHeaders: options.acceptHeaders,
				networkTimeout: options.networkTimeout
			});
		} else {
			return content;
		}
	}

	getLiveStylesheetContent(element, options) {
		const linkIndex = element.getAttribute(util.LINK_STYLESHEET_ATTRIBUTE_NAME);
		if (options.linkStylesheets && linkIndex !== null) {
			const liveElement = options.linkStylesheets[Number(linkIndex)];
			if (liveElement && liveElement.href == element.href) {
				try {
					const cssRules = liveElement.sheet && liveElement.sheet.cssRules;
					if (cssRules && cssRules.length) {
						return Array.from(cssRules).map(cssRule => cssRule.cssText).join("\n");
					}
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					// ignored
				}
			}
		}
	}

	processShortcutIcons(doc) {
		let shortcutIcon = findShortcutIcon(Array.from(doc.querySelectorAll("link[href][rel=\"shortcut icon\"]")));
		if (!shortcutIcon) {
			shortcutIcon = findShortcutIcon(Array.from(doc.querySelectorAll("link[href][rel=\"icon\"]")));
		}
		if (!shortcutIcon) {
			shortcutIcon = findShortcutIcon(Array.from(doc.querySelectorAll("link[href][rel*=\"icon\"]")));
			if (shortcutIcon) {
				shortcutIcon.rel = "shortcut icon";
			}
		}
		if (shortcutIcon) {
			doc.querySelectorAll("link[href][rel*=\"icon\"]").forEach(linkElement => {
				if (linkElement != shortcutIcon) {
					linkElement.remove();
				}
			});
		}
	}

	closeStylesheetContent(content) {
		return closeStylesheetContent(content);
	}

	testStylesheetElement(element) {
		const type = (element.getAttribute("type") || "").toLowerCase();
		return !type || (element.localName == STYLE_TAG_NAME ? type : type.split(";")[0].trim()) == CSS_CONTENT_TYPE;
	}

	replacePseudoClassDefined(stylesheet) {
		cssTree.walk(stylesheet, {
			enter: function (node, item, list) {
				if (node.type == "PseudoClassSelector" && node.name.toLowerCase() == DEFINED_PSEUDO_CLASS_NAME) {
					if (testPseudoElementPrecedes(item)) {
						list.remove(item);
					} else {
						list.replace(item, cssTree.parse(DEFINED_PSEUDO_CLASS_REPLACEMENT, { context: "selector" }).children.head);
					}
				}
			}
		});
	}

	replaceResourceURLSelectors(doc, stylesheets, resourceURLs) {
		const selectorNodes = new Set();
		stylesheets.forEach(({ stylesheet }) => stylesheet && cssTree.walk(stylesheet, {
			visit: "AttributeSelector",
			enter: node => {
				if (node.matcher && RESOURCE_URL_ATTRIBUTE_NAMES.includes(decodeName(node.name.name))) {
					selectorNodes.add(node);
				}
			}
		}));
		const testElement = doc.createElement("span");
		const selectorIndexes = new Map();
		selectorNodes.forEach(node => {
			const selector = cssTree.generate(node);
			if (testValidSelector(testElement, selector)) {
				if (!selectorIndexes.has(selector)) {
					selectorIndexes.set(selector, selectorIndexes.size);
				}
				Object.assign(node, {
					name: { type: "Identifier", name: RESOURCE_URL_SELECTOR_ATTRIBUTE_NAME },
					matcher: "~=",
					value: { type: "String", value: String(selectorIndexes.get(selector)) },
					flags: null
				});
			}
		});
		resourceURLs.forEach((urls, element) => {
			urls.forEach((url, attributeName) => testElement.setAttribute(attributeName, url));
			const indexes = Array.from(selectorIndexes).filter(([selector]) => testElement.matches(selector)).map(([, index]) => index);
			if (indexes.length) {
				element.setAttribute(RESOURCE_URL_SELECTOR_ATTRIBUTE_NAME, indexes.join(" "));
			} else {
				element.removeAttribute(RESOURCE_URL_SELECTOR_ATTRIBUTE_NAME);
			}
			urls.forEach((url, attributeName) => testElement.removeAttribute(attributeName));
		});
	}

	resolveStylesheetURLs(stylesheet, baseURI, workStylesheet, stylesheetReferrer, stylesheetReferrers) {
		recoverFontFaceSources(stylesheet);
		replaceImageSetStrings(stylesheet);
		const urls = getUrlFunctions(stylesheet);
		const workDocument = workStylesheet.ownerDocument;
		if (urls.length && workDocument && workDocument.head) {
			workDocument.head.appendChild(workStylesheet);
		}
		urls.map(urlNode => {
			const originalResourceURL = urlNode.value;
			let resourceURL = normalizeURL(originalResourceURL);
			if (!testIgnoredPath(resourceURL)) {
				workStylesheet.textContent = "tmp { content:\"" + resourceURL + "\"}";
				if (workStylesheet.sheet && workStylesheet.sheet.cssRules) {
					resourceURL = util.removeQuotes(workStylesheet.sheet.cssRules[0].style.getPropertyValue("content"));
				}
				if (!testIgnoredPath(resourceURL)) {
					if (!resourceURL || testValidPath(resourceURL)) {
						let resolvedURL;
						if (originalResourceURL.trim() && !originalResourceURL.startsWith("#")) {
							try {
								resolvedURL = util.resolveURL(resourceURL, baseURI);
								// eslint-disable-next-line no-unused-vars
							} catch (error) {
								// ignored
							}
						}
						if (testValidURL(resolvedURL)) {
							urlNode.value = resolvedURL + getURLHash(originalResourceURL);
							if (stylesheetReferrer && stylesheetReferrers && !stylesheetReferrers.has(normalizeURL(resolvedURL))) {
								stylesheetReferrers.set(normalizeURL(resolvedURL), stylesheetReferrer);
							}
						}
					} else {
						urlNode.value = util.EMPTY_RESOURCE;
					}
				}
			}
		});
		workStylesheet.remove();
	}

	async removeAlternativeFonts(doc, stylesheets, fonts, fontTests) {
		const fontsDetails = this.createFontsDetailsInfo();
		// Share parsing across sheets, but release embedded payloads when this pass finishes.
		const sourceLists = new Map();
		const stats = { rules: { processed: 0, discarded: 0 }, fonts: { processed: 0, discarded: 0 } };
		const ruleScopes = new Map();
		getStylesheetsInCascadeOrder(stylesheets).forEach(({ stylesheetInfo, index: sheetIndex }) => {
			if (stylesheetInfo.stylesheet) {
				if (stylesheetInfo.scope) {
					cssTree.walk(stylesheetInfo.stylesheet, { visit: "Atrule", enter: node => ruleScopes.set(node, stylesheetInfo.scope) });
				}
				const cssRules = stylesheetInfo.stylesheet.children;
				if (cssRules) {
					stats.rules.processed += cssRules.size;
					stats.rules.discarded += cssRules.size;
					if (stylesheetInfo.mediaText && stylesheetInfo.mediaText != MEDIA_ALL) {
						const mediaFontsDetails = this.createFontsDetailsInfo();
						fontsDetails.medias.set("media-" + sheetIndex + "-" + stylesheetInfo.mediaText, mediaFontsDetails);
						this.getFontsDetails(doc, cssRules, sheetIndex, mediaFontsDetails, sourceLists);
					} else {
						this.getFontsDetails(doc, cssRules, sheetIndex, fontsDetails, sourceLists);
					}
				}
			}
		});
		processFontDetails(fontsDetails, fonts);
		this.markRepeatedFontFaceRules(fontsDetails, ruleScopes, new Map());
		await Promise.all([...stylesheets].map(async ([, stylesheetInfo], sheetIndex) => {
			if (stylesheetInfo.stylesheet) {
				const cssRules = stylesheetInfo.stylesheet.children;
				const media = stylesheetInfo.mediaText;
				if (cssRules) {
					if (media && media != MEDIA_ALL) {
						await this.processFontFaceRules(cssRules, sheetIndex, fontsDetails.medias.get("media-" + sheetIndex + "-" + media), fonts, fontTests, stats);
					} else {
						await this.processFontFaceRules(cssRules, sheetIndex, fontsDetails, fonts, fontTests, stats);
					}
					stats.rules.discarded -= cssRules.size;
				}
			}
		}));
		return stats;
	}

	markRepeatedFontFaceRules(fontsDetails, ruleScopes, scopeIds) {
		const lastRules = new Map();
		fontsDetails.fonts.forEach((fontInfo, ruleData) => {
			const scope = ruleScopes.get(ruleData);
			if (scope && !scopeIds.has(scope)) {
				scopeIds.set(scope, scopeIds.size + 1);
			}
			// Keep large source strings out of compound keys without weakening exact-source equality.
			const ruleKey = (scope ? scopeIds.get(scope) : 0) + " " + this.getFontKey(ruleData);
			let sourceRules = lastRules.get(ruleKey);
			if (!sourceRules) {
				sourceRules = new Map();
				lastRules.set(ruleKey, sourceRules);
			}
			// Preserve the old concatenated key's coercion, including an absent src.
			const sourceKey = String(this.getPropertyValue(ruleData, "src"));
			const previousRuleData = sourceRules.get(sourceKey);
			if (previousRuleData) {
				fontsDetails.repeatedFonts.add(previousRuleData);
			}
			sourceRules.set(sourceKey, ruleData);
		});
		fontsDetails.medias.forEach(mediaFontsDetails => this.markRepeatedFontFaceRules(mediaFontsDetails, ruleScopes, scopeIds));
		fontsDetails.supports.forEach(supportsFontsDetails => this.markRepeatedFontFaceRules(supportsFontsDetails, ruleScopes, scopeIds));
		fontsDetails.layers.forEach(layerFontsDetails => this.markRepeatedFontFaceRules(layerFontsDetails, ruleScopes, scopeIds));
	}

	async processFontFaceRules(cssRules, sheetIndex, fontsDetails, fonts, fontTests, stats) {
		const removedRules = [];
		let mediaIndex = 0, supportsIndex = 0, layerIndex = 0;
		for (let cssRule = cssRules.head; cssRule; cssRule = cssRule.next) {
			const ruleData = cssRule.data;
			if (ruleData.type == "Atrule" && ruleData.name == "media" && ruleData.block && ruleData.block.children && ruleData.prelude) {
				const mediaText = cssTree.generate(ruleData.prelude);
				await this.processFontFaceRules(ruleData.block.children, sheetIndex, fontsDetails.medias.get("media-" + sheetIndex + "-" + mediaIndex + "-" + mediaText), fonts, fontTests, stats);
				mediaIndex++;
			} else if (ruleData.type == "Atrule" && ruleData.name == "supports" && ruleData.block && ruleData.block.children && ruleData.prelude) {
				const supportsText = cssTree.generate(ruleData.prelude);
				await this.processFontFaceRules(ruleData.block.children, sheetIndex, fontsDetails.supports.get("supports-" + sheetIndex + "-" + supportsIndex + "-" + supportsText), fonts, fontTests, stats);
				supportsIndex++;
			} else if (ruleData.type == "Atrule" && ruleData.name == "layer" && ruleData.block && ruleData.block.children && ruleData.prelude) {
				const layerText = cssTree.generate(ruleData.prelude);
				await this.processFontFaceRules(ruleData.block.children, sheetIndex, fontsDetails.layers.get("layer-" + sheetIndex + "-" + layerIndex + "-" + layerText), fonts, fontTests, stats);
				layerIndex++;
			} else if (ruleData.type == "Atrule" && ruleData.name == "font-face") {
				const fontInfo = fontsDetails.fonts.get(ruleData);
				if (fontInfo) {
					if (fontsDetails.repeatedFonts.has(ruleData)) {
						removedRules.push(cssRule);
					} else {
						const keptRule = await this.processFontFaceRule(ruleData, fontInfo, fonts, fontTests, stats);
						if (!keptRule) {
							removedRules.push(cssRule);
						}
					}
				} else {
					removedRules.push(cssRule);
				}
			}
		}
		removedRules.forEach(cssRule => cssRules.remove(cssRule));
	}

	groupDuplicateFonts() {
	}

	groupDuplicateImages() {
	}

	getFontsDetails(doc, cssRules, sheetIndex, mediaFontsDetails, sourceLists = new Map()) {
		let mediaIndex = 0, supportsIndex = 0, layerIndex = 0;
		cssRules.forEach(ruleData => {
			if (ruleData.type == "Atrule" && ruleData.name == "media" && ruleData.block && ruleData.block.children && ruleData.prelude) {
				const mediaText = cssTree.generate(ruleData.prelude);
				const fontsDetails = this.createFontsDetailsInfo();
				mediaFontsDetails.medias.set("media-" + sheetIndex + "-" + mediaIndex + "-" + mediaText, fontsDetails);
				mediaIndex++;
				this.getFontsDetails(doc, ruleData.block.children, sheetIndex, fontsDetails, sourceLists);
			} else if (ruleData.type == "Atrule" && ruleData.name == "supports" && ruleData.block && ruleData.block.children && ruleData.prelude) {
				const supportsText = cssTree.generate(ruleData.prelude);
				const fontsDetails = this.createFontsDetailsInfo();
				mediaFontsDetails.supports.set("supports-" + sheetIndex + "-" + supportsIndex + "-" + supportsText, fontsDetails);
				supportsIndex++;
				this.getFontsDetails(doc, ruleData.block.children, sheetIndex, fontsDetails, sourceLists);
			} else if (ruleData.type == "Atrule" && ruleData.name == "layer" && ruleData.block && ruleData.block.children && ruleData.prelude) {
				const layerText = cssTree.generate(ruleData.prelude);
				const fontsDetails = this.createFontsDetailsInfo();
				mediaFontsDetails.layers.set("layer-" + sheetIndex + "-" + layerIndex + "-" + layerText, fontsDetails);
				layerIndex++;
				this.getFontsDetails(doc, ruleData.block.children, sheetIndex, fontsDetails, sourceLists);
			} else if (ruleData.type == "Atrule" && ruleData.name == "font-face" && ruleData.block && ruleData.block.children) {
				const src = this.getPropertyValue(ruleData, "src");
				// Reuse the source list for this exact src text; otherwise split its url()/local()
				// entries once, so repeated faces do not reparse the same embedded font payload.
				let fontInfo = sourceLists.get(src);
				if (!fontInfo) {
					fontInfo = [];
					if (src) {
						const fontSources = src.match(REGEXP_URL_FUNCTION);
						if (fontSources) {
							fontSources.forEach(fontSource => {
								const source = fontSource.match(REGEXP_FONT_SRC)[1];
								// Keep the last occurrence of each source, in reverse CSS order,
								// matching the later selector's backwards scan and final reversal.
								if (fontInfo.includes(source)) {
									fontInfo.splice(fontInfo.indexOf(source), 1);
								}
								fontInfo.unshift(source);
							});
						}
					}
					sourceLists.set(src, fontInfo);
				}
				// Selection reverses and edits these lists; rules must not mutate the cached list.
				mediaFontsDetails.fonts.set(ruleData, fontInfo.slice());
			}
		});
	}

	createFontsDetailsInfo() {
		return {
			fonts: new Map(),
			medias: new Map(),
			supports: new Map(),
			layers: new Map(),
			repeatedFonts: new Set()
		};
	}

	getFontFacesGlyphRanges(stylesheets, options) {
		const familiesRanges = new Map();
		(options.usedFontsCharacters || []).forEach(([fontFamily, , ranges, unknown]) => {
			let familyRanges = familiesRanges.get(fontFamily);
			if (!familyRanges) {
				familyRanges = { ranges: [], unknown: false };
				familiesRanges.set(fontFamily, familyRanges);
			}
			familyRanges.ranges.push(...(ranges || []));
			familyRanges.unknown = familyRanges.unknown || Boolean(unknown);
		});
		const fontFaces = [];
		stylesheets.forEach(stylesheetInfo => {
			if (stylesheetInfo.stylesheet && stylesheetInfo.stylesheet.children) {
				forEachFontFaceRule(stylesheetInfo.stylesheet.children, ruleData => {
					const fontFamily = normalizeFontFamily(this.getPropertyValue(ruleData, "font-family"));
					const familyRanges = fontFamily && familiesRanges.get(fontFamily);
					fontFaces.push({ urlNodes: getUrlFunctions(ruleData), ranges: familyRanges && !familyRanges.unknown ? familyRanges.ranges : null });
				});
			}
		});
		return fontFaces;
	}

	getFontKey(ruleData) {
		return JSON.stringify([
			normalizeFontFamily(this.getPropertyValue(ruleData, "font-family")),
			getFontWeight(this.getPropertyValue(ruleData, "font-weight") || "400"),
			this.getPropertyValue(ruleData, "font-style") || "normal",
			this.getPropertyValue(ruleData, "unicode-range"),
			getFontStretch(this.getPropertyValue(ruleData, "font-stretch")),
			this.getPropertyValue(ruleData, "font-width"),
			this.getPropertyValue(ruleData, "font-variant") || "normal",
			this.getPropertyValue(ruleData, "font-feature-settings"),
			this.getPropertyValue(ruleData, "font-variation-settings"),
			this.getPropertyValue(ruleData, "ascent-override"),
			this.getPropertyValue(ruleData, "descent-override"),
			this.getPropertyValue(ruleData, "line-gap-override"),
			this.getPropertyValue(ruleData, "size-adjust")
		]);
	}

	getPropertyValue(ruleData, propertyName) {
		let value;
		if (ruleData.block.children) {
			ruleData.block.children.forEach(node => {
				if (node.property == propertyName) {
					try {
						// Reuse the IE-hack check's serialization: src can contain megabytes of font data.
						const generated = cssTree.generate(node.value);
						if (!generated.match(/\\9$/)) {
							value = generated;
						}
					} catch {
						// A broken last declaration still overrides earlier ones, as before.
						value = undefined;
					}
				}
			});
		}
		return value;
	}
}

// Resource metadata belongs to this capture; cached records never carry a rule's mutable valid flag.
function processFontDetails(fontsDetails, fontResources, sourceDetails = new Map()) {
	fontsDetails.fonts.forEach((fontInfo, fontKey) => {
		fontsDetails.fonts.set(fontKey, fontInfo.map(fontSource => {
			// Clone on both paths so one rule's fallback result cannot affect another rule.
			if (sourceDetails.has(fontSource)) {
				return { ...sourceDetails.get(fontSource) };
			}
			const fontFormatMatch = fontSource.match(REGEXP_FONT_FORMAT_VALUE);
			const fontTechMatch = fontSource.match(REGEXP_FONT_TECH_VALUE);
			let fontFormat, fontTech;
			const fontUrl = getURL(fontSource);
			if (fontFormatMatch && fontFormatMatch[1]) {
				fontFormat = fontFormatMatch[1].replace(REGEXP_SIMPLE_QUOTES_STRING, "$1").replace(REGEXP_DOUBLE_QUOTES_STRING, "$1").toLowerCase();
				const fontFormatSupportsMatch = fontFormat.match(REGEXP_FONT_FORMAT_SUPPORTS);
				if (fontFormatSupportsMatch) {
					fontFormat = fontFormatSupportsMatch[1];
					fontTech = fontFormatSupportsMatch[2];
				}
			}
			if (fontTechMatch && fontTechMatch[1]) {
				fontTech = fontTechMatch[1].toLowerCase();
			}
			if (!fontFormat) {
				const fontFormatMatch = fontSource.match(REGEXP_URL_FUNCTION_WOFF);
				if (fontFormatMatch && fontFormatMatch[1]) {
					fontFormat = fontFormatMatch[1];
				} else {
					const fontFormatMatch = fontSource.match(REGEXP_URL_FUNCTION_WOFF_ALT);
					if (fontFormatMatch && fontFormatMatch[1]) {
						fontFormat = fontFormatMatch[1];
					}
				}
			}
			if (!fontFormat && fontUrl) {
				const fontFormatMatch = fontUrl.match(REGEXP_FONT_FORMAT);
				if (fontFormatMatch && fontFormatMatch[1]) {
					fontFormat = fontFormatMatch[1];
				}
			}
			let sourceInfo;
			if (fontResources) {
				const fontResource = Array.from(fontResources.values()).find(info => info.name == fontUrl);
				sourceInfo = { src: fontSource.match(REGEXP_FONT_SRC)[1], fontUrl, format: fontFormat, tech: fontTech, contentType: fontResource && fontResource.contentType };
			} else {
				sourceInfo = { src: fontSource.match(REGEXP_FONT_SRC)[1], fontUrl, format: fontFormat, tech: fontTech };
			}
			sourceDetails.set(fontSource, sourceInfo);
			return { ...sourceInfo };
		}));
	});
	if (fontResources) {
		fontsDetails.medias.forEach(mediaFontsDetails => processFontDetails(mediaFontsDetails, fontResources, sourceDetails));
		fontsDetails.supports.forEach(supportsFontsDetails => processFontDetails(supportsFontsDetails, fontResources, sourceDetails));
		fontsDetails.layers.forEach(layerFontsDetails => processFontDetails(layerFontsDetails, fontResources, sourceDetails));
	} else {
		fontsDetails.medias.forEach(mediaFontsDetails => processFontDetails(mediaFontsDetails, undefined, sourceDetails));
		fontsDetails.supports.forEach(supportsFontsDetails => processFontDetails(supportsFontsDetails, undefined, sourceDetails));
		fontsDetails.layers.forEach(layerFontsDetails => processFontDetails(layerFontsDetails, undefined, sourceDetails));
	}
}

function getUpdatedResourceContent(resourceURL, options) {
	if (options.rootDocument && options.updatedResources[resourceURL]) {
		options.updatedResources[resourceURL].retrieved = true;
		return options.updatedResources[resourceURL].content;
	}
}

function keepDisplayedSrcsets(doc, baseURI, options) {
	const imgElements = new Set();
	if (options.images) {
		doc.querySelectorAll("img[" + util.IMAGE_ATTRIBUTE_NAME + "]").forEach(imgElement => {
			const imageData = options.images[Number(imgElement.getAttribute(util.IMAGE_ATTRIBUTE_NAME))];
			const currentSrc = imageData && imageData.currentSrc;
			if (currentSrc && !isDataURL(currentSrc) && imgElement.getAttribute("src") != util.EMPTY_RESOURCE) {
				const ownerElements = [];
				const parentElement = imgElement.parentElement;
				if (parentElement && parentElement.tagName.toUpperCase() == "PICTURE") {
					ownerElements.push(...Array.from(parentElement.querySelectorAll(":scope > source[srcset]")));
				}
				if (imgElement.getAttribute("srcset")) {
					ownerElements.push(imgElement);
				}
				let candidate;
				const ownerElement = ownerElements.find(ownerElement => {
					candidate = getDisplayedCandidate(ownerElement.getAttribute("srcset"), currentSrc, baseURI);
					return candidate;
				});
				if (candidate && (candidate.w || candidate.d !== undefined)) {
					imgElement.setAttribute("srcset", serializeSrcset([{ url: currentSrc, w: candidate.w, h: candidate.h, d: candidate.d }]));
					const sizes = candidate.w && ownerElement.getAttribute("sizes");
					if (sizes) {
						imgElement.setAttribute("sizes", sizes);
					} else {
						imgElement.removeAttribute("sizes");
					}
					imgElements.add(imgElement);
				}
			}
		});
	}
	return imgElements;
}

function getDisplayedCandidate(srcset, currentSrc, baseURI) {
	try {
		return util.parseSrcset(srcset).find(candidate => {
			try {
				return util.resolveURL(candidate.url, baseURI) == currentSrc;
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				return false;
			}
		});
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function getEmbeddedSVGSelectors(attributeName) {
	return [...EMBEDDED_SVG_TYPE_SELECTORS, "[" + attributeName + "*=\".svg\"]"];
}

function getEmbeddedPDFSelectors(attributeName) {
	return [...EMBEDDED_PDF_TYPE_SELECTORS, "[" + attributeName + "*=\".pdf\"]"];
}

function getEmbeddedResourceSelectors(attributeName) {
	return [
		...getEmbeddedSVGSelectors(attributeName),
		...getEmbeddedPDFSelectors(attributeName),
		...EMBEDDED_DATA_URI_PREFIXES.map(prefix => "[" + attributeName + "^=\"" + prefix + "\" i]")
	];
}

function setEmbeddedResourceType(element, contentType, typeReplaced) {
	if (testEmbeddedElement(element)) {
		const type = getContentTypeName(contentType);
		const elementType = element.getAttribute(TYPE_ATTRIBUTE_NAME);
		if ((EMBEDDED_CONTENT_TYPES.includes(type) || testEmbeddedImageContentType(type)) && (!elementType || (typeReplaced && getContentTypeName(elementType) != type))) {
			element.setAttribute(TYPE_ATTRIBUTE_NAME, type);
		}
	}
}

function testEmbeddedElement(element) {
	return EMBEDDED_TAG_NAMES.includes(element.tagName.toUpperCase());
}

function testEmbeddedImageElement(element) {
	if (testEmbeddedElement(element)) {
		const attributeName = getEmbeddedAttributeName(element);
		const url = element.getAttribute(attributeName);
		if (url && !element.matches(getEmbeddedResourceSelectors(attributeName).join(","))) {
			const contentType = element.getAttribute(TYPE_ATTRIBUTE_NAME) || (isDataURL(url) && getDataURIContentType(url));
			return contentType ? testEmbeddedImageContentType(contentType) : REGEXP_EMBEDDED_IMAGE_URL.test(url);
		}
	}
	return false;
}

function testEmbeddedImageContentType(contentType) {
	return REGEXP_EMBEDDED_IMAGE_CONTENT_TYPE.test(getContentTypeName(contentType));
}

function getEmbeddedImageElements(doc, selector) {
	return Array.from(doc.querySelectorAll(selector)).filter(testEmbeddedImageElement);
}

function getEmbeddedAttributeName(element) {
	return element.tagName.toUpperCase() == "OBJECT" ? "data" : "src";
}

function displayObjectFallback(element) {
	const fallbackDisplayed = element.tagName.toUpperCase() == "OBJECT" && !element.hasAttribute(util.DISPLAYED_OBJECT_ATTRIBUTE_NAME) &&
		Boolean(element.querySelector(":not(param)") || element.textContent.trim());
	if (fallbackDisplayed) {
		element.removeAttribute("data");
		element.removeAttribute(TYPE_ATTRIBUTE_NAME);
	}
	return fallbackDisplayed;
}

function getContentTypeName(contentType) {
	return (contentType || "").split(";")[0].trim().toLowerCase();
}

async function processEmbeddedDataURIs(doc) {
	await Promise.all(Array.from(doc.querySelectorAll(EMBEDDED_DATA_URI_SELECTOR)).map(async element => {
		const attributeName = getEmbeddedAttributeName(element);
		const dataURI = element.getAttribute(attributeName);
		const content = await getScriptlessEmbeddedDataURI(dataURI);
		if (content != dataURI) {
			element.setAttribute(attributeName, content);
		}
		setEmbeddedResourceType(element, getDataURIContentType(content), true);
	}));
}

async function getScriptlessEmbeddedDataURI(dataURI) {
	const hashIndex = dataURI.indexOf("#");
	const hash = hashIndex == -1 ? "" : dataURI.substring(hashIndex);
	const content = (hashIndex == -1 ? dataURI : dataURI.substring(0, hashIndex)).replace(REGEXP_URL_REMOVED_CHARACTERS, "");
	const dataIndex = content.indexOf(",");
	const mediaType = content.substring(0, dataIndex);
	try {
		const signatureBytes = getDataURIBytes(content, DATA_URI_SIGNATURE_MAX_LENGTH);
		if (testMarkupContent(signatureBytes)) {
			const svgContent = getScriptlessSVGContent(getDataURIBytes(content), getContentTypeCharset(mediaType));
			if (svgContent) {
				return await toDataURI(svgContent, EMBEDDED_SVG_CONTENT_TYPE) + hash;
			}
		} else if (testPDFContent(signatureBytes)) {
			if (getContentTypeName(getDataURIContentType(content)) == EMBEDDED_PDF_CONTENT_TYPE) {
				return dataURI;
			} else {
				return DATA_URI_PREFIX + EMBEDDED_PDF_CONTENT_TYPE + (REGEXP_BASE64_DATA_URI.test(mediaType) ? DATA_URI_BASE64_SUFFIX : "") + content.substring(dataIndex) + hash;
			}
		} else if (testEmbeddedImageContentType(getDataURIContentType(content))) {
			return dataURI;
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
	return util.EMPTY_RESOURCE;
}

function getScriptlessEmbeddedContent(content, contentType) {
	const bytes = content instanceof Uint8Array ? content : new Uint8Array(content);
	if (testMarkupContent(bytes)) {
		let svgContent;
		try {
			svgContent = getScriptlessSVGContent(bytes, getContentTypeCharset(contentType));
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		if (svgContent) {
			return { content: new TextEncoder().encode(svgContent), contentType: EMBEDDED_SVG_CONTENT_TYPE, extension: EMBEDDED_SVG_EXTENSION };
		}
	} else if (testPDFContent(bytes)) {
		return { content, contentType: EMBEDDED_PDF_CONTENT_TYPE, extension: EMBEDDED_PDF_EXTENSION };
	} else if (testEmbeddedImageContentType(contentType)) {
		return { content, contentType, extension: util.getContentTypeExtension(getContentTypeName(contentType)) || EMBEDDED_IMAGE_EXTENSION };
	}
}

async function getScriptlessResourceContent(content, extension) {
	const { data } = content;
	if (typeof data == "string") {
		if (getContentTypeName(getDataURIContentType(data)) == EMBEDDED_SVG_CONTENT_TYPE) {
			let svgContent;
			try {
				svgContent = getScriptlessSVGContent(getDataURIBytes(data), getContentTypeCharset(data.substring(0, data.indexOf(","))));
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				// ignored
			}
			content.data = svgContent ? await toDataURI(svgContent, EMBEDDED_SVG_CONTENT_TYPE) : util.EMPTY_RESOURCE;
		}
	} else if (data && extension == EMBEDDED_SVG_EXTENSION) {
		let svgContent;
		try {
			svgContent = getScriptlessSVGContent(data instanceof Uint8Array ? data : new Uint8Array(data), getContentTypeCharset(content.contentType));
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		content.data = svgContent ? new TextEncoder().encode(svgContent) : undefined;
	}
	return content;
}

function getContentTypeCharset(contentType) {
	const match = (contentType || "").match(REGEXP_CONTENT_TYPE_CHARSET);
	return match ? match[1] : "";
}

function testMarkupContent(bytes) {
	const maxIndex = Math.min(bytes.length, MARKUP_SIGNATURE_MAX_OFFSET);
	let index = 0;
	while (index < maxIndex && MARKUP_PREFIX_BYTES.includes(bytes[index])) {
		index++;
	}
	return bytes[index] == MARKUP_START_BYTE;
}

function testPDFContent(bytes) {
	const maxIndex = Math.min(bytes.length, PDF_SIGNATURE_MAX_OFFSET) - PDF_SIGNATURE.length;
	for (let index = 0; index <= maxIndex; index++) {
		if (PDF_SIGNATURE.every((byte, byteIndex) => bytes[index + byteIndex] == byte)) {
			return true;
		}
	}
	return false;
}

function getScriptlessSVGContent(bytes, charset) {
	const svgDoc = util.parseXMLContent(decodeSVGContent(bytes, charset));
	const rootElement = svgDoc.documentElement;
	if (rootElement && rootElement.localName == "svg" && rootElement.namespaceURI == SVG_NAMESPACE && !svgDoc.querySelector(XML_PARSER_ERROR_SELECTOR)) {
		svgDoc.querySelectorAll(SVG_SCRIPT_ELEMENTS_SELECTOR).forEach(element => element.remove());
		Array.from(svgDoc.querySelectorAll("*")).filter(testEventAnimation).forEach(element => element.remove());
		const elements = Array.from(svgDoc.querySelectorAll("*"));
		const linkElements = new Set(elements.filter(element => SVG_LINK_ELEMENT_NAMES.includes(element.localName.toLowerCase())));
		const linkIds = new Set(Array.from(linkElements).flatMap(element => [element.getAttribute("id"), element.getAttributeNS(XML_NAMESPACE, "id")]).filter(id => id));
		elements.forEach(element => {
			const dataURIsRemoved = linkElements.has(element) || testLinkAnimation(element, linkElements, linkIds);
			Array.from(element.attributes).forEach(attribute => {
				const localName = attribute.localName || attribute.name;
				if (REGEXP_EVENT_ATTRIBUTE_NAME.test(localName.toLowerCase()) || testScriptURIs(attribute.value, dataURIsRemoved)) {
					element.removeAttributeNS(attribute.namespaceURI, localName);
				}
			});
		});
		return rootElement.outerHTML;
	}
}

function testLinkAnimation(element, linkElements, linkIds) {
	if (SVG_ANIMATION_ELEMENT_NAMES.includes(element.localName.toLowerCase())) {
		const targetReferences = [element.getAttribute("href"), element.getAttributeNS(XLINK_NAMESPACE, "href")].map(reference => (reference || "").trim()).filter(reference => reference);
		return linkElements.has(element.parentElement) || targetReferences.some(targetReference => {
			let targetId = targetReference.substring(1);
			try {
				targetId = decodeURIComponent(targetId);
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				// ignored
			}
			return !targetReference.startsWith("#") || linkIds.has(targetId) || linkIds.has(targetReference.substring(1));
		});
	}
	return false;
}

function testAnimationElement(element) {
	return SVG_ANIMATION_ELEMENT_NAMES.includes(String(element.localName).toLowerCase());
}

function testEventAnimation(element) {
	return testAnimationElement(element) && REGEXP_EVENT_ATTRIBUTE_NAME.test((element.getAttribute(ANIMATION_TARGET_ATTRIBUTE_NAME) || "").trim().toLowerCase());
}

function testScriptURIs(value, dataURIsRemoved) {
	return value.includes(URL_SCHEME_SEPARATOR) && value.split(SCRIPT_URI_SEPARATOR).some(url => {
		if (url.includes(URL_SCHEME_SEPARATOR)) {
			try {
				const protocol = new URL(url.trim()).protocol;
				return protocol == JAVASCRIPT_URI_PROTOCOL || (dataURIsRemoved && protocol == DATA_URI_PROTOCOL);
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				// ignored
			}
		}
		return false;
	});
}

function getDataURIBytes(dataURI, maxLength) {
	const hashIndex = dataURI.indexOf("#");
	const content = (hashIndex == -1 ? dataURI : dataURI.substring(0, hashIndex)).replace(REGEXP_URL_REMOVED_CHARACTERS, "");
	const dataIndex = content.indexOf(",");
	const data = maxLength ? content.substring(dataIndex + 1, dataIndex + 1 + maxLength) : content.substring(dataIndex + 1);
	const bytes = getPercentDecodedBytes(new TextEncoder().encode(data));
	if (REGEXP_BASE64_DATA_URI.test(content.substring(0, dataIndex))) {
		let base64Data = new TextDecoder().decode(bytes).replace(REGEXP_WHITE_SPACE, "");
		if (maxLength) {
			base64Data = base64Data.substring(0, base64Data.length - base64Data.length % 4);
		}
		const binaryData = atob(base64Data);
		const decodedBytes = new Uint8Array(binaryData.length);
		for (let index = 0; index < binaryData.length; index++) {
			decodedBytes[index] = binaryData.charCodeAt(index);
		}
		return decodedBytes;
	} else {
		return bytes;
	}
}

function getPercentDecodedBytes(bytes) {
	const decodedBytes = new Uint8Array(bytes.length);
	let length = 0;
	for (let index = 0; index < bytes.length; index++) {
		const value = bytes[index] == PERCENT_BYTE ? String.fromCharCode(bytes[index + 1], bytes[index + 2]) : "";
		if (REGEXP_HEX_BYTE.test(value)) {
			decodedBytes[length] = parseInt(value, 16);
			index += 2;
		} else {
			decodedBytes[length] = bytes[index];
		}
		length++;
	}
	return decodedBytes.subarray(0, length);
}

function getDataURIContentType(dataURI) {
	const match = dataURI.match(REGEXP_DATA_URI_CONTENT_TYPE);
	return match ? match[1] : "";
}

function getTagSelector(tagName, selectors) {
	return selectors.map(selector => tagName + selector).join(", ");
}

function testValidSelector(element, selector) {
	try {
		element.matches(selector);
		return true;
	} catch {
		return false;
	}
}

function normalizeURL(url) {
	if (!url || url.startsWith(DATA_URI_PREFIX)) {
		return url;
	} else {
		return url.split("#")[0];
	}
}

function matchCharsetEquals(stylesheetContent = "", charset = UTF8_CHARSET) {
	const stylesheetCharset = getCharset(stylesheetContent);
	if (stylesheetCharset) {
		return stylesheetCharset == charset.toLowerCase();
	} else {
		return true;
	}
}

function getCharset(stylesheetContent = "") {
	const match = stylesheetContent.match(/^@charset\s+"([^"]*)";/i);
	if (match && match[1]) {
		return match[1].toLowerCase().trim();
	}
}

function removeFontFaceRules(cssRules) {
	const removedRules = [];
	for (let cssRule = cssRules.head; cssRule; cssRule = cssRule.next) {
		const ruleData = cssRule.data;
		if (ruleData.type == "Atrule" && decodeName(ruleData.name) == "font-face") {
			removedRules.push(cssRule);
		} else {
			const children = getNestedChildren(ruleData);
			if (children) {
				removeFontFaceRules(children);
			}
		}
	}
	removedRules.forEach(cssRule => cssRules.remove(cssRule));
}

function getUrlFunctions(declarationList) {
	return cssTree.findAll(declarationList, node => node.type == "Url");
}

function replaceImageSetStrings(stylesheet) {
	cssTree.walk(stylesheet, {
		visit: "Function",
		enter(functionNode) {
			if (IMAGE_SET_FUNCTION_NAMES.includes(decodeName(functionNode.name))) {
				functionNode.children.forEach(node => {
					if (node.type == "String") {
						node.type = "Url";
					}
				});
			}
		}
	});
}

function forEachFontFaceRule(cssRules, callback) {
	cssRules.forEach(ruleData => {
		if (ruleData.type == "Atrule" && ruleData.name == "import" && ruleData.prelude && ruleData.prelude.children && ruleData.prelude.children.head.data.importedChildren) {
			forEachFontFaceRule(ruleData.prelude.children.head.data.importedChildren, callback);
		} else if (ruleData.type == "Atrule" && decodeName(ruleData.name) == "font-face") {
			if (ruleData.block && ruleData.block.children) {
				callback(ruleData);
			}
		} else if (ruleData.type == "Atrule" && ruleData.block && ruleData.block.children) {
			forEachFontFaceRule(ruleData.block.children, callback);
		}
	});
}

function recoverFontFaceSources(stylesheet) {
	cssTree.walk(stylesheet, {
		visit: "Atrule",
		enter(ruleData) {
			if (decodeName(ruleData.name) == "font-face" && ruleData.block && ruleData.block.children) {
				ruleData.block.children.forEach(declaration => {
					if (declaration.type == "Declaration" && declaration.property == "src" && declaration.value && declaration.value.type == "Raw") {
						const sources = splitFontSources(declaration.value.value).map(parseFontSource).filter(Boolean);
						if (sources.length) {
							const children = new cssTree.List();
							sources.forEach((source, index) => {
								if (index) {
									children.push({ type: "Operator", value: "," });
								}
								source.children.forEach(child => children.push(child));
							});
							declaration.value = { type: "Value", children };
						}
					}
				});
			}
		}
	});
}

function splitFontSources(value) {
	const { Function, LeftParenthesis, LeftSquareBracket, LeftCurlyBracket, RightParenthesis, RightSquareBracket, RightCurlyBracket, Comma } = cssTree.tokenTypes;
	const sources = [];
	let depth = 0, start = 0;
	cssTree.tokenize(value, (type, tokenStart, tokenEnd) => {
		if (type == Function || type == LeftParenthesis || type == LeftSquareBracket || type == LeftCurlyBracket) {
			depth++;
		} else if (type == RightParenthesis || type == RightSquareBracket || type == RightCurlyBracket) {
			depth = Math.max(0, depth - 1);
		} else if (type == Comma && !depth) {
			sources.push(value.substring(start, tokenStart));
			start = tokenEnd;
		}
	});
	sources.push(value.substring(start));
	return sources;
}

function parseFontSource(source) {
	try {
		const value = cssTree.parse(source, { context: "value" });
		if (cssTree.find(value, node => node.type == "Url" || (node.type == "Function" && node.name.toLowerCase() == "local"))) {
			return value;
		}
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function removeIgnoredPreludeRules(stylesheet, wrapperCount = 0) {
	let rules = stylesheet.children;
	for (let indexWrapper = 0; rules && indexWrapper < wrapperCount; indexWrapper++) {
		const wrapper = rules.first;
		rules = wrapper && wrapper.block && wrapper.block.children;
	}
	if (rules) {
		const precedingRules = [];
		let importAllowed = true, namespaceAllowed = true, importFound = false;
		rules.forEach((node, item, list) => {
			if (node.type == "Atrule") {
				const name = node.name.toLowerCase();
				if (name == IMPORT_RULE_NAME || name == NAMESPACE_RULE_NAME) {
					if (precedingRules.some(testValidRule)) {
						importAllowed = namespaceAllowed = false;
					}
					precedingRules.length = 0;
					if (name == IMPORT_RULE_NAME) {
						if (importAllowed) {
							importFound = true;
						} else {
							list.remove(item);
						}
					} else if (namespaceAllowed && testValidNamespaceRule(node)) {
						importAllowed = false;
					} else {
						list.remove(item);
					}
				} else if (name == LAYER_RULE_NAME && !node.block) {
					importAllowed = importAllowed && !importFound;
				} else if (RULE_NAMES_ENDING_IMPORTS.includes(name)) {
					importAllowed = namespaceAllowed = false;
				}
			} else if (node.type == "Rule" && (importAllowed || namespaceAllowed)) {
				precedingRules.push(node);
			}
			if (node.block) {
				cssTree.walk(node.block, {
					visit: "Atrule",
					enter(nestedNode, nestedItem, nestedList) {
						const nestedName = nestedNode.name.toLowerCase();
						if (nestedName == IMPORT_RULE_NAME || nestedName == NAMESPACE_RULE_NAME) {
							nestedList.remove(nestedItem);
						}
					}
				});
			}
		});
	}
}

function testValidNamespaceRule(rule) {
	return Boolean(rule.prelude && rule.prelude.children && rule.prelude.children.some(node => node.type == "Url" || node.type == "String"));
}

function testValidRule(rule) {
	if (!rule.prelude || !rule.prelude.children) {
		return false;
	}
	if (!globalThis.CSS || !globalThis.CSS.supports) {
		return true;
	}
	return rule.prelude.children.toArray().every(selector => {
		try {
			return globalThis.CSS.supports(SELECTOR_SUPPORTS_PREFIX + cssTree.generate(selector) + SELECTOR_SUPPORTS_SUFFIX);
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			return true;
		}
	});
}

function getImportFunctions(declarationList) {
	return cssTree.findAll(declarationList, node => node.type == "Atrule" && node.name == "import");
}

function closeStylesheetContent(content, nested) {
	const tokenTypes = cssTree.tokenTypes;
	const blockEnds = new Map([
		[tokenTypes.Function, ")"],
		[tokenTypes.LeftParenthesis, ")"],
		[tokenTypes.LeftSquareBracket, "]"],
		[tokenTypes.LeftCurlyBracket, CSS_BLOCK_END]
	]);
	const blockEndTypes = new Map([
		[tokenTypes.RightParenthesis, ")"],
		[tokenTypes.RightSquareBracket, "]"],
		[tokenTypes.RightCurlyBracket, CSS_BLOCK_END]
	]);
	const ignoredTokenTypes = new Set([tokenTypes.WhiteSpace, tokenTypes.Comment, tokenTypes.CDO, tokenTypes.CDC]);
	const openBlockEnds = [];
	const unmatchedBlockEnds = [];
	let lastTokenType, lastTokenStart = 0, openRule = false, openAtRule = false;
	cssTree.tokenize(content, (tokenType, tokenStart) => {
		lastTokenType = tokenType;
		lastTokenStart = tokenStart;
		if (!openBlockEnds.length && !ignoredTokenTypes.has(tokenType)) {
			if (openRule && openAtRule && tokenType == tokenTypes.Semicolon) {
				openRule = false;
			} else if (!openRule) {
				openRule = true;
				openAtRule = tokenType == tokenTypes.AtKeyword;
			}
		}
		if (blockEnds.has(tokenType)) {
			openBlockEnds.push(blockEnds.get(tokenType));
		} else if (blockEndTypes.has(tokenType) && openBlockEnds[openBlockEnds.length - 1] == blockEndTypes.get(tokenType)) {
			openBlockEnds.pop();
			if (!openBlockEnds.length && tokenType == tokenTypes.RightCurlyBracket) {
				openRule = false;
			}
		} else if (!openBlockEnds.length && tokenType == tokenTypes.RightCurlyBracket) {
			unmatchedBlockEnds.push(tokenStart);
		}
	});
	if (nested) {
		unmatchedBlockEnds.forEach(tokenStart => content = content.substring(0, tokenStart) + CSS_UNMATCHED_BLOCK_END + content.substring(tokenStart + 1));
	}
	const lastToken = content.substring(lastTokenStart);
	let tokenEnd = "";
	if (lastTokenType == tokenTypes.Comment) {
		if (lastToken.length < CSS_COMMENT_MIN_LENGTH || !lastToken.endsWith(CSS_COMMENT_END)) {
			tokenEnd = CSS_COMMENT_END;
		}
	} else if (lastTokenType !== undefined) {
		const endsWithEscapeCharacter = isEscapedEnd(content);
		if (endsWithEscapeCharacter) {
			content = content.substring(0, content.length - 1);
		}
		if (lastTokenType == tokenTypes.String) {
			const quote = lastToken[0];
			if (endsWithEscapeCharacter || lastToken.length < 2 || !lastToken.endsWith(quote) || isEscapedEnd(lastToken.substring(0, lastToken.length - 1))) {
				tokenEnd = quote;
			}
		} else if (lastTokenType == tokenTypes.Url || lastTokenType == tokenTypes.BadUrl) {
			if (endsWithEscapeCharacter || !lastToken.endsWith(CSS_URL_END) || isEscapedEnd(lastToken.substring(0, lastToken.length - 1))) {
				tokenEnd = CSS_URL_END;
			}
		}
	}
	let ruleEnd = "";
	if (openRule && openBlockEnds[0] != CSS_BLOCK_END) {
		ruleEnd = openAtRule ? CSS_STATEMENT_END : CSS_EMPTY_BLOCK;
	}
	return content + tokenEnd + openBlockEnds.reverse().join("") + ruleEnd;
}

function isEscapedEnd(content) {
	let escapeCharactersCount = 0;
	while (content[content.length - 1 - escapeCharactersCount] == CSS_ESCAPE_CHARACTER) {
		escapeCharactersCount++;
	}
	return escapeCharactersCount % 2 == 1;
}

function findShortcutIcon(shortcutIcons) {
	shortcutIcons = shortcutIcons.filter(linkElement => linkElement.href != util.EMPTY_RESOURCE);
	shortcutIcons.sort((linkElement1, linkElement2) => (parseInt(linkElement2.sizes, 10) || 16) - (parseInt(linkElement1.sizes, 10) || 16));
	return shortcutIcons[0];
}

function getStylesheetReferrer(resourceURL, options) {
	return (options.stylesheetReferrers && options.stylesheetReferrers.get(normalizeURL(resourceURL))) || {};
}

function getReferrerPolicy(element) {
	if (element.tagName.toUpperCase() == "SOURCE" && element.parentElement && element.parentElement.tagName.toUpperCase() == "PICTURE") {
		element = element.parentElement.querySelector("img");
	}
	if (element && REFERRER_POLICY_ELEMENTS.includes(element.tagName.toUpperCase()) && element.referrerPolicy) {
		return element.referrerPolicy;
	}
}

function isDataURL(url) {
	return url && (url.startsWith(DATA_URI_PREFIX) || url.startsWith(BLOB_URI_PREFIX));
}

function getURLHash(url) {
	const hashMatch = url && !isDataURL(url) && url.match(REGEXP_URL_HASH);
	return hashMatch ? hashMatch[0] : "";
}

function testPseudoElementPrecedes(item) {
	let previousItem = item.prev;
	while (previousItem && previousItem.data.type != "Combinator") {
		if (previousItem.data.type == "PseudoElementSelector") {
			return true;
		}
		previousItem = previousItem.prev;
	}
	return false;
}

function removeScripts(rootElement) {
	if (!testSVGFragmentElement(rootElement)) {
		return false;
	}
	rootElement.querySelectorAll("*").forEach(element => {
		if (!testSVGFragmentElement(element) || SVG_TEXT_ELEMENT_NAMES.includes(element.parentElement.localName) || testEventAnimation(element)) {
			element.remove();
		}
	});
	[rootElement, ...rootElement.querySelectorAll("*")].forEach(element => removeScriptAttributes(element));
	return true;
}

function testSVGFragmentElement(element) {
	return element.namespaceURI == SVG_NAMESPACE && SVG_FRAGMENT_ELEMENT_NAMES.includes(element.localName);
}

function removeScriptAttributes(element) {
	const animationElement = testAnimationElement(element);
	getAttributes(element).forEach(attribute => {
		const localName = attribute.localName || attribute.name;
		const attributeName = localName.toLowerCase();
		if (attribute.value && REGEXP_EVENT_ATTRIBUTE_NAME.test(attributeName)) {
			element.removeAttributeNS(attribute.namespaceURI, localName);
		} else if ((SCRIPT_URI_ATTRIBUTE_NAMES.includes(attributeName) && testScriptURI(attribute.value)) ||
			(animationElement && SVG_ANIMATION_VALUE_ATTRIBUTE_NAMES.includes(attributeName) && testScriptURIs(attribute.value))) {
			element.setAttributeNS(attribute.namespaceURI, attribute.name, DISABLED_SCRIPT_URI);
		}
	});
}

function testScriptURI(value) {
	try {
		return new URL(value.trim()).protocol == JAVASCRIPT_URI_PROTOCOL;
	} catch {
		return false;
	}
}

function getRootSVGElement(element) {
	let rootElement = element.parentElement;
	let parentElement = rootElement.parentElement;
	while (parentElement) {
		if (parentElement.localName == "svg") {
			rootElement = parentElement;
		}
		parentElement = parentElement.parentElement;
	}
	return rootElement;
}

function insertSVGFragment(doc, svgDoc, containerElement, fragmentElement, fileURL) {
	const id = getUnusedId(doc, svgDoc);
	const styleElements = Array.from(svgDoc.querySelectorAll("style"));
	const referencedElements = new Set();
	const pendingElements = [fragmentElement, ...styleElements];
	while (pendingElements.length) {
		getSVGReferencedElements(svgDoc, pendingElements.pop()).forEach(referencedElement => {
			if (!referencedElements.has(referencedElement) && !referencedElement.contains(fragmentElement) && !fragmentElement.contains(referencedElement)) {
				referencedElements.add(referencedElement);
				pendingElements.push(referencedElement);
			}
		});
	}
	const definitionElements = Array.from(referencedElements).filter(referencedElement =>
		!Array.from(referencedElements).some(otherElement => otherElement != referencedElement && otherElement.contains(referencedElement)) && removeScripts(referencedElement));
	const insertedElements = [...definitionElements, fragmentElement];
	const ids = new Map();
	insertedElements.forEach(insertedElement => [insertedElement, ...insertedElement.querySelectorAll("[id]")].forEach(element => {
		const elementId = element.getAttribute("id");
		if (elementId && !ids.has(elementId)) {
			ids.set(elementId, element == fragmentElement ? id : id + "-" + elementId);
		}
	}));
	const stylesheetContent = styleElements.map(styleElement => getSVGFragmentStylesheet(styleElement.textContent, id, ids, fileURL)).join("");
	styleElements.forEach(styleElement => styleElement.remove());
	insertedElements.forEach(insertedElement => [insertedElement, ...insertedElement.querySelectorAll("*")].forEach(element => {
		Array.from(element.attributes).forEach(attribute => {
			const { name, value } = attribute;
			if (name == "id") {
				if (ids.has(value)) {
					element.setAttribute(name, ids.get(value));
				}
			} else if (SVG_REFERENCE_ATTRIBUTE_NAMES.includes(name)) {
				if (value.startsWith("#")) {
					if (ids.has(value.substring(1))) {
						element.setAttributeNS(attribute.namespaceURI, name, "#" + ids.get(value.substring(1)));
					}
				} else if (element.localName == "use" && !testIgnoredPath(value)) {
					try {
						element.setAttributeNS(attribute.namespaceURI, name, util.resolveURL(value, fileURL));
						// eslint-disable-next-line no-unused-vars
					} catch (error) {
						// ignored
					}
				}
			} else {
				const newValue = value.replace(REGEXP_URL_FRAGMENT, (match, fragmentId) =>
					ids.has(fragmentId) ? match.substring(0, match.length - fragmentId.length) + ids.get(fragmentId) : match);
				if (newValue != value) {
					element.setAttributeNS(attribute.namespaceURI, name, newValue);
				}
			}
		});
	}));
	fragmentElement.setAttribute("id", id);
	const defsElement = doc.createElementNS(SVG_NAMESPACE, "defs");
	if (stylesheetContent) {
		let stylesheets = svgFragmentStylesheets.get(doc);
		if (!stylesheets) {
			stylesheets = [];
			svgFragmentStylesheets.set(doc, stylesheets);
		}
		stylesheets.push({ defsElement, stylesheetContent });
	}
	insertedElements.forEach(insertedElement => defsElement.appendChild(insertedElement));
	containerElement.insertBefore(defsElement, containerElement.firstChild);
	const definitionFound = insertedElements.some(insertedElement =>
		[insertedElement, ...insertedElement.querySelectorAll("*")].some(element => SVG_DEFINITION_TAG_NAMES.includes(element.localName.toLowerCase())));
	return { id, defsElement, definitionFound };
}

function getSVGFragmentStylesheet(stylesheetContent, id, ids, fileURL) {
	const stylesheet = cssTree.parse(stylesheetContent);
	scopeRules(stylesheet.children, false);
	cssTree.walk(stylesheet, {
		visit: "Url",
		enter(node) {
			const value = node.value;
			if (value.startsWith("#")) {
				if (ids.has(value.substring(1))) {
					node.value = "#" + ids.get(value.substring(1));
				}
			} else if (!testIgnoredPath(value)) {
				try {
					node.value = util.resolveURL(value, fileURL);
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					// ignored
				}
			}
		}
	});
	return cssTree.generate(stylesheet);

	function scopeRules(rules, nested) {
		const removedRules = [];
		for (let rule = rules.head; rule; rule = rule.next) {
			const ruleData = rule.data;
			if (ruleData.type == "Rule") {
				if (!nested && ruleData.prelude && ruleData.prelude.type == "SelectorList") {
					cssTree.walk(ruleData.prelude, {
						visit: "IdSelector",
						enter(node) {
							if (ids.has(node.name)) {
								node.name = ids.get(node.name);
							}
						}
					});
					let pseudoElementFound = false;
					cssTree.walk(ruleData.prelude, { visit: "PseudoElementSelector", enter: () => pseudoElementFound = true });
					const selectors = ruleData.prelude.children.toArray().map(selector => cssTree.generate(selector));
					const scopeSelector = "#" + id;
					const prelude = pseudoElementFound ?
						selectors.map(selector => scopeSelector + " " + selector).join(",") :
						scopeSelector + ":is(" + selectors.join(",") + ")," + scopeSelector + " :is(" + selectors.join(",") + ")";
					ruleData.prelude = cssTree.parse(prelude, { context: "selectorList" });
				}
				if (ruleData.block && ruleData.block.children) {
					scopeRules(ruleData.block.children, true);
				}
			} else if (ruleData.type == "Atrule") {
				if (ruleData.name == "import" || ruleData.name == "charset" || ruleData.name == "namespace") {
					removedRules.push(rule);
				} else if (ruleData.block && ruleData.block.children && !SVG_UNSCOPED_AT_RULE_NAMES.includes(ruleData.name.toLowerCase())) {
					scopeRules(ruleData.block.children, nested);
				}
			}
		}
		removedRules.forEach(rule => rules.remove(rule));
	}
}

function removeURLHash(url) {
	const hashIndex = url.indexOf("#");
	return hashIndex == -1 ? url : url.substring(0, hashIndex);
}

function getUnusedId(doc, svgDoc) {
	let index = 0;
	while (doc.getElementById(SVG_ROOT_ID_PREFIX + index) || svgDoc.getElementById(SVG_ROOT_ID_PREFIX + index)) {
		index++;
	}
	return SVG_ROOT_ID_PREFIX + index;
}

function getFragmentElement(svgDoc, hash) {
	const fragmentId = hash.substring(1);
	let element = svgDoc.getElementById(fragmentId);
	if (!element) {
		try {
			element = svgDoc.getElementById(decodeURIComponent(fragmentId));
		} catch {
			// ignored
		}
	}
	return element;
}

function getSVGDocument(resources, key, getContent) {
	let documents = svgDocuments.get(resources);
	if (!documents) {
		documents = new Map();
		svgDocuments.set(resources, documents);
	}
	let svgDocument = documents.get(key);
	if (!svgDocument) {
		const content = getContent();
		const svgContent = decodeSVGContent(content instanceof Uint8Array ? content : new Uint8Array(content));
		svgDocument = { svgContent, svgDoc: util.parseSVGContent(svgContent) };
		documents.set(key, svgDocument);
	}
	return svgDocument;
}

function getSVGFragment({ svgContent, svgDoc }, hash) {
	const rootElement = svgDoc.documentElement && svgDoc.documentElement.localName == "svg" ? svgDoc.documentElement : svgDoc.querySelector("svg");
	const element = rootElement && getFragmentElement(svgDoc, hash);
	const viewFound = Boolean(element) && element.localName == "view";
	let fragmentContent;
	if (viewFound) {
		const viewBox = parseViewBox(element.getAttribute("viewBox"));
		if (viewBox) {
			const tileElements = getSVGViewTiles(rootElement, element, viewBox);
			const fragmentElement = tileElements ? getSVGViewFragment(svgDoc, rootElement, tileElements) : rootElement.cloneNode(true);
			fragmentElement.setAttribute("viewBox", viewBox.join(" "));
			if (element.hasAttribute("preserveAspectRatio")) {
				fragmentElement.setAttribute("preserveAspectRatio", element.getAttribute("preserveAspectRatio"));
			}
			if (!fragmentElement.hasAttribute("xmlns")) {
				fragmentElement.setAttributeNS(XMLNS_NAMESPACE, "xmlns", SVG_NAMESPACE);
			}
			fragmentContent = fragmentElement.outerHTML;
		}
	}
	return {
		content: fragmentContent,
		hashUsed: !fragmentContent && (viewFound || hash.startsWith(SVG_VIEW_HASH_PREFIX) || svgContent.includes(TARGET_PSEUDO_CLASS))
	};
}

function getSVGViewTiles(rootElement, viewElement, viewBox) {
	const drawnElements = Array.from(rootElement.children).filter(childElement => !SVG_NOT_DRAWN_TAG_NAMES.includes(childElement.localName.toLowerCase()));
	const tiles = drawnElements.map(childElement => ({ element: childElement, box: childElement.localName == "svg" ? getSVGTileBox(childElement) : undefined }));
	const aspectRatio = (viewElement.getAttribute("preserveAspectRatio") || rootElement.getAttribute("preserveAspectRatio") || SVG_DEFAULT_ASPECT_RATIO).trim().replace(/\s+/g, " ");
	if (tiles.every(tile => tile.box) && (aspectRatio == SVG_NO_ASPECT_RATIO || SVG_DEFAULT_ASPECT_RATIOS.includes(aspectRatio))) {
		let [x, y, width, height] = viewBox;
		const rootWidth = getSVGLength(rootElement.getAttribute("width"));
		const rootHeight = getSVGLength(rootElement.getAttribute("height"));
		if (aspectRatio != SVG_NO_ASPECT_RATIO && rootWidth && rootHeight && width > 0 && height > 0) {
			const scale = Math.min(rootWidth / width, rootHeight / height);
			const visibleWidth = rootWidth / scale;
			const visibleHeight = rootHeight / scale;
			x -= (visibleWidth - width) / 2;
			y -= (visibleHeight - height) / 2;
			width = visibleWidth;
			height = visibleHeight;
		}
		const tileElements = tiles
			.filter(({ box }) => box.x < x + width && box.x + box.width > x && box.y < y + height && box.y + box.height > y)
			.map(tile => tile.element);
		if (tileElements.length) {
			return tileElements;
		}
	}
}

function getSVGTileBox(svgElement) {
	const width = getSVGLength(svgElement.getAttribute("width"));
	const height = getSVGLength(svgElement.getAttribute("height"));
	const x = svgElement.hasAttribute("x") ? getSVGLength(svgElement.getAttribute("x"), true) : 0;
	const y = svgElement.hasAttribute("y") ? getSVGLength(svgElement.getAttribute("y"), true) : 0;
	if (width && height && x !== undefined && y !== undefined && !svgElement.hasAttribute("transform") && !svgElement.hasAttribute("style")) {
		return { x, y, width, height };
	}
}

function getSVGLength(value, zeroAllowed) {
	const match = value ? value.trim().match(REGEXP_SVG_LENGTH) : null;
	if (match) {
		const length = Number(match[1]);
		if (length > 0 || (zeroAllowed && !Number.isNaN(length))) {
			return length;
		}
	}
}

function getSVGViewFragment(svgDoc, rootElement, tileElements) {
	const fragmentElement = rootElement.cloneNode(false);
	const testTileContent = element => tileElements.some(tileElement => tileElement.contains(element));
	const styleElements = Array.from(rootElement.querySelectorAll("style")).filter(styleElement => !testTileContent(styleElement));
	const referencedElements = new Set();
	const pendingElements = [...tileElements, ...styleElements];
	while (pendingElements.length) {
		getSVGReferencedElements(svgDoc, pendingElements.pop()).forEach(referencedElement => {
			if (!referencedElements.has(referencedElement) && !testTileContent(referencedElement) && !tileElements.some(tileElement => referencedElement.contains(tileElement))) {
				referencedElements.add(referencedElement);
				pendingElements.push(referencedElement);
			}
		});
	}
	styleElements.forEach(styleElement => fragmentElement.appendChild(styleElement.cloneNode(true)));
	const definitionElements = Array.from(referencedElements).filter(referencedElement =>
		!Array.from(referencedElements).some(otherElement => otherElement != referencedElement && otherElement.contains(referencedElement)));
	if (definitionElements.length) {
		const defsElement = svgDoc.createElementNS(SVG_NAMESPACE, "defs");
		definitionElements.forEach(definitionElement => defsElement.appendChild(definitionElement.cloneNode(true)));
		fragmentElement.appendChild(defsElement);
	}
	tileElements.forEach(tileElement => fragmentElement.appendChild(tileElement.cloneNode(true)));
	return fragmentElement;
}

function getSVGReferencedElements(svgDoc, element) {
	const ids = [];
	if (element.localName == "style") {
		ids.push(...getURLFragmentIds(element.textContent));
	} else {
		[element, ...element.querySelectorAll("*")].forEach(descendantElement => Array.from(descendantElement.attributes).forEach(({ name, value }) => {
			if (name == "href" || name == "xlink:href") {
				if (value.startsWith("#")) {
					ids.push(value.substring(1));
				}
			} else {
				ids.push(...getURLFragmentIds(value));
			}
		}));
	}
	return ids.map(id => svgDoc.getElementById(id)).filter(Boolean);
}

function getURLFragmentIds(value) {
	return Array.from(value.matchAll(REGEXP_URL_FRAGMENT)).map(match => match[1]);
}

function decodeSVGContent(bytes, contentTypeCharset) {
	let charset;
	if (bytes[0] == 0xfe && bytes[1] == 0xff) {
		charset = "utf-16be";
	} else if (bytes[0] == 0xff && bytes[1] == 0xfe) {
		charset = "utf-16le";
	} else if (contentTypeCharset) {
		charset = contentTypeCharset;
	} else {
		const match = String.fromCharCode(...bytes.subarray(0, XML_DECLARATION_MAX_LENGTH)).match(REGEXP_XML_ENCODING);
		charset = match && match[1];
	}
	if (charset) {
		try {
			return new TextDecoder(charset).decode(bytes);
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
	}
	return new TextDecoder().decode(bytes);
}

async function getSVGFragmentDataURI(dataURI, hash, resources) {
	const base64Index = dataURI.indexOf(";base64,");
	if (base64Index != -1) {
		const svgDocument = getSVGDocument(resources, dataURI, () => Uint8Array.from(atob(dataURI.substring(base64Index + 8)), character => character.charCodeAt(0)));
		const { content, hashUsed } = getSVGFragment(svgDocument, hash);
		if (content) {
			return getDataURI(new Blob([content], { type: "image/svg+xml" }));
		} else if (!hashUsed) {
			return dataURI;
		}
	}
	return dataURI + hash;
}

function parseViewBox(value) {
	const viewBox = value ? value.trim().split(/[\s,]+/).map(Number) : [];
	if (viewBox.length == 4 && viewBox.every(number => !Number.isNaN(number))) {
		return viewBox;
	}
}

function replaceOriginalURLs(stylesheetContent) {
	return stylesheetContent.replace(/url\(-sf-url-original\\\(\\"(.*?)\\"\\\)\\ /g, "/* original URL: $1 */url(");
}

function testIgnoredPath(resourceURL) {
	return resourceURL && (resourceURL.startsWith(DATA_URI_PREFIX) || resourceURL == ABOUT_BLANK_URI);
}

function parseStylesheet(content) {
	try {
		return cssTree.parse(content, { context: "stylesheet", parseCustomProperty: true });
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		return cssTree.parse("", { context: "stylesheet", parseCustomProperty: true });
	}
}

function getLinkedImageURL(resourceElement, resourceURL, baseURI, options) {
	if (options.blockImages && options.linkBlockedImages && !UNLINKED_IMAGE_TAG_NAMES.includes(resourceElement.tagName.toUpperCase()) && testValidPath(resourceURL) && !testIgnoredPath(resourceURL)) {
		let linkedImageURL;
		try {
			linkedImageURL = util.resolveURL(resourceURL, baseURI);
			// eslint-disable-next-line no-unused-vars
		} catch (error) {
			// ignored
		}
		if (isLinkedImageURL(linkedImageURL, options)) {
			return linkedImageURL;
		}
	}
}

function isLinkedImageURL(resourceURL, options) {
	return Boolean(options.blockImages && options.linkBlockedImages && resourceURL && resourceURL.match(HTTP_URI_PREFIX) && testValidURL(resourceURL));
}

function getLinkedImagesCSPSources(options) {
	return options.blockImages && options.linkBlockedImages ? LINKED_IMAGES_CSP_SOURCES : "";
}

function testValidPath(resourceURL) {
	return resourceURL && !resourceURL.match(EMPTY_URL);
}

function testValidURL(resourceURL) {
	return testValidPath(resourceURL) && (resourceURL.match(HTTP_URI_PREFIX) || resourceURL.match(FILE_URI_PREFIX) || resourceURL.match(EXTENSION_URI_PREFIX) || resourceURL.startsWith(BLOB_URI_PREFIX)) && resourceURL.match(NOT_EMPTY_URL);
}

function getURL(urlFunction) {
	urlFunction = urlFunction.replace(/url\(-sf-url-original\\\(\\"(.*?)\\"\\\)\\ /g, "");
	const urlMatch = urlFunction.match(REGEXP_URL_SIMPLE_QUOTES_FN) ||
		urlFunction.match(REGEXP_URL_DOUBLE_QUOTES_FN) ||
		urlFunction.match(REGEXP_URL_NO_QUOTES_FN);
	return urlMatch && urlMatch[1];
}

async function resizeImage(doc, dataURI, { imageReductionFactor, imageQuality }, element) {
	if (dataURI) {
		const contentType = dataURI.substring(5, dataURI.indexOf(";"));
		if ((contentType == JPEG_CONTENT_TYPE ||
			contentType == PNG_CONTENT_TYPE ||
			contentType == WEBP_CONTENT_TYPE) && !isAnimatedImage(dataURI, contentType)) {
			try {
				const image = new Image();
				image.src = dataURI;
				await new Promise((resolve, reject) => {
					image.onload = resolve;
					image.onerror = reject;
				});
				const width = image.naturalWidth / imageReductionFactor;
				const height = image.naturalHeight / imageReductionFactor;
				const quality = imageQuality === undefined ? DEFAULT_IMAGE_QUALITY : Number(imageQuality);
				let blob;
				try {
					const canvas = new OffscreenCanvas(width, height);
					const context = canvas.getContext("2d");
					context.drawImage(image, 0, 0, width, height);
					blob = await canvas.convertToBlob({ type: contentType, quality });
				} catch {
					const canvas = doc.createElement("canvas");
					canvas.width = width;
					canvas.height = height;
					const context = canvas.getContext("2d");
					context.drawImage(image, 0, 0, width, height);
					blob = await new Promise((resolve, reject) => canvas.toBlob(blob => {
						if (blob) {
							resolve(blob);
						} else {
							reject(new Error("Canvas toBlob failed"));
						}
					}, contentType, quality));
				}
				if (blob.type == contentType) {
					const resizedDataURI = await toDataURI(blob, contentType);
					if (resizedDataURI.length < dataURI.length) {
						dataURI = resizedDataURI;
						if (element && isUnsizedSVGImage(element)) {
							element.setAttribute("width", image.naturalWidth);
							element.setAttribute("height", image.naturalHeight);
						} else if (element && testUnsizedEmbeddedElement(element)) {
							element.setAttribute("width", image.naturalWidth);
						}
					}
				}
			} catch {
				// ignored
			}
		}
	}
	return dataURI;
}

function isAnimatedImage(dataURI, contentType) {
	const dataIndex = dataURI.indexOf(BASE64_DATA_URI_MARKER);
	if (dataIndex == -1) {
		return false;
	}
	const dataOffset = dataIndex + BASE64_DATA_URI_MARKER.length;
	try {
		if (contentType == PNG_CONTENT_TYPE) {
			return isAnimatedPNG(atob(dataURI.substring(dataOffset)));
		} else if (contentType == WEBP_CONTENT_TYPE) {
			return isAnimatedWebP(atob(dataURI.substring(dataOffset, dataOffset + WEBP_HEADER_BASE64_LENGTH)));
		}
	} catch {
		// ignored
	}
	return false;
}

function isAnimatedPNG(data) {
	let offset = PNG_SIGNATURE_LENGTH;
	while (offset + PNG_CHUNK_HEADER_LENGTH <= data.length) {
		const chunkLength = (data.charCodeAt(offset) * 0x1000000) + (data.charCodeAt(offset + 1) << 16) + (data.charCodeAt(offset + 2) << 8) + data.charCodeAt(offset + 3);
		const chunkType = data.substring(offset + 4, offset + PNG_CHUNK_HEADER_LENGTH);
		if (chunkType == PNG_ANIMATION_CHUNK_TYPE) {
			return true;
		} else if (chunkType == PNG_IMAGE_DATA_CHUNK_TYPE) {
			return false;
		}
		offset += PNG_CHUNK_HEADER_LENGTH + chunkLength + PNG_CHUNK_CRC_LENGTH;
	}
	return false;
}

function isAnimatedWebP(data) {
	return data.substring(WEBP_FIRST_CHUNK_OFFSET, WEBP_FIRST_CHUNK_OFFSET + WEBP_EXTENDED_CHUNK_TYPE.length) == WEBP_EXTENDED_CHUNK_TYPE &&
		Boolean(data.charCodeAt(WEBP_FLAGS_OFFSET) & WEBP_ANIMATION_FLAG);
}

function isUnsizedSVGImage(element) {
	return element.namespaceURI == SVG_NAMESPACE &&
		element.localName == "image" &&
		isAutoSize(element.getAttribute("width")) &&
		isAutoSize(element.getAttribute("height"));
}

function testUnsizedEmbeddedElement(element) {
	return testEmbeddedElement(element) && isAutoSize(element.getAttribute("width")) && isAutoSize(element.getAttribute("height"));
}

function isAutoSize(value) {
	return value == null || value.trim().toLowerCase() == "auto";
}

function toDataURI(content, contentType, charset) {
	const blob = content instanceof Blob ? content : new Blob([content], { type: (contentType || "") + (charset ? ";charset=" + charset : "") });
	return getDataURI(blob);
}