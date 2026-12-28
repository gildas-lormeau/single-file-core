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

/* global btoa, atob, TextEncoder, TextDecoder */

import { parse } from "./template-parser.js";
import { getContentSize, digest, getValidFilename } from "./../core/helper.js";
import { EMOJI_NAMES } from "./emoji-names.js";
import { PUBLIC_SUFFIXES } from "./public-suffixes.js";

const Blob = globalThis.Blob;
const URL = globalThis.URL;
const Intl = globalThis.Intl;
const URLSearchParams = globalThis.URLSearchParams;
const navigator = globalThis.navigator;

const SINGLE_FILE_URL = "https://www.getsinglefile.com";
const REGEXP_ESCAPE = /([{}()^$&.*?/+|[\\\\]|\]|-)/g;
const PUNYCODE_PREFIX = "xn--";
const PUNYCODE_BASE = 36;
const PUNYCODE_MIN_THRESHOLD = 1;
const PUNYCODE_MAX_THRESHOLD = 26;
const PUNYCODE_SKEW = 38;
const PUNYCODE_DAMP = 700;
const PUNYCODE_INITIAL_BIAS = 72;
const PUNYCODE_INITIAL_CODE_POINT = 128;
const REGEXP_CREDENTIAL_OPTION_NAME = /(password|token|secret|key)$/i;
const CREDENTIAL_OPTION_NAMES = ["httpHeaders", "browserCookies"];
const REGEXP_IP_ADDRESS = /^(\d+\.){3}\d+$|^\[.*\]$/;
const MAX_CODE_POINT = 0x10FFFF;
const MIN_SURROGATE = 0xD800;
const MAX_SURROGATE = 0xDFFF;
const REPLACEMENT_CHARACTER = "\uFFFD";
const REGEXP_ENTITY = /&(#\d+|#[xX][\da-fA-F]+|[a-zA-Z][a-zA-Z\d]*);/g;
const NAMED_ENTITIES = {
	amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ",
	copy: "©", reg: "®", trade: "™", deg: "°",
	ndash: "–", mdash: "—", hellip: "…", middot: "·", bull: "•",
	lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", laquo: "«", raquo: "»",
	euro: "€", pound: "£", yen: "¥", cent: "¢", sect: "§", para: "¶",
	times: "×", divide: "÷", plusmn: "±", frac12: "½", frac14: "¼", frac34: "¾",
	agrave: "à", aacute: "á", acirc: "â", atilde: "ã", auml: "ä", aring: "å", aelig: "æ", ccedil: "ç",
	egrave: "è", eacute: "é", ecirc: "ê", euml: "ë", igrave: "ì", iacute: "í", icirc: "î", iuml: "ï",
	ntilde: "ñ", ograve: "ò", oacute: "ó", ocirc: "ô", otilde: "õ", ouml: "ö", oslash: "ø",
	ugrave: "ù", uacute: "ú", ucirc: "û", uuml: "ü", yacute: "ý", yuml: "ÿ", szlig: "ß",
	Agrave: "À", Aacute: "Á", Acirc: "Â", Atilde: "Ã", Auml: "Ä", Aring: "Å", AElig: "Æ", Ccedil: "Ç",
	Egrave: "È", Eacute: "É", Ecirc: "Ê", Euml: "Ë", Igrave: "Ì", Iacute: "Í", Icirc: "Î", Iuml: "Ï",
	Ntilde: "Ñ", Ograve: "Ò", Oacute: "Ó", Ocirc: "Ô", Otilde: "Õ", Ouml: "Ö", Oslash: "Ø",
	Ugrave: "Ù", Uacute: "Ú", Ucirc: "Û", Uuml: "Ü", Yacute: "Ý"
};

const EMOJI_MODIFIERS = "(?:\\ufe0f|[\\u{1f3fb}-\\u{1f3ff}])";
const REGEXP_EMOJI_MODIFIERS = new RegExp(EMOJI_MODIFIERS, "gu");

const VALUE_SLASH = "\u0000";
const MAX_NESTING_DEPTH = 100;
const REGEXP_ESCAPES = /(?:%[\da-fA-F]{2})+/g;
const ESCAPE_LENGTH = 3;
const MAX_ESCAPES_LENGTH = 12;
const ESCAPE_CHARACTER = "\\";
const ARGUMENTS_START = "<";
const ARGUMENTS_END = ">";
const REGEXP_VALUE_SLASHES = new RegExp(VALUE_SLASH + "+", "g");

let regExpEmojis;

export { formatFilename, evalTemplate, getSite };

async function formatFilename(content, doc, options) {
	let filename = (await evalTemplate(options.filenameTemplate, options, content, doc)) || "";
	filename = filename.trim();
	if (options.replaceEmojisInFilename) {
		let previousMatchEnd;
		filename = filename.replace(getEmojisRegExp(), (match, emoji, offset, string) => {
			const prefix = offset !== previousMatchEnd && testWordCharacter(string[offset - 1]) ? " " : "";
			previousMatchEnd = offset + match.length;
			return prefix + "_" + (EMOJI_NAMES[emoji.replace(REGEXP_EMOJI_MODIFIERS, "")] || EMOJI_NAMES[emoji]) + "_" + (testWordCharacter(string[previousMatchEnd]) ? " " : "");
		});
	}
	const { filenameReplacementCharacter } = options;
	const { replacedCharacters, replacementCharacters } = getFolderSafeReplacements(options);
	filename = getValidFilename(filename, replacedCharacters, filenameReplacementCharacter, replacementCharacters);
	filename = filename.replace(/\s/g, " ");
	if (!options.backgroundSave) {
		filename = filename.replace(/\//g, filenameReplacementCharacter);
	}
	if (!options.keepFilename && ((options.filenameMaxLengthUnit == "bytes" && getContentSize(filename) > options.filenameMaxLength) || filename.length > options.filenameMaxLength)) {
		const filenameExtension = "." + getFilenameExtension(options);
		let extension;
		if (filename.endsWith(filenameExtension)) {
			extension = filenameExtension;
		} else {
			const extensionMatch = filename.match(/(\.[^.]{3,4})$/);
			extension = extensionMatch && extensionMatch[0] && extensionMatch[0].length > 1 ? extensionMatch[0] : "";
		}
		const suffix = "…" + extension;
		const maxLength = Math.max(options.filenameMaxLength - (options.filenameMaxLengthUnit == "bytes" ? getContentSize(suffix) : suffix.length), 0);
		filename = options.filenameMaxLengthUnit == "bytes" ? await truncateText(filename, maxLength) : truncateCharacters(filename, maxLength);
		filename = filename + suffix;
	}
	if (!filename) {
		filename = "Unnamed page";
	}
	if (filename.startsWith(".")) {
		const nameWithoutExtension = filename.replace(/\.[^.]{3,4}$/, "");
		if (/^\.*$/.test(nameWithoutExtension)) {
			filename = "Unnamed page" + filename;
		} else {
			filename = filenameReplacementCharacter + filename;
		}
	}
	return filename.trim();
}

function getValidDate(value, defaultDate) {
	if (value) {
		const date = typeof value.getTime == "function" ? value : new Date(value);
		return isNaN(date.getTime()) ? defaultDate : date;
	} else {
		return value;
	}
}

async function evalTemplate(template = "", options, content, doc, context = {}) {
	if (getNestingDepth(template) > MAX_NESTING_DEPTH) {
		return template;
	}
	const { dontReplaceSlash } = context;
	const saveDate = getValidDate(options.saveDate, new Date());
	const visitDate = getValidDate(options.visitDate, saveDate);
	context.currentDate = saveDate || new Date();
	const url = new URL(options.saveUrl || options.url);
	const urlHref = decode(url.href);
	const params = Array.from(new URLSearchParams(url.search));
	const bookmarkFolder = (options.bookmarkFolders && options.bookmarkFolders.join("/")) || "";
	const dontReplaceSlashIfUndefined = dontReplaceSlash === undefined ? true : dontReplaceSlash;
	const isIPAddress = REGEXP_IP_ADDRESS.test(url.hostname);
	const urlHostname = isIPAddress ? url.hostname : decodeHostname(url.hostname.replace(/\.$/, ""));
	const urlSuffix = isIPAddress ? undefined : getPublicSuffix(urlHostname);
	const urlDomainName = urlSuffix ? urlHostname.substring(0, urlHostname.length - urlSuffix.length - 1) : urlHostname;
	const indexLastDotCharacter = isIPAddress ? -1 : urlDomainName.lastIndexOf(".");
	let urlSubDomains = urlDomainName.substring(0, indexLastDotCharacter == -1 ? 0 : indexLastDotCharacter);
	const urlDomain = urlDomainName.substring(urlSubDomains.length ? urlSubDomains.length + 1 : 0);
	const urlRoot = urlSuffix ? urlDomain + "." + urlSuffix : urlHostname;
	if (urlSubDomains.startsWith("www.")) {
		urlSubDomains = urlSubDomains.substring(4);
	} else if (urlSubDomains == "www") {
		urlSubDomains = "";
	}
	const variables = {
		"navigator-language": { getter: () => navigator.language },
		"page-title": { getter: () => decodeEntities(options.title) },
		"page-heading": { getter: () => decodeEntities(options.info.heading) },
		"page-language": { getter: () => options.info.lang },
		"page-description": { getter: () => decodeEntities(options.info.description) },
		"page-author": { getter: () => decodeEntities(options.info.author) },
		"page-creator": { getter: () => decodeEntities(options.info.creator) },
		"page-publisher": { getter: () => decodeEntities(options.info.publisher) },
		"url-hash": { getter: () => decodeComponent(url.hash.substring(1)) },
		"url-host": { getter: () => url.port ? urlHostname + ":" + url.port : urlHostname },
		"url-hostname": { getter: () => urlHostname },
		"url-hostname-suffix": { getter: () => urlSuffix },
		"url-hostname-domain": { getter: () => urlDomain },
		"url-hostname-root": { getter: () => urlRoot },
		"url-hostname-subdomains": { getter: () => urlSubDomains },
		"url-href": { getter: () => urlHref, dontReplaceSlash: dontReplaceSlashIfUndefined },
		"url-href-digest-sha-1": { getter: urlHref ? async () => digest("SHA-1", urlHref) : "" },
		"url-href-flat": { getter: () => decode(url.href), dontReplaceSlash: false },
		"url-referrer": { getter: () => decode(options.referrer || ""), dontReplaceSlash: dontReplaceSlashIfUndefined },
		"url-referrer-flat": { getter: () => decode(options.referrer || ""), dontReplaceSlash: false },
		"url-password": { getter: () => decodeComponent(url.password) },
		"url-pathname": { getter: () => decode(url.pathname).replace(/^\//, "").replace(/\/$/, ""), dontReplaceSlash: dontReplaceSlashIfUndefined },
		"url-pathname-flat": { getter: () => decode(url.pathname), dontReplaceSlash: false },
		"url-port": { getter: () => url.port },
		"url-protocol": { getter: () => url.protocol },
		"url-search": { getter: () => decode(url.search.substring(1)) },
		"url-username": { getter: () => decodeComponent(url.username) },
		"url-original": { getter: () => options.originalUrl },
		"tab-id": { getter: () => options.tabId },
		"tab-index": { getter: () => options.tabIndex },
		"url-last-segment": { getter: () => getLastSegment(url, urlHostname) },
		"url-filename": {
			getter: () => {
				const pathname = url.pathname;
				const segments = pathname.split("/");
				if (pathname.endsWith("/")) {
					return "";
				} else {
					const lastSegment = segments[segments.length - 1];
					return decode(lastSegment);
				}
			}, dontReplaceSlash: dontReplaceSlashIfUndefined
		},
		"bookmark-pathname": { getter: () => bookmarkFolder, dontReplaceSlash: dontReplaceSlashIfUndefined },
		"bookmark-pathname-flat": { getter: () => bookmarkFolder, dontReplaceSlash: false },
		"profile-name": { getter: () => options.profileName },
		"filename-extension": { getter: () => getFilenameExtension(options) },
		"save-action": { getter: () => options.selected ? "selection" : "page" },
		"singlefile-url": { getter: () => SINGLE_FILE_URL, dontReplaceSlash: dontReplaceSlashIfUndefined },
		"singlefile-name": { getter: () => options.applicationName },
		"singlefile-version": { getter: () => options.applicationVersion },
		"options-json": { getter: () => JSON.stringify(getFilteredOptions(options)) },
		"options-text": { getter: () => optionsToText(getFilteredOptions(options)) }
	};
	if (content) {
		variables["digest-sha-256"] = { getter: async () => digest("SHA-256", content) };
		variables["digest-sha-384"] = { getter: async () => digest("SHA-384", content) };
		variables["digest-sha-512"] = { getter: async () => digest("SHA-512", content) };
	}
	if (saveDate) {
		addDateVariables(saveDate);
	}
	if (visitDate) {
		addDateVariables(visitDate, "visit-");
	}
	const functions = {
		"if-empty": (...values) => {
			const defaultValue = values.pop();
			const foundValue = values.find(value => value);
			return foundValue ? foundValue : defaultValue;
		},
		"if-not-empty": (...values) => {
			const defaultValue = values.pop();
			const foundValue = values.find(value => value);
			return foundValue ? defaultValue : foundValue;
		},
		"if-equals": (value, otherValue = "", trueValue, falseValue) => value == otherValue ? trueValue : falseValue,
		"if-not-equals": (value, otherValue = "", trueValue, falseValue) => value != otherValue ? trueValue : falseValue,
		"if-contains": (value, otherValue = "", trueValue, falseValue) => value.includes(otherValue) ? trueValue : falseValue,
		"if-not-contains": (value, otherValue = "", trueValue, falseValue) => !value.includes(otherValue) ? trueValue : falseValue,
		"switch": (value, ...cases) => {
			const defaultValue = cases.length % 2 ? cases.pop() : undefined;
			const index = cases.findIndex((caseValue, caseIndex) => caseIndex % 2 == 0 && (caseValue || "") == value);
			return index == -1 ? defaultValue : cases[index + 1];
		},
		"substring": (value, start, end) => {
			const characters = Array.from(value);
			const indexStart = getCharacterIndex(start, 0, characters.length);
			const indexEnd = getCharacterIndex(end, characters.length, characters.length);
			return characters.slice(Math.min(indexStart, indexEnd), Math.max(indexStart, indexEnd)).join("");
		},
		"lowercase": value => value.toLowerCase(),
		"uppercase": value => value.toUpperCase(),
		"capitalize": value => {
			const [firstCharacter = "", ...otherCharacters] = Array.from(value);
			return firstCharacter.toUpperCase() + otherCharacters.join("");
		},
		"titlecase": value => value.replace(/((?:^|[^\p{L}\p{M}\p{N}'’])\p{M}*)(\p{L})/gu, (match, separator, letter) => separator + letter.toUpperCase()),
		"replace": (value, searchValue, replaceValue = "") => searchValue ? replaceAll(value, searchValue, () => replaceValue) : value,
		"trim": value => value.trim(),
		"trim-left": value => value.trimLeft(),
		"trim-right": value => value.trimRight(),
		"pad-left": (value, length, padString) => getPadding(value, length, padString) + value,
		"pad-right": (value, length, padString) => value + getPadding(value, length, padString),
		"repeat": (value, count) => count > 0 ? value.repeat(count) : "",
		"index-of": (value, searchValue = "", fromIndex) => getCharacterCount(value, value.indexOf(searchValue, getCodeUnitIndex(value, fromIndex))),
		"last-index-of": (value, searchValue = "", fromIndex) => getCharacterCount(value, value.lastIndexOf(searchValue, isNaN(Number(fromIndex)) ? undefined : getCodeUnitIndex(value, fromIndex))),
		"length": value => Array.from(value).length,
		"url-search-name": (index = 0) => params[index] && params[index][0],
		"url-search-value": (index = 0) => params[index] && params[index][1],
		"url-search-named-value": name => {
			const param = params.find(param => param[0] == name);
			return (param && param[1]);
		},
		"url-search": name => {
			const param = params.find(param => param[0] == name);
			return (param && param[1]);
		},
		"url-segment": (index = 0) => {
			const segments = decode(url.pathname).split("/");
			const lastSegment = segments.pop();
			if (lastSegment) {
				segments.push(removeExtension(lastSegment));
			}
			return segments[index];
		},
		"url-hostname-subdomain": (index = 0) => {
			const subdomains = urlSubDomains.split(".");
			return subdomains[subdomains.length - index - 1];
		},
		// eslint-disable-next-line no-unused-vars
		"stringify": value => { try { return JSON.stringify(value); } catch (error) { return value; } },
		"encode-base64": value => {
			// can be replaced with Uint8Array.toBase64() which should already be supported by most browsers
			// function taken from https://developer.mozilla.org/en-US/docs/Web/API/Window/btoa
			function bytesToBase64(bytes) {
				const binString = Array.from(bytes, (byte) =>
					String.fromCodePoint(byte),
				).join("");
				return btoa(binString);
			}

			const utf8Array = new TextEncoder().encode(value);
			return bytesToBase64(utf8Array);
		},
		"decode-base64": value => {
			// can be replaced with Uint8Array.fromBase64() which should already be supported by most browsers
			// function taken from https://developer.mozilla.org/en-US/docs/Web/API/Window/btoa
			function base64ToBytes(base64) {
				const binString = atob(base64);
				return Uint8Array.from(binString, (m) => m.codePointAt(0));
			}

			try {
				const utf8Array = base64ToBytes(value);
				return new TextDecoder("utf-8").decode(utf8Array);
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				return value;
			}
		},
		// eslint-disable-next-line no-unused-vars
		"encode-uri": value => { try { return encodeURI(value); } catch (error) { return value; } },
		"decode-uri": value => decode(value),
		// eslint-disable-next-line no-unused-vars
		"encode-uri-component": value => { try { return encodeURIComponent(value); } catch (error) { return value; } },
		"decode-uri-component": value => dontReplaceSlash ? decodeComponent(value) : value.split("/").map(part => decodeComponent(part).replace(/\/+/g, VALUE_SLASH)).join("/"),
		"date-locale": locales => context.currentDate.toLocaleDateString(locales),
		"time-locale": locales => context.currentDate.toLocaleTimeString(locales),
		"datetime-locale": locales => context.currentDate.toLocaleString(locales),
		"datetime-custom": (locale, year, month, day, weekday, hour, minute, second, hour12, timeZone, fractionalSecondDigits, timeZoneName, dayPeriod, era, localeMatcher) => {
			const date = context.currentDate;
			const options = {};
			setOption(options, "year", year);
			setOption(options, "month", month);
			setOption(options, "day", day);
			setOption(options, "weekday", weekday);
			setOption(options, "hour", hour);
			setOption(options, "minute", minute);
			setOption(options, "second", second);
			if (hour12 == "true" || hour12 == "false") {
				options.hour12 = hour12 == "true";
			} else if (!dayPeriod || dayPeriod == " ") {
				options.hour12 = false;
			}
			setOption(options, "timeZone", timeZone);
			setOption(options, "fractionalSecondDigits", fractionalSecondDigits);
			setOption(options, "timeZoneName", timeZoneName);
			setOption(options, "dayPeriod", dayPeriod);
			setOption(options, "era", era);
			setOption(options, "localeMatcher", localeMatcher);
			return new Intl.DateTimeFormat(locale, options).format(date);

			function setOption(options, name, value) {
				if (value == " ") {
					options[name] = undefined;
				} else if (value) {
					options[name] = value;
				}
			}
		},
		"option-value": key => {
			const filteredValue = getFilteredOptions(options)[key];
			if (filteredValue === undefined || filteredValue === null) {
				return "";
			} else {
				return JSON.stringify(filteredValue);
			}
		}
	};
	functions["length"].emptyArgumentValue = "0";
	functions["encode-base64"].dontReplaceSlash = Boolean(dontReplaceSlash);
	functions["decode-base64"].dontReplaceSlash = Boolean(dontReplaceSlash);
	["url-search-name", "url-search-value", "url-hostname-subdomain", "date-locale", "time-locale", "datetime-locale", "datetime-custom"].forEach(name => functions[name].acceptEmptyArgument = true);
	functions["url-search-name"].dontReplaceSlash = Boolean(dontReplaceSlash);
	functions["url-search-value"].dontReplaceSlash = Boolean(dontReplaceSlash);
	functions["url-search-named-value"].dontReplaceSlash = Boolean(dontReplaceSlash);
	functions["url-search"].dontReplaceSlash = Boolean(dontReplaceSlash);
	functions["date-locale"].dontReplaceSlash = Boolean(dontReplaceSlash);
	functions["time-locale"].dontReplaceSlash = Boolean(dontReplaceSlash);
	functions["datetime-locale"].dontReplaceSlash = Boolean(dontReplaceSlash);
	functions["datetime-custom"].dontReplaceSlash = Boolean(dontReplaceSlash);
	if (doc) {
		functions["page-element-text"] = (selector) => {
			const element = doc.querySelector(selector);
			return element && element.textContent;
		};
		functions["page-element-text"].dontReplaceSlash = Boolean(dontReplaceSlash);
		functions["page-element-attribute"] = (selector, attribute) => {
			const element = doc.querySelector(selector);
			return element && element.getAttribute(attribute);
		};
		functions["page-element-attribute"].dontReplaceSlash = Boolean(dontReplaceSlash);
	}
	const value = await parse(template, {
		async callFunction(name, [argument, optionalArguments], lengthData) {
			const fn = Object.hasOwn(functions, name) && functions[name];
			if (fn) {
				if (!optionalArguments) {
					optionalArguments = [];
				}
				optionalArguments = optionalArguments
					.filter(argument => argument != undefined && argument != null)
					.map(argument => argument == "" ? undefined : argument);
				const emptyArgument = argument == undefined || argument == null || argument == "";
				if (emptyArgument && fn.acceptEmptyArgument) {
					argument = undefined;
				}
				if (!emptyArgument || optionalArguments.length > 0 || fn.acceptEmptyArgument) {
					try {
						const valueSlashFound = testValueSlash(argument) || optionalArguments.some(testValueSlash);
						const dontReplaceSlash = !valueSlashFound && (fn.dontReplaceSlash === undefined ? true : fn.dontReplaceSlash);
						argument = restoreValueSlashes(argument);
						optionalArguments = optionalArguments.map(restoreValueSlashes);
						return await getValue(() => fn(argument, ...optionalArguments), dontReplaceSlash, VALUE_SLASH, lengthData);
						// eslint-disable-next-line no-unused-vars
					} catch (error) {
						return "";
					}
				} else {
					return fn.emptyArgumentValue || "";
				}
			} else {
				return "";
			}
		},
		getVariableValue(name, lengthData) {
			const variable = Object.hasOwn(variables, name) && variables[name];
			if (variable) {
				const dontReplaceVariableSlash = variable.dontReplaceSlash === undefined ? Boolean(dontReplaceSlash) : variable.dontReplaceSlash;
				return getValue(variable.getter, dontReplaceVariableSlash, getSlashReplacement(options), lengthData);
			} else {
				return "";
			}
		}
	});
	const slashReplacement = getSlashReplacement(options);
	return typeof value == "string" ? value.replace(slashReplacement.oneForOne ? new RegExp(VALUE_SLASH, "g") : REGEXP_VALUE_SLASHES, slashReplacement.character) : value;

	function addDateVariables(date, prefix = "") {
		variables[prefix + "datetime-iso"] = { getter: () => date.toISOString() };
		variables[prefix + "date-iso"] = { getter: () => date.toISOString().split("T")[0] };
		variables[prefix + "time-iso"] = { getter: () => date.toISOString().split("T")[1].split("Z")[0] };
		variables[prefix + "date-locale"] = { getter: () => date.toLocaleDateString() };
		variables[prefix + "time-locale"] = { getter: () => date.toLocaleTimeString() };
		variables[prefix + "day-locale"] = { getter: () => String(date.getDate()).padStart(2, "0") };
		variables[prefix + "month-locale"] = { getter: () => String(date.getMonth() + 1).padStart(2, "0") };
		variables[prefix + "year-locale"] = { getter: () => String(date.getFullYear()) };
		variables[prefix + "datetime-locale"] = { getter: () => date.toLocaleString() };
		variables[prefix + "datetime-utc"] = { getter: () => date.toUTCString() };
		variables[prefix + "day-utc"] = { getter: () => String(date.getUTCDate()).padStart(2, "0") };
		variables[prefix + "month-utc"] = { getter: () => String(date.getUTCMonth() + 1).padStart(2, "0") };
		variables[prefix + "year-utc"] = { getter: () => String(date.getUTCFullYear()) };
		variables[prefix + "hours-locale"] = { getter: () => String(date.getHours()).padStart(2, "0") };
		variables[prefix + "minutes-locale"] = { getter: () => String(date.getMinutes()).padStart(2, "0") };
		variables[prefix + "seconds-locale"] = { getter: () => String(date.getSeconds()).padStart(2, "0") };
		variables[prefix + "hours-utc"] = { getter: () => String(date.getUTCHours()).padStart(2, "0") };
		variables[prefix + "minutes-utc"] = { getter: () => String(date.getUTCMinutes()).padStart(2, "0") };
		variables[prefix + "seconds-utc"] = { getter: () => String(date.getUTCSeconds()).padStart(2, "0") };
		variables[prefix + "time-ms"] = { getter: () => String(date.getTime()) };
		variables[prefix + "weekday-locale"] = { getter: () => date.toLocaleDateString(undefined, { weekday: "long" }) };
		variables[prefix + "weekday-short-locale"] = { getter: () => date.toLocaleDateString(undefined, { weekday: "short" }) };
		variables[prefix + "weekday-utc"] = { getter: () => date.toLocaleDateString(undefined, { weekday: "long", timeZone: "UTC" }) };
		variables[prefix + "weekday-short-utc"] = { getter: () => date.toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" }) };
	}
}

function getNestingDepth(template) {
	let depth = 0, maxDepth = 0;
	for (let index = 0; index < template.length; index++) {
		const character = template[index];
		if (character == ESCAPE_CHARACTER) {
			index++;
		} else if (character == ARGUMENTS_START) {
			depth++;
			maxDepth = Math.max(maxDepth, depth);
		} else if (character == ARGUMENTS_END && depth) {
			depth--;
		}
	}
	return maxDepth;
}

function testValueSlash(value) {
	return typeof value == "string" && value.includes(VALUE_SLASH);
}

function restoreValueSlashes(value) {
	return typeof value == "string" ? value.replace(REGEXP_VALUE_SLASHES, "/") : value;
}

function replaceAll(string, search, replacement) {
	if (typeof string.replaceAll == "function") {
		return string.replaceAll(search, replacement);
	} else {
		const searchRegExp = new RegExp(search.replace(REGEXP_ESCAPE, "\\$1"), "g");
		return string.replace(searchRegExp, replacement);
	}
}

function getEmojisRegExp() {
	if (!regExpEmojis) {
		const emojis = Object.keys(EMOJI_NAMES).sort((emoji, otherEmoji) => otherEmoji.length - emoji.length);
		const patterns = emojis.map(emoji => Array.from(emoji).map(character => "\\u{" + character.codePointAt(0).toString(16) + "}" + EMOJI_MODIFIERS + "*").join(""));
		regExpEmojis = new RegExp("\\s*(" + patterns.join("|") + ")\\s*", "gu");
	}
	return regExpEmojis;
}

function testWordCharacter(character) {
	return character !== undefined && !/[\s./]/.test(character);
}

function getSlashReplacement(options) {
	const replacedCharacters = options.filenameReplacedCharacters || [];
	const replacementCharacters = options.filenameReplacementCharacters || [];
	const index = replacedCharacters.indexOf("/");
	if (index != -1 && replacementCharacters[index] && replacementCharacters[index] != "/") {
		return { character: replacementCharacters[index], oneForOne: true };
	} else {
		return { character: options.filenameReplacementCharacter, oneForOne: false };
	}
}

function getFolderSafeReplacements(options) {
	const replacedCharacters = options.filenameReplacedCharacters;
	const replacementCharacters = options.filenameReplacementCharacters;
	const index = replacedCharacters ? replacedCharacters.indexOf("/") : -1;
	if (index == -1) {
		return { replacedCharacters, replacementCharacters };
	} else {
		return {
			replacedCharacters: replacedCharacters.filter((_, characterIndex) => characterIndex != index),
			replacementCharacters: replacementCharacters ? replacementCharacters.filter((_, characterIndex) => characterIndex != index) : replacementCharacters
		};
	}
}

async function getValue(valueGetter, dontReplaceSlash, replacement, lengthData) {
	const { maxLength, maxCharLength } = extractMaxLength(lengthData);
	let value = await valueGetter();
	value = value === undefined || value === null ? "" : String(value);
	if (!dontReplaceSlash) {
		const replacementCharacter = typeof replacement == "string" ? replacement : replacement.oneForOne ? VALUE_SLASH : replacement.character;
		value = value.replace(typeof replacement == "string" || !replacement.oneForOne ? /\/+/g : /\//g, replacementCharacter);
	}
	if (maxLength) {
		value = await truncateText(value, maxLength);
	} else if (maxCharLength) {
		value = Array.from(value).slice(0, maxCharLength).join("");
	}
	return value;
}

function extractMaxLength(lengthData) {
	if (lengthData) {
		const { unit, length } = lengthData;
		let maxLength, maxCharLength;
		if (unit == "ch") {
			maxCharLength = length;
		} else {
			maxLength = length;
		}
		return { maxLength, maxCharLength };
	} else {
		return {};
	}
}

function decode(value) {
	try {
		return decodeURI(value);
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		return decodeEscapes(value, decodeURI);
	}
}

function decodeEscapes(value, decodeValue) {
	return value.replace(REGEXP_ESCAPES, escapes => {
		let result = "", index = 0;
		while (index < escapes.length) {
			let length = MAX_ESCAPES_LENGTH, decodedValue;
			while (length && decodedValue === undefined) {
				try {
					decodedValue = decodeValue(escapes.substring(index, index + length));
					// eslint-disable-next-line no-unused-vars
				} catch (error) {
					length -= ESCAPE_LENGTH;
				}
			}
			if (decodedValue === undefined) {
				result += escapes.substring(index, index + ESCAPE_LENGTH);
				index += ESCAPE_LENGTH;
			} else {
				result += decodedValue;
				index += length;
			}
		}
		return result;
	});
}

function getSite(hostname) {
	if (REGEXP_IP_ADDRESS.test(hostname)) {
		return hostname;
	}
	hostname = decodeHostname(hostname.replace(/\.$/, ""));
	const suffix = getPublicSuffix(hostname);
	if (!suffix) {
		return hostname;
	}
	const domainName = hostname.substring(0, hostname.length - suffix.length - 1);
	return domainName.substring(domainName.lastIndexOf(".") + 1) + "." + suffix;
}

function getPublicSuffix(hostname) {
	const labels = hostname.split(".");
	for (let indexLabel = 0; indexLabel < labels.length; indexLabel++) {
		const name = labels.slice(indexLabel).join(".");
		const parentName = labels.slice(indexLabel + 1).join(".");
		if (PUBLIC_SUFFIXES.has("!" + name)) {
			return parentName;
		}
		if (indexLabel && (PUBLIC_SUFFIXES.has(name) || PUBLIC_SUFFIXES.has("*." + parentName))) {
			return name;
		}
	}
	if (labels.length > 1) {
		return labels[labels.length - 1];
	}
}

function decodeHostname(hostname) {
	return hostname.split(".").map(label => {
		if (label.startsWith(PUNYCODE_PREFIX)) {
			try {
				return decodePunycode(label.substring(PUNYCODE_PREFIX.length));
				// eslint-disable-next-line no-unused-vars
			} catch (error) {
				return label;
			}
		} else {
			return label;
		}
	}).join(".");
}

function decodePunycode(input) {
	const codePoints = [];
	const indexDelimiter = Math.max(input.lastIndexOf("-"), 0);
	for (let indexInput = 0; indexInput < indexDelimiter; indexInput++) {
		codePoints.push(input.charCodeAt(indexInput));
	}
	let codePoint = PUNYCODE_INITIAL_CODE_POINT, bias = PUNYCODE_INITIAL_BIAS, position = 0;
	let indexInput = indexDelimiter ? indexDelimiter + 1 : 0;
	while (indexInput < input.length) {
		const previousPosition = position;
		let weight = 1;
		for (let step = PUNYCODE_BASE; ; step += PUNYCODE_BASE) {
			const digit = getPunycodeDigit(input.charCodeAt(indexInput));
			indexInput++;
			position += digit * weight;
			const threshold = Math.min(Math.max(step - bias, PUNYCODE_MIN_THRESHOLD), PUNYCODE_MAX_THRESHOLD);
			if (digit < threshold) {
				break;
			}
			weight *= PUNYCODE_BASE - threshold;
		}
		const length = codePoints.length + 1;
		bias = adaptPunycodeBias(position - previousPosition, length, previousPosition == 0);
		codePoint += Math.floor(position / length);
		position %= length;
		codePoints.splice(position, 0, codePoint);
		position++;
	}
	return String.fromCodePoint(...codePoints);
}

function getPunycodeDigit(charCode) {
	if (charCode >= 48 && charCode <= 57) {
		return charCode - 22;
	} else if (charCode >= 97 && charCode <= 122) {
		return charCode - 97;
	} else if (charCode >= 65 && charCode <= 90) {
		return charCode - 65;
	} else {
		throw new Error("Invalid Punycode digit");
	}
}

function adaptPunycodeBias(delta, length, firstTime) {
	let step = 0;
	delta = firstTime ? Math.floor(delta / PUNYCODE_DAMP) : delta >> 1;
	delta += Math.floor(delta / length);
	while (delta > ((PUNYCODE_BASE - PUNYCODE_MIN_THRESHOLD) * PUNYCODE_MAX_THRESHOLD) >> 1) {
		delta = Math.floor(delta / (PUNYCODE_BASE - PUNYCODE_MIN_THRESHOLD));
		step += PUNYCODE_BASE;
	}
	return step + Math.floor((PUNYCODE_BASE - PUNYCODE_MIN_THRESHOLD + 1) * delta / (delta + PUNYCODE_SKEW));
}

function getCharacterIndex(value, defaultIndex, maxIndex) {
	const index = value === undefined ? defaultIndex : Math.trunc(Number(value)) || 0;
	return Math.min(Math.max(index, 0), maxIndex);
}

function getCodeUnitIndex(value, characterIndex) {
	if (characterIndex === undefined) {
		return undefined;
	} else {
		const characters = Array.from(value);
		return characters.slice(0, getCharacterIndex(characterIndex, 0, characters.length)).join("").length;
	}
}

function getCharacterCount(value, codeUnitIndex) {
	return codeUnitIndex == -1 ? -1 : Array.from(value.substring(0, codeUnitIndex)).length;
}

function getPadding(value, length, padString = " ") {
	const padCharacters = Array.from(padString);
	const paddingLength = Math.trunc(Number(length)) - Array.from(value).length;
	if (paddingLength > 0) {
		return Array.from(padString.repeat(Math.ceil(paddingLength / padCharacters.length))).slice(0, paddingLength).join("");
	} else {
		return "";
	}
}

function decodeComponent(value) {
	try {
		return decodeURIComponent(value);
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		return decodeEscapes(value, decodeURIComponent);
	}
}

function getReferencedCharacter(codePoint) {
	const valid = codePoint > 0 && codePoint <= MAX_CODE_POINT && (codePoint < MIN_SURROGATE || codePoint > MAX_SURROGATE);
	return valid ? String.fromCodePoint(codePoint) : REPLACEMENT_CHARACTER;
}

function decodeEntities(value) {
	if (!value || value.search(REGEXP_ENTITY) == -1) {
		return value;
	}
	if (globalThis.DOMParser) {
		const doc = new globalThis.DOMParser().parseFromString("<textarea>" + value.replace(/<\/textarea/gi, "&lt;/textarea") + "</textarea>", "text/html");
		const textarea = doc.querySelector("textarea");
		if (textarea) {
			return textarea.textContent;
		}
	}
	return value.replace(REGEXP_ENTITY, (match, name) => {
		if (name.startsWith("#x") || name.startsWith("#X")) {
			return getReferencedCharacter(parseInt(name.substring(2), 16));
		} else if (name.startsWith("#")) {
			return getReferencedCharacter(parseInt(name.substring(1), 10));
		} else {
			return Object.hasOwn(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : match;
		}
	});
}

function getLastSegment(url, hostname) {
	const pathname = decode(url.pathname);
	const lastSegment = pathname.split("/").filter(segment => segment).pop();
	if (lastSegment) {
		return pathname.endsWith("/") ? lastSegment : removeExtension(lastSegment);
	} else {
		return hostname;
	}
}

function removeExtension(segment) {
	const segmentMatch = segment.match(/(.*)\.[^.]+$/);
	return segmentMatch && segmentMatch[1] ? segmentMatch[1] : segment;
}

function truncateCharacters(content, maxLength) {
	const truncatedContent = content.substring(0, maxLength);
	return /[\uD800-\uDBFF]$/.test(truncatedContent) ? truncatedContent.slice(0, -1) : truncatedContent;
}

async function truncateText(content, maxSize) {
	const blob = new Blob([content]);
	const truncatedBlob = blob.slice(0, maxSize);
	let result;
	if (globalThis.FileReader) {
		const reader = new globalThis.FileReader();
		reader.readAsText(truncatedBlob);
		result = await new Promise((resolve, reject) => {
			reader.addEventListener("load", () => resolve(reader.result), false);
			reader.addEventListener("error", reject, false);
		});
	} else {
		result = await truncatedBlob.text();
	}
	if (content.startsWith(result)) {
		return result;
	} else {
		return truncateText(content, maxSize - 1);
	}
}

function getFilenameExtension(options) {
	if (options.compressContent) {
		if (options.selfExtractingArchive) {
			if (options.extractDataFromPage) {
				return "u.zip.html";
			} else {
				return "zip.html";
			}
		} else {
			return "zip";
		}
	} else {
		return "html";
	}
}

function getFilteredOptions(options) {
	const filteredOptions = Object.assign({}, options);
	delete filteredOptions.content;
	delete filteredOptions.usedFonts;
	delete filteredOptions.extensionScriptFiles;
	delete filteredOptions.taskId;
	delete filteredOptions.updatedResources;
	delete filteredOptions.visitDate;
	delete filteredOptions.keepFilename;
	delete filteredOptions.insertCanonicalLink;
	delete filteredOptions.frames;
	delete filteredOptions.win;
	delete filteredOptions.doc;
	delete filteredOptions.url;
	delete filteredOptions.resourceReferrer;
	delete filteredOptions.baseURI;
	delete filteredOptions.rootDocument;
	delete filteredOptions.fontTests;
	delete filteredOptions.canvases;
	delete filteredOptions.fonts;
	delete filteredOptions.worklets;
	delete filteredOptions.stylesheets;
	delete filteredOptions.images;
	delete filteredOptions.posters;
	delete filteredOptions.generatedDataURIs;
	delete filteredOptions.videos;
	delete filteredOptions.shadowRoots;
	delete filteredOptions.referrer;
	delete filteredOptions.adoptedStyleSheets;
	delete filteredOptions.tabId;
	delete filteredOptions.tabIndex;
	delete filteredOptions.saveDate;
	delete filteredOptions.saveUrl;
	delete filteredOptions.title;
	delete filteredOptions.info;
	Object.keys(filteredOptions)
		.filter(name => REGEXP_CREDENTIAL_OPTION_NAME.test(name) || CREDENTIAL_OPTION_NAMES.includes(name))
		.forEach(name => delete filteredOptions[name]);
	return filteredOptions;
}

function optionsToText(options) {
	const csv = [];
	for (const key in options) {
		const value = options[key];
		if (typeof value != "function" && value !== undefined && value !== null && value !== "") {
			csv.push(key + ": " + JSON.stringify(value));
		}
	}
	return csv.join("\n");
}