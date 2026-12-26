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

import * as cssTree from "./../../vendor/css-tree.js";
import { serialize as serializeSrcset } from "./../../vendor/html-srcset-parser.js";
import * as fontGlyphsMinifier from "./../../modules/font-glyphs-minifier.js";

const JSON = globalThis.JSON;
const FontFace = globalThis.FontFace;
const Blob = globalThis.Blob;
const TextDecoder = globalThis.TextDecoder;
const TextEncoder = globalThis.TextEncoder;

const ABOUT_BLANK_URI = "about:blank";
const UTF8_CHARSET = "utf-8";
const SCRIPT_TAG_FOUND = /<script/gi;
const NOSCRIPT_TAG_FOUND = /<noscript/gi;
const CANVAS_TAG_FOUND = /<canvas/gi;
const EMPTY_URL_SOURCE = /^url\(["']?data:[^,]*,?["']?\)/;
const LOCAL_SOURCE = "local(";
const FONT_MAX_LOAD_DELAY = 5000;
const SCRIPT_EXTENSION = ".js";
const SVG_EXTENSION = ".svg";
const EMBEDDED_RESOURCE_KEY_SUFFIX = "~embedded";
const LINK_OWN_ATTRIBUTE_NAMES = ["rel", "type", "href", "media"];
const CROSS_ORIGIN_ATTRIBUTE_NAME = "crossorigin";
const SOURCE_TAG_NAME = "SOURCE";
const MEDIA_TAG_NAMES = ["VIDEO", "AUDIO"];
const SRCSET_ATTRIBUTE_NAME = "srcset";
const IMAGE_ATTRIBUTE_NAMES = ["src", "href", "data", "poster", "background", "xlink:href", SRCSET_ATTRIBUTE_NAME];
const IMAGE_ATTRIBUTE_SELECTOR = "[src], [href], [data], [poster], [background], [srcset], image, feImage";
const SINGLE_BYTE_ENCODING = "windows-1252";
const CONTENT_COMPARISON_CHUNK_SIZE = 1024 * 1024;
const REGEXP_DERIVED_RESOURCE_KEY = /^\d+[#~]/;

let util;

import {
	getProcessorHelperCommonClass,
	setEmbeddedResourceType,
	testEmbeddedElement,
	getScriptlessEmbeddedContent,
	getScriptlessResourceContent,
	FRAGMENT_URL_PREFIX,
	removeIgnoredPreludeRules,
	getUpdatedResourceContent,
	normalizeURL,
	matchCharsetEquals,
	getCharset,
	getUrlFunctions,
	getImportFunctions,
	isDataURL,
	replaceOriginalURLs,
	testIgnoredPath,
	testValidPath,
	testValidURL,
	parseStylesheet,
	getLinkedImageURL,
	isLinkedImageURL,
	getLinkedImagesCSPSources,
	getReferrerPolicy,
	getStylesheetReferrer,
	resizeImage,
	toDataURI,
	getURLHash,
	getSVGFragment,
	getSVGDocument
} from "./processor-helper-common.js";
import { getAvailableResourceName } from "./resource-names.js";

export {
	getProcessorHelperClass,
	cssTree
};

function getProcessorHelperClass(utilInstance) {
	util = utilInstance;
	const ProcessorHelperCommon = getProcessorHelperCommonClass(util, cssTree);

	return class ProcessorHelper extends ProcessorHelperCommon {
		async resolveStylesheets(element, stylesheetInfo, stylesheets, baseURI, options, workStyleElement, resources) {
			if (element.tagName.toUpperCase() == "LINK") {
				element.removeAttribute("integrity");
				element.removeAttribute(CROSS_ORIGIN_ATTRIBUTE_NAME);
				if (element.charset) {
					options.charset = element.charset;
				}
				stylesheetInfo.url = element.href;
			}
			await this.resolveStylesheetElement(element, stylesheetInfo, stylesheets, baseURI, options, workStyleElement, resources);
		}

		async resolveStylesheetElement(element, stylesheetInfo, stylesheets, baseURI, options, workStyleElement, resources) {
			if (!options.blockStylesheets || (options.keepPrintStyleSheets && stylesheetInfo.mediaText == "print")) {
				stylesheets.set({ element }, stylesheetInfo);
				if (!options.inlineStylesheetsRefs.has(element)) {
					if (element.tagName.toUpperCase() == "LINK") {
						await this.resolveLinkStylesheetURLs(stylesheetInfo, element, element.href, baseURI, options, workStyleElement, resources, stylesheets);
					} else {
						stylesheetInfo.stylesheet = parseStylesheet(element.textContent);
						await this.resolveImportURLs(stylesheetInfo, baseURI, options, workStyleElement, resources, stylesheets);
					}
				}
			} else {
				if (element.tagName.toUpperCase() == "LINK") {
					element.href = util.EMPTY_RESOURCE;
				} else {
					element.textContent = "";
				}
			}
		}

		replaceStylesheets(doc, stylesheets, options, resources) {
			const entries = Array.from(stylesheets).reverse();
			const linkElements = new Map();
			const sharedStyleElements = new Map();
			const emptyStylesheetRefIndexes = new Set();
			const sharedStylesheetIndexes = new Set();
			Array.from(new Set(options.inlineStylesheetsRefs.values())).forEach(stylesheetRefIndex => {
				const { styleElement, content } = options.inlineStylesheets.get(stylesheetRefIndex);
				const sharedEntry = entries.find(([key]) => key.element == styleElement);
				const stylesheet = sharedEntry
					? sharedEntry[1].stylesheet
					: parseStylesheet(content);
				if (isEmptyStylesheet(stylesheet)) {
					emptyStylesheetRefIndexes.add(stylesheetRefIndex);
				} else {
					const linkElement = doc.createElement("link");
					linkElement.setAttribute("rel", "stylesheet");
					linkElement.setAttribute("type", "text/css");
					const name = getAvailableResourceName("stylesheet_", resources.stylesheets.size, options.reservedResourceNames) + ".css";
					linkElement.setAttribute("href", name);
					sharedStylesheetIndexes.add(resources.stylesheets.size);
					resources.stylesheets.set(resources.stylesheets.size, { name, stylesheet });
					linkElements.set(stylesheetRefIndex, linkElement);
				}
				sharedStyleElements.set(styleElement, stylesheetRefIndex);
			});
			for (const [key, stylesheetInfo] of entries) {
				if (key.urlNode) {
					if (isEmptyStylesheet(stylesheetInfo.stylesheet) && !key.importDeclaresLayer) {
						removeImportRule(key.importParent, key.importNode);
					} else {
						const name = getAvailableResourceName("stylesheet_", resources.stylesheets.size, options.reservedResourceNames) + ".css";
						if (!isDataURL(stylesheetInfo.url) && options.saveOriginalURLs) {
							key.urlNode.type = "Url";
							key.urlNode.value = "-sf-url-original(" + JSON.stringify(stylesheetInfo.url) + ") " + name;
						} else {
							key.urlNode.value = name;
						}
						resources.stylesheets.set(resources.stylesheets.size, { name, stylesheet: stylesheetInfo.stylesheet, url: stylesheetInfo.url, urlNode: key.urlNode });
					}
				} else if (key.element.tagName.toUpperCase() == "LINK") {
					const linkElement = key.element;
					if (isEmptyStylesheet(stylesheetInfo.stylesheet)) {
						linkElement.remove();
					} else {
						const name = getAvailableResourceName("stylesheet_", resources.stylesheets.size, options.reservedResourceNames) + ".css";
						linkElement.setAttribute("href", name);
						resources.stylesheets.set(resources.stylesheets.size, { name, stylesheet: stylesheetInfo.stylesheet, url: stylesheetInfo.url });
					}
				} else {
					const styleElement = key.element;
					const stylesheetRefIndex = options.inlineStylesheetsRefs.has(styleElement)
						? options.inlineStylesheetsRefs.get(styleElement)
						: sharedStyleElements.get(styleElement);
					if (stylesheetRefIndex === undefined) {
						styleElement.textContent = this.generateStylesheetContent(stylesheetInfo.stylesheet, options);
					} else if (emptyStylesheetRefIndexes.has(stylesheetRefIndex)) {
						styleElement.remove();
					} else {
						const linkElement = linkElements.get(stylesheetRefIndex).cloneNode(true);
						Array.from(styleElement.attributes).forEach(({ name, value }) => {
							if (!LINK_OWN_ATTRIBUTE_NAMES.includes(name.toLowerCase())) {
								linkElement.setAttribute(name, value);
							}
						});
						if (stylesheetInfo.mediaText) {
							linkElement.media = stylesheetInfo.mediaText;
						}
						styleElement.replaceWith(linkElement);
						key.element = linkElement;
					}
				}
			}
			const stylesheetResources = Array.from(resources.stylesheets);
			const canonicalNames = new Map();
			const canonicalStylesheets = new Map();
			stylesheetResources
				.filter(([indexResource]) => !sharedStylesheetIndexes.has(indexResource))
				.concat(stylesheetResources.filter(([indexResource]) => sharedStylesheetIndexes.has(indexResource)))
				.forEach(([indexResource, stylesheetResource]) => {
					if (stylesheetResource.stylesheet) {
						const content = this.generateStylesheetContent(stylesheetResource.stylesheet, options);
						stylesheetResource.stylesheet = null;
						const canonicalName = canonicalStylesheets.get(content);
						if (canonicalName === undefined) {
							canonicalStylesheets.set(content, stylesheetResource.name);
							stylesheetResource.content = content;
						} else {
							canonicalNames.set(stylesheetResource.name, canonicalName);
							if (stylesheetResource.urlNode) {
								replaceResourceName(stylesheetResource.urlNode, canonicalNames);
							}
							resources.stylesheets.delete(indexResource);
						}
					}
				});
			if (canonicalNames.size) {
				doc.querySelectorAll("link[href]").forEach(linkElement => {
					const href = linkElement.getAttribute("href");
					if (canonicalNames.has(href)) {
						linkElement.setAttribute("href", canonicalNames.get(href));
					}
				});
			}
		}

		async resolveImportURLs(stylesheetInfo, baseURI, options, workStylesheet, resources, stylesheets, importedStyleSheets = new Set(), stylesheetReferrer) {
			const stylesheet = stylesheetInfo.stylesheet;
			const { scoped, scope } = stylesheetInfo;
			removeIgnoredPreludeRules(stylesheet);
			this.resolveStylesheetURLs(stylesheet, baseURI, workStylesheet, stylesheetReferrer, options.stylesheetReferrers);
			const imports = getImportFunctions(stylesheet);
			await Promise.all(imports.map(async node => {
				const urlNode = cssTree.find(node, node => node.type == "Url") || cssTree.find(node, node => node.type == "String");
				if (urlNode) {
					let resourceURL = normalizeURL(urlNode.value);
					if (!testIgnoredPath(resourceURL) && testValidPath(resourceURL)) {
						urlNode.value = util.EMPTY_RESOURCE;
						if (resourceURL.trim()) {
							try {
								resourceURL = util.resolveURL(resourceURL, baseURI);
								// eslint-disable-next-line no-unused-vars
							} catch (error) {
								// ignored
							}
						}
						if (testValidURL(resourceURL) && !importedStyleSheets.has(resourceURL)) {
							const mediaQueryListNode = cssTree.find(node, node => node.type == "MediaQueryList");
							let mediaText, layerName, supportsCondition;
							if (mediaQueryListNode) {
								mediaText = cssTree.generate(mediaQueryListNode);
							}
							const layerNode = cssTree.find(node, node => node.type == "Layer");
							if (layerNode) {
								layerName = layerNode.name;
							}
							const supportsNode = cssTree.find(node, node => node.type == "Supports");
							if (supportsNode) {
								supportsCondition = cssTree.generate(supportsNode);
							}
							const stylesheetInfo = {
								scoped,
								scope,
								mediaText,
								layerName,
								supportsCondition
							};
							const importDeclaresLayer = Boolean(cssTree.find(node, node => node.type == "Layer" || ((node.type == "Identifier" || node.type == "Function") && node.name.toLowerCase() == "layer")));
							stylesheets.set({ urlNode, importNode: node, importParent: stylesheet, importDeclaresLayer }, stylesheetInfo);
							const requestedURL = resourceURL;
							const content = await this.getStylesheetContent(resourceURL, options, stylesheetReferrer);
							stylesheetInfo.url = resourceURL = content.resourceURL;
							content.data = getUpdatedResourceContent(resourceURL, options) || content.data;
							stylesheetInfo.stylesheet = parseStylesheet(content.data);
							const ancestorStyleSheets = new Set(importedStyleSheets);
							ancestorStyleSheets.add(requestedURL);
							ancestorStyleSheets.add(resourceURL);
							await this.resolveImportURLs(stylesheetInfo, resourceURL, options, workStylesheet, resources, stylesheets, ancestorStyleSheets, { stylesheetURL: resourceURL, stylesheetReferrerPolicy: content.referrerPolicy });
							urlNode.importedChildren = stylesheetInfo.stylesheet.children;
							urlNode.importedMediaText = mediaText;
							urlNode.importedLayerName = layerName;
							urlNode.importedSupportsCondition = supportsCondition;
						}
					}
				}
			}));
		}

		async resolveLinkStylesheetURLs(stylesheetInfo, element, resourceURL, baseURI, options, workStylesheet, resources, stylesheets) {
			resourceURL = normalizeURL(resourceURL);
			if (resourceURL && resourceURL != baseURI && resourceURL != ABOUT_BLANK_URI) {
				const content = await util.getContent(resourceURL, {
					maxResourceSize: options.maxResourceSize,
					maxResourceSizeEnabled: options.maxResourceSizeEnabled,
					charset: options.charset,
					frameId: options.frameId,
					documentURL: options.documentURL,
					resourceReferrer: options.resourceReferrer,
					referrerPolicy: getReferrerPolicy(element),
					validateTextContentType: true,
					baseURI: baseURI,
					blockMixedContent: options.blockMixedContent,
					expectedType: "stylesheet",
					acceptHeaders: options.acceptHeaders,
					networkTimeout: options.networkTimeout,
					manifestEntries: options.manifestEntries
				});
				if (content.failed) {
					const liveContent = this.getLiveStylesheetContent(element, options);
					if (liveContent) {
						content.data = liveContent;
					}
				}
				if (!(matchCharsetEquals(content.data, content.charset) || matchCharsetEquals(content.data, options.charset))) {
					options = Object.assign({}, options, { charset: getCharset(content.data) });
					await this.resolveLinkStylesheetURLs(stylesheetInfo, element, resourceURL, baseURI, options, workStylesheet, resources, stylesheets);
				} else {
					resourceURL = content.resourceURL;
					content.data = getUpdatedResourceContent(content.resourceURL, options) || content.data;
					stylesheetInfo.stylesheet = parseStylesheet(content.data);
					await this.resolveImportURLs(stylesheetInfo, resourceURL, options, workStylesheet, resources, stylesheets, undefined, { stylesheetURL: resourceURL, stylesheetReferrerPolicy: content.referrerPolicy });
				}
			}
		}

		async processFrame(frameElement, pageData, options, resources, frameWindowId, frameData) {
			const name = getAvailableResourceName("frames/", resources.frames.size, options.reservedResourceNames) + "/";
			let sandbox = "allow-popups allow-top-navigation-by-user-activation allow-scripts";
			if (pageData.content.match(NOSCRIPT_TAG_FOUND) || pageData.content.match(CANVAS_TAG_FOUND) || pageData.content.match(SCRIPT_TAG_FOUND) || options.saveRawPage) {
				sandbox += " allow-modals allow-downloads allow-pointer-lock";
			}
			frameElement.setAttribute("sandbox", sandbox);
			if (frameElement.tagName.toUpperCase() == "OBJECT") {
				frameElement.setAttribute("data", name + "index.html");
			} else {
				frameElement.setAttribute("src", name + "index.html");
			}
			resources.frames.set(frameWindowId, { name, content: pageData.content, resources: pageData.resources, url: frameData.url, title: pageData.title });
		}

		async processFont(resourceURL, urlNode, originalResourceURL, baseURI, options, resources, batchRequest) {
			let { content, extension, indexResource, contentType } = await batchRequest.addURL(resourceURL, {
				asBinary: true,
				expectedType: "font",
				baseURI,
				blockMixedContent: options.blockMixedContent,
				...getStylesheetReferrer(resourceURL, options)
			});
			const name = this.testEmptyResource(content) ? util.EMPTY_RESOURCE : "fonts/" + indexResource + extension;
			if (!isDataURL(resourceURL) && options.saveOriginalURLs) {
				urlNode.value = "-sf-url-original(" + JSON.stringify(originalResourceURL) + ") " + name;
			} else {
				urlNode.value = name;
			}
			if (!this.testEmptyResource(content)) {
				resources.fonts.set(indexResource, { name, content, extension, contentType, url: resourceURL });
			}
		}

		async removeUnusedGlyphs(stylesheets, fonts, options) {
			const rangesByName = new Map();
			this.getFontFacesGlyphRanges(stylesheets, options).forEach(({ urlNodes, ranges }) => urlNodes.forEach(urlNode => {
				const name = getResourceName(urlNode.value);
				if (!rangesByName.has(name) || rangesByName.get(name)) {
					rangesByName.set(name, ranges ? (rangesByName.get(name) || []).concat(ranges) : null);
				}
			}));
			await Promise.all(Array.from(fonts.values()).map(async resource => {
				const ranges = rangesByName.get(resource.name);
				if (ranges && resource.content) {
					const content = await fontGlyphsMinifier.process(resource.content, ranges, { brotli: util.brotli });
					if (content) {
						resource.content = content;
					}
				}
			}));
		}

		groupDuplicateFonts(stylesheets, fonts) {
			const canonicalNames = new Map();
			const fontResources = [...fonts]
				.filter(([, resource]) => resource.content)
				.sort(([indexResource], [otherIndexResource]) => indexResource - otherIndexResource);
			fontResources.forEach(([indexResource, resource], index) => {
				const original = fontResources.slice(0, index).find(([, previousResource]) => testSameContent(previousResource.content, resource.content));
				if (original) {
					canonicalNames.set(resource.name, original[1].name);
					fonts.delete(indexResource);
				}
			});
			if (canonicalNames.size) {
				stylesheets.forEach(stylesheetInfo => {
					if (stylesheetInfo.stylesheet) {
						getUrlFunctions(stylesheetInfo.stylesheet).forEach(urlNode => replaceResourceName(urlNode, canonicalNames));
					}
				});
			}
		}

		groupDuplicateImages(doc, stylesheets, styles, images) {
			const canonicalNames = new Map();
			const resourcesBySize = new Map();
			[...images]
				.filter(([, resource]) => resource.content && resource.content.length)
				.sort(([indexResource], [otherIndexResource]) => compareResourceKeys(indexResource, otherIndexResource))
				.forEach(([indexResource, resource]) => {
					const sameSizeResources = resourcesBySize.get(resource.content.length) || [];
					const original = sameSizeResources.find(previousResource => previousResource.extension == resource.extension && testSameContent(previousResource.content, resource.content));
					if (original) {
						canonicalNames.set(resource.name, original.name);
						images.delete(indexResource);
					} else {
						sameSizeResources.push(resource);
						resourcesBySize.set(resource.content.length, sameSizeResources);
					}
				});
			if (canonicalNames.size) {
				stylesheets.forEach(stylesheetInfo => {
					if (stylesheetInfo.stylesheet) {
						getUrlFunctions(stylesheetInfo.stylesheet).forEach(urlNode => replaceResourceName(urlNode, canonicalNames));
					}
				});
				styles.forEach(declarationList => getUrlFunctions(declarationList).forEach(urlNode => replaceResourceName(urlNode, canonicalNames)));
				doc.querySelectorAll(IMAGE_ATTRIBUTE_SELECTOR).forEach(element => {
					IMAGE_ATTRIBUTE_NAMES.forEach(attributeName => {
						const value = element.getAttribute(attributeName);
						if (value !== null) {
							const canonicalName = getCanonicalName(value, canonicalNames);
							if (canonicalName) {
								element.setAttribute(attributeName, canonicalName);
							} else if (attributeName == SRCSET_ATTRIBUTE_NAME) {
								const srcset = util.parseSrcset(value);
								if (srcset.some(srcsetValue => getCanonicalName(srcsetValue.url, canonicalNames))) {
									element.setAttribute(attributeName, serializeSrcset(srcset.map(srcsetValue => Object.assign({}, srcsetValue, { url: getCanonicalName(srcsetValue.url, canonicalNames) || srcsetValue.url }))));
								}
							}
						}
					});
				});
			}
		}

		async processStyle(ruleData, options, resources, batchRequest) {
			const urls = getUrlFunctions(ruleData);
			await Promise.all(urls.map(async urlNode => {
				const originalResourceURL = urlNode.value;
				if (!options.blockImages) {
					const resourceURL = normalizeURL(originalResourceURL);
					if ((!testIgnoredPath(resourceURL) && testValidURL(resourceURL)) || testGeneratedDataURI(resourceURL, options)) {
						let { content, indexResource, contentType, extension } = await batchRequest.addURL(resourceURL,
							{ asBinary: true, expectedType: "image", ...getStylesheetReferrer(resourceURL, options) });
						const emptyResource = this.testEmptyResource(content);
						const imageResource = emptyResource ? { urlValue: util.EMPTY_RESOURCE } : getImageResource(content, indexResource, extension, getURLHash(originalResourceURL), resources);
						if (!isDataURL(resourceURL) && options.saveOriginalURLs) {
							urlNode.value = "-sf-url-original(" + JSON.stringify(originalResourceURL) + ") " + imageResource.urlValue;
						} else {
							urlNode.value = imageResource.urlValue;
						}
						if (!emptyResource) {
							resources.images.set(imageResource.key, { name: imageResource.name, content: imageResource.content, extension, contentType, url: resourceURL });
						}
					}
				} else if (!originalResourceURL.startsWith(FRAGMENT_URL_PREFIX) && !isLinkedImageURL(normalizeURL(originalResourceURL), options)) {
					urlNode.value = util.EMPTY_RESOURCE;
				}
			}));
		}

		async processAttribute(doc, resourceElements, attributeName, baseURI, options, expectedType, resources, removeElementIfMissing, batchRequest) {
			await Promise.all(Array.from(resourceElements).map(async resourceElement => {
				let resourceURL = resourceElement.getAttribute(attributeName);
				if (resourceURL != null) {
					const hash = getURLHash(resourceURL);
					resourceURL = normalizeURL(resourceURL);
					let originURL = resourceElement.dataset.singleFileOriginURL;
					if (options.saveOriginalURLs && !isDataURL(resourceURL)) {
						resourceElement.setAttribute("data-sf-original-" + attributeName, resourceURL);
					}
					delete resourceElement.dataset.singleFileOriginURL;
					const generatedDataURI = testGeneratedDataURI(resourceURL, options);
					if (!expectedType || !options["block" + expectedType.charAt(0).toUpperCase() + expectedType.substring(1) + "s"]) {
						if (!testIgnoredPath(resourceURL) || generatedDataURI) {
							this.setAttributeEmpty(resourceElement, attributeName, expectedType);
							if (testValidPath(resourceURL)) {
								if (!generatedDataURI) {
									if (resourceURL.trim()) {
										try {
											resourceURL = util.resolveURL(resourceURL, baseURI);
											// eslint-disable-next-line no-unused-vars
										} catch (error) {
											// ignored
										}
									}
								}
								if (testValidURL(resourceURL) || generatedDataURI) {
									const declaredContentType = ["OBJECT", "EMBED"].includes(resourceElement.tagName.toUpperCase()) ? resourceElement.getAttribute("type") : "";
									let { content, indexResource, extension, contentType } = await batchRequest.addURL(resourceURL,
										{ asBinary: true, expectedType, contentType: declaredContentType, referrerPolicy: getReferrerPolicy(resourceElement) });
									if (originURL && this.testEmptyResource(content)) {
										try {
											originURL = util.resolveURL(originURL, baseURI);
											// eslint-disable-next-line no-unused-vars
										} catch (error) {
											// ignored
										}
										if (originURL != resourceURL) {
											try {
												resourceURL = originURL;
												let originContent = await util.getContent(resourceURL, {
													asBinary: true,
													expectedType,
													contentType: declaredContentType,
													maxResourceSize: options.maxResourceSize,
													maxResourceSizeEnabled: options.maxResourceSizeEnabled,
													frameId: options.windowId,
													documentURL: options.documentURL,
													resourceReferrer: options.resourceReferrer,
													referrerPolicy: getReferrerPolicy(resourceElement),
													acceptHeaders: options.acceptHeaders,
													networkTimeout: options.networkTimeout,
													manifestEntries: options.manifestEntries
												});
												if (options.blockScripts) {
													originContent = await getScriptlessResourceContent(originContent, extension);
												}
												({ data: content, contentType } = originContent);
												// eslint-disable-next-line no-unused-vars
											} catch (error) {
												// ignored
											}
										}
									}
									if (options.blockScripts && testEmbeddedElement(resourceElement) && !this.testEmptyResource(content)) {
										const embeddedContent = getScriptlessEmbeddedContent(content, contentType);
										if (embeddedContent) {
											if (embeddedContent.content != content || embeddedContent.extension != extension) {
												indexResource += EMBEDDED_RESOURCE_KEY_SUFFIX;
											}
											({ content, contentType, extension } = embeddedContent);
										} else {
											content = undefined;
										}
									}
									if (options.imageReductionFactor > 1 && expectedType == "image" && attributeName != "background" && !this.testEmptyResource(content)) {
										const dataURI = await resizeImage(doc, await toDataURI(new Blob([content], { type: contentType })), options, resourceElement);
										content = (await util.getContent(dataURI, { asBinary: true })).data;
									}
									if (removeElementIfMissing && this.testEmptyResource(content)) {
										resourceElement.remove();
									} else if (!this.testEmptyResource(content)) {
										const imageResource = getImageResource(content, indexResource, extension, hash, resources);
										resourceElement.setAttribute(attributeName, imageResource.urlValue);
										setEmbeddedResourceType(resourceElement, contentType, options.blockScripts);
										removeCrossOriginAttribute(resourceElement);
										resources.images.set(imageResource.key, { name: imageResource.name, content: imageResource.content, extension, contentType, url: resourceURL });
									}
								}
							}
						}
					} else {
						const linkedImageURL = expectedType == "image" && getLinkedImageURL(resourceElement, resourceURL, baseURI, options);
						if (linkedImageURL) {
							resourceElement.setAttribute(attributeName, linkedImageURL + hash);
						} else {
							this.setAttributeEmpty(resourceElement, attributeName, expectedType);
						}
					}
				}
			}));
		}

		async processImageSrcset(resourceURL, srcsetValue, resources, batchRequest, resourceElement) {
			const { content, indexResource, extension, contentType } = await batchRequest.addURL(resourceURL, { asBinary: true, expectedType: "image", referrerPolicy: getReferrerPolicy(resourceElement) });
			resourceElement.removeAttribute(CROSS_ORIGIN_ATTRIBUTE_NAME);
			if (this.testEmptyResource(content)) {
				return "";
			}
			const imageResource = getImageResource(content, indexResource, extension, getURLHash(srcsetValue.url), resources);
			resources.images.set(imageResource.key, { name: imageResource.name, content: imageResource.content, extension, contentType, url: resourceURL });
			return serializeSrcset([Object.assign({}, srcsetValue, { url: imageResource.urlValue })]);
		}

		testEmptyResource(resource) {
			return !resource;
		}

		generateStylesheetContent(stylesheet, options) {
			this.replacePseudoClassDefined(stylesheet);
			let stylesheetContent = cssTree.generate(stylesheet);
			if (options.saveOriginalURLs) {
				stylesheetContent = replaceOriginalURLs(stylesheetContent);
			}
			return stylesheetContent;
		}

		getAdditionalPageData(doc, content, pageResources) {
			const resources = {};
			let textContent = content;
			pageResources.stylesheets.forEach(resource => textContent += resource.content);
			Object.keys(pageResources).forEach(resourceType => {
				const unusedResources = Array.from(pageResources[resourceType]).filter(([, value]) => !textContent.includes(value.name));
				unusedResources.forEach(([indexResource]) => pageResources[resourceType].delete(indexResource));
				const orderedResources = Array.from(pageResources[resourceType]);
				if (orderedResources.every(([indexResource]) => typeof indexResource == "number" || REGEXP_DERIVED_RESOURCE_KEY.test(indexResource))) {
					orderedResources.sort(([indexResource], [otherIndexResource]) => compareResourceKeys(indexResource, otherIndexResource));
				}
				resources[resourceType] = orderedResources.map(([, resource]) => resource);
			});
			const viewportElement = doc.head.querySelector("meta[name=viewport]");
			const viewport = viewportElement ? viewportElement.content : null;
			const doctype = util.getDoctypeString(doc);
			return {
				doctype,
				resources,
				viewport
			};
		}

		async processScript(element, resourceURL, options, charset, batchRequest, resources) {
			let { content, indexResource, extension, contentType } = await batchRequest.addURL(resourceURL, {
				asBinary: true,
				charset: charset != UTF8_CHARSET && charset,
				maxResourceSize: options.maxResourceSize,
				maxResourceSizeEnabled: options.maxResourceSizeEnabled,
				frameId: options.windowId,
				resourceReferrer: options.resourceReferrer,
				referrerPolicy: getReferrerPolicy(element),
				baseURI: options.baseURI,
				blockMixedContent: options.blockMixedContent,
				expectedType: "script",
				acceptHeaders: options.acceptHeaders,
				networkTimeout: options.networkTimeout
			});
			content = getUpdatedResourceContent(resourceURL, options) || content;
			// the extension is taken from the URL when the content type is not in the map, and a
			// script URL says nothing about the content: a module served as text/javascript from a
			// ".ts" URL was named ".ts", stored uncompressed and served back as video/mp2t, which
			// the browser refuses to execute. Stylesheets have always been named this way
			const name = "scripts/" + indexResource + SCRIPT_EXTENSION;
			element.setAttribute("src", name);
			element.removeAttribute(CROSS_ORIGIN_ATTRIBUTE_NAME);
			resources.scripts.set(indexResource, { name, content, extension, contentType, url: resourceURL });
		}

		async processWorklet(scriptElement, resourceURL, workletOptions, options, charset, batchRequest, resources) {
			let { content, indexResource, extension, contentType } = await batchRequest.addURL(resourceURL, {
				asBinary: true,
				charset: charset != UTF8_CHARSET && charset,
				maxResourceSize: options.maxResourceSize,
				maxResourceSizeEnabled: options.maxResourceSizeEnabled,
				frameId: options.windowId,
				resourceReferrer: options.resourceReferrer,
				baseURI: options.baseURI,
				blockMixedContent: options.blockMixedContent,
				expectedType: "script",
				acceptHeaders: options.acceptHeaders,
				networkTimeout: options.networkTimeout
			});
			const name = "scripts/" + indexResource + SCRIPT_EXTENSION;
			if (workletOptions) {
				scriptElement.textContent += `  CSS.paintWorklet.addModule("${name}", ${JSON.stringify(workletOptions)});\n`;
			} else {
				scriptElement.textContent += `  CSS.paintWorklet.addModule("${name}");\n`;
			}
			resources.worklets.set(indexResource, { name, workletOptions, content, extension, contentType, url: resourceURL });
		}

		setMetaCSP(metaElement, options) {
			metaElement.content = "default-src 'none'; connect-src 'self' data: blob:; font-src 'self' data: blob:; img-src 'self' data: blob:" + getLinkedImagesCSPSources(options) + "; style-src 'self' 'unsafe-inline' data: blob:; frame-src 'self' data: blob:; media-src 'self' data: blob:; script-src 'self' 'unsafe-inline' data: blob:; object-src 'self' data: blob:; form-action 'none'; base-uri 'none';";
		}

		async processFontFaceRule(ruleData, fontInfo, fontResources, fontTests, stats) {
			await Promise.all(fontInfo.map(async source => {
				if (fontTests.has(source.src)) {
					source.valid = fontTests.get(source.src);
				} else {
					if (FontFace && source.fontUrl) {
						const resourceEntry = [...fontResources].find(([, resource]) => source.fontUrl && resource.name == source.fontUrl);
						if (resourceEntry) {
							const resource = resourceEntry[1];
							const fontFace = new FontFace("test-font", new Uint8Array(resource.content).buffer);
							try {
								let timeout;
								await Promise.race([
									fontFace.load().then(() => fontFace.loaded).then(() => { source.valid = true; globalThis.clearTimeout(timeout); }),
									new Promise(resolve => timeout = globalThis.setTimeout(() => { source.valid = true; resolve(); }, FONT_MAX_LOAD_DELAY))
								]);
							} catch (error) {
								if (error.name == "NetworkError") {
									source.valid = true;
								} else {
									const fontFace = new FontFace("test-font", "url(" + resource.url + ")");
									try {
										let timeout;
										await Promise.race([
											fontFace.load().then(() => fontFace.loaded).then(() => { source.valid = true; globalThis.clearTimeout(timeout); }),
											new Promise(resolve => timeout = globalThis.setTimeout(() => { source.valid = true; resolve(); }, FONT_MAX_LOAD_DELAY))
										]);
										// eslint-disable-next-line no-unused-vars
									} catch (error) {
										// ignored
									}
								}
							}
						} else {
							source.valid = true;
						}
					} else {
						source.valid = true;
					}
					fontTests.set(source.src, source.valid);
				}
			}));
			const findSourceByFormat = (fontFormat, testValidity) => util.findLast(fontInfo, source => !source.src.match(EMPTY_URL_SOURCE) && !source.tech && source.format == fontFormat && (!testValidity || source.valid));
			const findSourceByContentType = (contentType, testValidity) => util.findLast(fontInfo, source => !source.src.match(EMPTY_URL_SOURCE) && !source.tech && source.contentType == contentType && (!testValidity || source.valid));
			const filterSources = fontSource => fontInfo.filter(source => source == fontSource || source.src.startsWith(LOCAL_SOURCE) || (source.tech && source.valid));
			stats.fonts.processed += fontInfo.length;
			stats.fonts.discarded += fontInfo.length;
			const woffFontFound =
				findSourceByFormat("woff2-variations", true) || findSourceByFormat("woff2", true) || findSourceByFormat("woff", true) ||
				findSourceByContentType("font/woff2", true) || findSourceByContentType("font/woff", true) || findSourceByContentType("application/font-woff", true) || findSourceByContentType("application/x-font-woff", true);
			if (woffFontFound) {
				fontInfo = filterSources(woffFontFound);
			} else {
				const ttfFontFound =
					findSourceByFormat("truetype-variations", true) || findSourceByFormat("truetype", true) ||
					findSourceByContentType("font/ttf", true) || findSourceByContentType("application/x-font-ttf", true) || findSourceByContentType("application/x-font-ttf", true) || findSourceByContentType("application/x-font-truetype", true);
				if (ttfFontFound) {
					fontInfo = filterSources(ttfFontFound);
				} else {
					const otfFontFound =
						findSourceByFormat("opentype") || findSourceByFormat("embedded-opentype") ||
						findSourceByContentType("font/otf") || findSourceByContentType("application/x-font-opentype") || findSourceByContentType("application/font-sfnt");
					if (otfFontFound) {
						fontInfo = filterSources(otfFontFound);
					} else {
						fontInfo = fontInfo.filter(source => !source.src.match(EMPTY_URL_SOURCE) && (source.valid) || source.src.startsWith(LOCAL_SOURCE));
					}
				}
			}
			stats.fonts.discarded -= fontInfo.length;
			const removedNodes = [];
			for (let node = ruleData.block.children.head; node; node = node.next) {
				if (node.data.property == "src") {
					removedNodes.push(node);
				}
			}
			removedNodes.pop();
			removedNodes.forEach(node => ruleData.block.children.remove(node));
			const srcDeclaration = ruleData.block.children.filter(node => node.property == "src").tail;
			if (srcDeclaration) {
				if (!fontInfo.length) {
					return false;
				}
				fontInfo.reverse();
				try {
					srcDeclaration.data.value = cssTree.parse(fontInfo.map(fontSource => fontSource.src).join(","), { context: "value", parseCustomProperty: true });
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					// ignored
				}
			}
			return true;
		}
	};
}

function isEmptyStylesheet(stylesheet) {
	return !stylesheet || !stylesheet.children || !stylesheet.children.size;
}

function removeCrossOriginAttribute(element) {
	element.removeAttribute(CROSS_ORIGIN_ATTRIBUTE_NAME);
	const parentElement = element.parentElement;
	if (element.tagName.toUpperCase() == SOURCE_TAG_NAME && parentElement && MEDIA_TAG_NAMES.includes(parentElement.tagName.toUpperCase())) {
		parentElement.removeAttribute(CROSS_ORIGIN_ATTRIBUTE_NAME);
	}
}

function removeImportRule(parentStylesheet, importNode) {
	let importItem, importList;
	cssTree.walk(parentStylesheet, {
		visit: "Atrule",
		enter(node, item, list) {
			if (node === importNode) {
				importItem = item;
				importList = list;
			}
		}
	});
	if (importItem) {
		importList.remove(importItem);
	}
}

function testGeneratedDataURI(resourceURL, options) {
	return Boolean(options.generatedDataURIs && options.generatedDataURIs.has(resourceURL));
}

function testSameContent(content, otherContent) {
	if (content.length != otherContent.length) {
		return false;
	}
	const decoder = new TextDecoder(SINGLE_BYTE_ENCODING);
	for (let offset = 0; offset < content.length; offset += CONTENT_COMPARISON_CHUNK_SIZE) {
		const length = Math.min(CONTENT_COMPARISON_CHUNK_SIZE, content.length - offset);
		const chunk = decoder.decode(new Uint8Array(content.buffer, content.byteOffset + offset, length));
		const otherChunk = decoder.decode(new Uint8Array(otherContent.buffer, otherContent.byteOffset + offset, length));
		if (chunk != otherChunk) {
			return false;
		}
	}
	return true;
}

function getResourceName(value) {
	const index = value.lastIndexOf(" ");
	return index == -1 ? value : value.substring(index + 1);
}

function getCanonicalName(value, canonicalNames) {
	const hash = getURLHash(value);
	const name = hash ? value.substring(0, value.length - hash.length) : value;
	if (canonicalNames.has(name)) {
		return canonicalNames.get(name) + hash;
	}
}

function replaceResourceName(urlNode, canonicalNames) {
	const hash = getURLHash(urlNode.value.substring(urlNode.value.lastIndexOf(" ") + 1));
	const value = hash ? urlNode.value.substring(0, urlNode.value.length - hash.length) : urlNode.value;
	canonicalNames.forEach((canonicalName, name) => {
		if (value == name) {
			urlNode.value = canonicalName + hash;
		} else if (value.endsWith(" " + name)) {
			urlNode.value = value.substring(0, value.length - name.length) + canonicalName + hash;
		}
	});
}

function getImageResource(content, indexResource, extension, hash, resources) {
	const name = "images/" + indexResource + extension;
	if (hash && extension == SVG_EXTENSION) {
		const { content: fragmentContent, hashUsed } = getSVGFragment(getSVGDocument(resources, indexResource, () => content), hash);
		if (fragmentContent) {
			const fragmentName = "images/" + indexResource + "-" + hash.substring(1).replace(/[^\w-]/g, "_") + extension;
			return { content: new TextEncoder().encode(fragmentContent), key: indexResource + hash, name: fragmentName, urlValue: fragmentName };
		} else {
			return { content, key: indexResource, name, urlValue: hashUsed ? name + hash : name };
		}
	}
	return { content, key: indexResource, name, urlValue: name };
}

function compareResourceKeys(resourceKey, otherResourceKey) {
	const index = parseInt(resourceKey, 10);
	const otherIndex = parseInt(otherResourceKey, 10);
	return index == otherIndex ? String(resourceKey).localeCompare(String(otherResourceKey)) : index - otherIndex;
}