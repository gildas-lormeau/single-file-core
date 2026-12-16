/*
 * Copyright 2010-2026 Gildas Lormeau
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


/* global URL, TextEncoder, TextDecoder, crypto, fetch, AbortSignal */

const DEFAULT_CALENDAR_URLS = [
	"https://a.pool.opentimestamps.org",
	"https://b.pool.opentimestamps.org",
	"https://a.pool.eternitywall.com",
	"https://ots.btc.catallaxy.com"
];
const PROOF_FILENAME_SUFFIX = ".ots";
const HEADER_MAGIC = Uint8Array.from([0x00, ...new TextEncoder().encode("OpenTimestamps"), 0x00, 0x00, ...new TextEncoder().encode("Proof"), 0x00, 0xbf, 0x89, 0xe2, 0xe8, 0x84, 0xe8, 0x92, 0x94]);
const FORMAT_VERSION = 0x01;
const TAG_ATTESTATION = 0x00;
const TAG_SHA1 = 0x02;
const TAG_RIPEMD160 = 0x03;
const TAG_SHA256 = 0x08;
const TAG_KECCAK256 = 0x67;
const TAG_APPEND = 0xf0;
const TAG_PREPEND = 0xf1;
const TAG_REVERSE = 0xf2;
const TAG_HEXLIFY = 0xf3;
const TAG_FORK = 0xff;
const UNARY_OPERATION_TAGS = [TAG_SHA1, TAG_RIPEMD160, TAG_SHA256, TAG_KECCAK256, TAG_REVERSE, TAG_HEXLIFY];
const BINARY_OPERATION_TAGS = [TAG_APPEND, TAG_PREPEND];
const ATTESTATION_TAG_LENGTH = 8;
const NONCE_LENGTH = 16;
const DIGEST_LENGTH = 32;
const MAX_OPERAND_LENGTH = 4096;
const MAX_ATTESTATION_LENGTH = 8192;
const MAX_RESPONSE_LENGTH = 10000;
const MAX_DEPTH = 256;
const REQUEST_TIMEOUT = 15000;
const DIGEST_ENDPOINT = "digest";
const REQUEST_HEADERS = {
	"accept": "application/vnd.opentimestamps.v1",
	"content-type": "application/x-www-form-urlencoded"
};
const USER_AGENT_HEADER_NAME = "user-agent";
const DEFAULT_CALENDAR_WHITELIST = [
	"https://*.calendar.opentimestamps.org",
	"https://*.calendar.eternitywall.com",
	"https://*.calendar.catallaxy.com"
];
const PENDING_ATTESTATION_TAG = Uint8Array.of(0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e);
const BITCOIN_ATTESTATION_TAG = Uint8Array.of(0x05, 0x88, 0x96, 0x0d, 0x73, 0xd7, 0x19, 0x01);
const ATTESTATION_TYPE_PENDING = "pending";
const ATTESTATION_TYPE_BITCOIN = "bitcoin";
const ATTESTATION_TYPE_UNKNOWN = "unknown";
const SHA1_ALGORITHM = "SHA-1";
const SHA256_ALGORITHM = "SHA-256";
const DIGEST_ALGORITHMS = {
	[TAG_SHA1]: { name: SHA1_ALGORITHM, length: 20 },
	[TAG_RIPEMD160]: { length: 20 },
	[TAG_SHA256]: { name: SHA256_ALGORITHM, length: DIGEST_LENGTH },
	[TAG_KECCAK256]: { length: 32 }
};
const MAX_MESSAGE_LENGTH = 4096;
const MAX_URL_LENGTH = 1000;
const MAX_BLOCK_HEIGHT = 2 ** 32 - 1;
const MAX_PROOF_LENGTH = 1024 * 1024;
const MAX_UPGRADE_REQUESTS = 16;
const TIMESTAMP_ENDPOINT = "timestamp/";
const NOT_FOUND_STATUS = 404;
const ANSWER_SUBJECT = "the answer";
const PROOF_SUBJECT = "the proof";
const URL_ALLOWED_CHARACTERS_REGEXP = /^[A-Za-z0-9\-._/:]+$/;
const REGEXP_SPECIAL_CHARACTERS_REGEXP = /[.+?^${}()|[\]\\]/g;
const HOSTNAME_WILDCARD_REGEXP = /\*/g;
const HOSTNAME_WILDCARD_PLACEHOLDER = "single-file-wildcard";
const HOSTNAME_WILDCARD_PLACEHOLDER_REGEXP = /single-file-wildcard/g;
const TRAILING_SLASHES_REGEXP = /\/+$/;
const EMPTY_OPERAND = new Uint8Array(0);

export {
	DEFAULT_CALENDAR_URLS,
	DEFAULT_CALENDAR_WHITELIST,
	PROOF_FILENAME_SUFFIX,
	createProof,
	readProof,
	isProofOf,
	upgradeProof
};

async function createProof(data, { digest: dataDigest, calendarUrls = DEFAULT_CALENDAR_URLS, fetchOptions = {}, userAgent, fetch: fetchResource = fetch } = {}) {
	if (dataDigest && (!(dataDigest instanceof Uint8Array) || dataDigest.length != DIGEST_LENGTH)) {
		throw new Error("the digest is not a SHA-256 digest");
	}
	const digest = dataDigest || await sha256(data);
	const nonce = crypto.getRandomValues(new Uint8Array(NONCE_LENGTH));
	const commitment = await sha256(concat([digest, nonce]));
	const urls = Array.from(new Set(calendarUrls));
	const headers = Object.assign({}, REQUEST_HEADERS);
	if (userAgent) {
		headers[USER_AGENT_HEADER_NAME] = userAgent;
	}
	const results = await Promise.all(urls.map(async url => {
		try {
			return { url, timestamp: await submit(url, commitment, { fetchResource, fetchOptions, headers }) };
		} catch (error) {
			return { url, message: error.message || String(error) };
		}
	}));
	const timestamps = results.filter(result => result.timestamp);
	const failures = results.filter(result => !result.timestamp).map(({ url, message }) => ({ url, message }));
	if (!timestamps.length) {
		throw new Error("no OpenTimestamps server gave a timestamp: " + failures.map(({ url, message }) => url + " (" + message + ")").join(", "));
	}
	const parts = [HEADER_MAGIC, Uint8Array.of(FORMAT_VERSION, TAG_SHA256), digest, Uint8Array.of(TAG_APPEND, NONCE_LENGTH), nonce, Uint8Array.of(TAG_SHA256)];
	timestamps.forEach(({ timestamp }, indexTimestamp) => {
		if (indexTimestamp < timestamps.length - 1) {
			parts.push(Uint8Array.of(TAG_FORK));
		}
		parts.push(timestamp);
	});
	return {
		proof: concat(parts),
		calendarUrls: timestamps.map(({ url }) => url),
		failures
	};
}

async function submit(url, commitment, { fetchResource, fetchOptions, headers }) {
	const endpoint = new URL(DIGEST_ENDPOINT, url.endsWith("/") ? url : url + "/");
	const response = await fetchResource(endpoint, Object.assign({}, fetchOptions, {
		method: "POST",
		headers,
		body: commitment,
		signal: AbortSignal.timeout(REQUEST_TIMEOUT)
	}));
	if (!response.ok) {
		throw new Error("HTTP status " + response.status);
	}
	const timestamp = new Uint8Array(await response.arrayBuffer());
	if (timestamp.length > MAX_RESPONSE_LENGTH) {
		throw new Error("the answer is longer than " + MAX_RESPONSE_LENGTH + " bytes");
	}
	checkTimestamp(timestamp);
	return timestamp;
}

async function readProof(proof) {
	const { digest, digestAlgorithm, timestamp } = await parseProof(proof);
	return getProofInfo(digest, digestAlgorithm, timestamp);
}

async function isProofOf(proof, data, { digest: dataDigest } = {}) {
	const { digest, digestAlgorithm } = await parseProof(proof);
	if (!dataDigest) {
		if (!digestAlgorithm) {
			throw new Error("the proof holds a digest that cannot be computed");
		}
		dataDigest = new Uint8Array(await crypto.subtle.digest(digestAlgorithm, data));
	}
	return equals(digest, dataDigest);
}

async function upgradeProof(proof, { calendarWhitelist = DEFAULT_CALENDAR_WHITELIST, fetchOptions = {}, userAgent, fetch: fetchResource = fetch } = {}) {
	const { bytes, header, digest, digestAlgorithm, timestamp } = await parseProof(proof);
	const failures = [];
	let changed = false;
	if (!isComplete(timestamp)) {
		const knownAttestations = getAttestations(timestamp).map(({ attestation }) => attestation);
		const headers = { "accept": REQUEST_HEADERS.accept };
		if (userAgent) {
			headers[USER_AGENT_HEADER_NAME] = userAgent;
		}
		const pendingAttestations = getPendingAttestations(timestamp).filter(({ attestation }) => {
			const allowed = isAllowedUrl(attestation.url, calendarWhitelist);
			if (!allowed) {
				failures.push({ url: attestation.url, message: "the server is not in the list of the allowed servers" });
			}
			return allowed;
		});
		pendingAttestations.splice(MAX_UPGRADE_REQUESTS).forEach(({ attestation }) =>
			failures.push({ url: attestation.url, message: "the proof names more than " + MAX_UPGRADE_REQUESTS + " servers" }));
		const results = await Promise.all(pendingAttestations.map(async ({ node, attestation }) => {
			try {
				return { node, timestamp: await getTimestamp(attestation.url, node.message, { fetchResource, fetchOptions, headers }) };
			} catch (error) {
				failures.push({ url: attestation.url, message: error.message || String(error) });
				return {};
			}
		}));
		results.forEach(({ node, timestamp: upgradedTimestamp }) => {
			if (upgradedTimestamp) {
				const newAttestations = getAttestations(upgradedTimestamp)
					.map(({ attestation }) => attestation)
					.filter(attestation => !knownAttestations.some(knownAttestation => isSameAttestation(knownAttestation, attestation)));
				if (newAttestations.length) {
					mergeTimestamp(node, upgradedTimestamp);
					knownAttestations.push(...newAttestations);
					changed = true;
				}
			}
		});
	}
	const info = getProofInfo(digest, digestAlgorithm, timestamp);
	const parts = [header];
	if (changed) {
		serializeTimestamp(timestamp, parts);
	}
	return Object.assign(info, { proof: changed ? concat(parts) : bytes, changed, failures });
}

async function getTimestamp(url, message, { fetchResource, fetchOptions, headers }) {
	const endpoint = new URL(TIMESTAMP_ENDPOINT + hex(message), url.endsWith("/") ? url : url + "/");
	const response = await fetchResource(endpoint, Object.assign({}, fetchOptions, {
		headers,
		redirect: "error",
		signal: AbortSignal.timeout(REQUEST_TIMEOUT)
	}));
	if (response.status == NOT_FOUND_STATUS) {
		return;
	}
	if (!response.ok) {
		throw new Error("HTTP status " + response.status);
	}
	const bytes = new Uint8Array(await response.arrayBuffer());
	if (bytes.length > MAX_RESPONSE_LENGTH) {
		throw new Error("the answer is longer than " + MAX_RESPONSE_LENGTH + " bytes");
	}
	const state = { bytes, offset: 0, subject: ANSWER_SUBJECT };
	const timestamp = await parseTimestamp(state, message, 0);
	if (state.offset != bytes.length) {
		throw new Error("the answer has " + (bytes.length - state.offset) + " bytes after the timestamp");
	}
	return timestamp;
}

async function parseProof(proof) {
	const bytes = proof instanceof Uint8Array ? proof : new Uint8Array(proof);
	if (bytes.length > MAX_PROOF_LENGTH) {
		throw new Error("the proof is longer than " + MAX_PROOF_LENGTH + " bytes");
	}
	if (bytes.length < HEADER_MAGIC.length || !equals(bytes.subarray(0, HEADER_MAGIC.length), HEADER_MAGIC)) {
		throw new Error("the file is not an OpenTimestamps proof");
	}
	const state = { bytes, offset: HEADER_MAGIC.length, subject: PROOF_SUBJECT };
	const version = readNumber(state, FORMAT_VERSION, " is in a version of the format that is not supported");
	if (version != FORMAT_VERSION) {
		throw new Error("the proof is in a version of the format that is not supported");
	}
	const algorithm = DIGEST_ALGORITHMS[readByte(state)];
	if (!algorithm) {
		throw new Error("the proof holds a digest of an unknown kind");
	}
	const digest = readBytes(state, algorithm.length);
	const header = bytes.subarray(0, state.offset);
	const timestamp = await parseTimestamp(state, digest, 0);
	if (state.offset != bytes.length) {
		throw new Error("the proof has " + (bytes.length - state.offset) + " bytes after the timestamp");
	}
	return { bytes, header, digest, digestAlgorithm: algorithm.name, timestamp };
}

async function parseTimestamp(state, message, depth) {
	if (depth > MAX_DEPTH) {
		throw new Error(state.subject + " is nested too deep");
	}
	const node = { message, attestations: [], operations: [] };
	let tag = readByte(state);
	while (tag == TAG_FORK) {
		await parseBranch(state, node, readByte(state), depth);
		tag = readByte(state);
	}
	await parseBranch(state, node, tag, depth);
	return node;
}

async function parseBranch(state, node, tag, depth) {
	if (tag == TAG_ATTESTATION) {
		const attestationTag = readBytes(state, ATTESTATION_TAG_LENGTH);
		const payload = readBytes(state, readLength(state, MAX_ATTESTATION_LENGTH));
		const attestation = parseAttestation(attestationTag, payload, state.subject);
		if (!node.attestations.some(knownAttestation => isSameAttestation(knownAttestation, attestation))) {
			node.attestations.push(attestation);
		}
	} else {
		let operand;
		if (BINARY_OPERATION_TAGS.includes(tag)) {
			const length = readLength(state, MAX_OPERAND_LENGTH);
			if (!length) {
				throw new Error(state.subject + " holds an empty operand");
			}
			operand = readBytes(state, length);
		} else if (!UNARY_OPERATION_TAGS.includes(tag)) {
			throw new Error(state.subject + " is not a timestamp (unknown tag 0x" + tag.toString(16).padStart(2, "0") + ")");
		}
		const result = await applyOperation(tag, operand, node.message);
		if (result && result.length > MAX_MESSAGE_LENGTH) {
			throw new Error(state.subject + " holds a message longer than " + MAX_MESSAGE_LENGTH + " bytes");
		}
		const timestamp = await parseTimestamp(state, result, depth + 1);
		const operation = node.operations.find(knownOperation => isSameOperation(knownOperation, { tag, operand }));
		if (operation) {
			mergeTimestamp(operation.timestamp, timestamp);
		} else {
			node.operations.push({ tag, operand, timestamp });
		}
	}
}

function parseAttestation(tag, payload, subject) {
	const attestation = { tag, payload, type: ATTESTATION_TYPE_UNKNOWN };
	const state = { bytes: payload, offset: 0, subject };
	if (equals(tag, PENDING_ATTESTATION_TAG)) {
		const url = new TextDecoder().decode(readBytes(state, readLength(state, MAX_URL_LENGTH)));
		if (state.offset != payload.length || !URL_ALLOWED_CHARACTERS_REGEXP.test(url)) {
			throw new Error(subject + " holds an invalid server address");
		}
		attestation.type = ATTESTATION_TYPE_PENDING;
		attestation.url = url;
	} else if (equals(tag, BITCOIN_ATTESTATION_TAG)) {
		const height = readNumber(state, MAX_BLOCK_HEIGHT, " holds an invalid block height");
		if (state.offset != payload.length) {
			throw new Error(subject + " holds an invalid block height");
		}
		attestation.type = ATTESTATION_TYPE_BITCOIN;
		attestation.height = height;
	}
	return attestation;
}

async function applyOperation(tag, operand, message) {
	if (message) {
		if (tag == TAG_APPEND) {
			return concat([message, operand]);
		} else if (tag == TAG_PREPEND) {
			return concat([operand, message]);
		} else if (tag == TAG_SHA256) {
			return sha256(message);
		} else if (tag == TAG_SHA1) {
			return new Uint8Array(await crypto.subtle.digest(SHA1_ALGORITHM, message));
		} else if (tag == TAG_REVERSE) {
			return message.slice().reverse();
		} else if (tag == TAG_HEXLIFY) {
			return new TextEncoder().encode(hex(message));
		}
	}
}

function mergeTimestamp(node, otherNode) {
	otherNode.attestations.forEach(attestation => {
		if (!node.attestations.some(knownAttestation => isSameAttestation(knownAttestation, attestation))) {
			node.attestations.push(attestation);
		}
	});
	otherNode.operations.forEach(otherOperation => {
		const operation = node.operations.find(knownOperation => isSameOperation(knownOperation, otherOperation));
		if (operation) {
			mergeTimestamp(operation.timestamp, otherOperation.timestamp);
		} else {
			node.operations.push(otherOperation);
		}
	});
}

function serializeTimestamp(node, parts) {
	const count = node.attestations.length + node.operations.length;
	let index = 0;
	const addSeparator = () => {
		index++;
		if (index < count) {
			parts.push(Uint8Array.of(TAG_FORK));
		}
	};
	node.attestations.forEach(({ tag, payload }) => {
		addSeparator();
		parts.push(Uint8Array.of(TAG_ATTESTATION), tag, encodeNumber(payload.length), payload);
	});
	node.operations.forEach(({ tag, operand, timestamp }) => {
		addSeparator();
		parts.push(Uint8Array.of(tag));
		if (operand) {
			parts.push(encodeNumber(operand.length), operand);
		}
		serializeTimestamp(timestamp, parts);
	});
}

function getAttestations(node, attestations = []) {
	node.attestations.forEach(attestation => attestations.push({ node, attestation }));
	node.operations.forEach(({ timestamp }) => getAttestations(timestamp, attestations));
	return attestations;
}

function getPendingAttestations(timestamp) {
	const pendingAttestations = [];
	getAttestations(timestamp).forEach(({ node, attestation }) => {
		if (attestation.type == ATTESTATION_TYPE_PENDING && node.message &&
			!pendingAttestations.some(pending => pending.attestation.url == attestation.url && equals(pending.node.message, node.message))) {
			pendingAttestations.push({ node, attestation });
		}
	});
	return pendingAttestations;
}

function isComplete(timestamp) {
	return getAttestations(timestamp).some(({ attestation }) => attestation.type == ATTESTATION_TYPE_BITCOIN);
}

function getProofInfo(digest, digestAlgorithm, timestamp) {
	return {
		digest,
		digestAlgorithm,
		complete: isComplete(timestamp),
		attestations: getAttestations(timestamp).map(({ attestation: { type, url, height } }) => {
			const attestation = { type };
			if (url !== undefined) {
				attestation.url = url;
			}
			if (height !== undefined) {
				attestation.height = height;
			}
			return attestation;
		})
	};
}

function isAllowedUrl(url, whitelist) {
	const parsedUrl = parseUrl(url);
	return Boolean(parsedUrl) && !parsedUrl.username && !parsedUrl.password && !parsedUrl.search && !parsedUrl.hash && whitelist.some(pattern => {
		const parsedPattern = parseUrl(pattern.replace(HOSTNAME_WILDCARD_REGEXP, HOSTNAME_WILDCARD_PLACEHOLDER));
		return Boolean(parsedPattern) &&
			parsedPattern.protocol == parsedUrl.protocol &&
			parsedPattern.port == parsedUrl.port &&
			getPath(parsedPattern) == getPath(parsedUrl) &&
			new RegExp("^" + parsedPattern.hostname.replace(REGEXP_SPECIAL_CHARACTERS_REGEXP, "\\$&").replace(HOSTNAME_WILDCARD_PLACEHOLDER_REGEXP, ".*") + "$").test(parsedUrl.hostname);
	});
}

function parseUrl(url) {
	try {
		return new URL(url);
		// eslint-disable-next-line no-unused-vars
	} catch (error) {
		// ignored
	}
}

function getPath(parsedUrl) {
	return parsedUrl.pathname.replace(TRAILING_SLASHES_REGEXP, "");
}

function isSameAttestation(attestation, otherAttestation) {
	return equals(attestation.tag, otherAttestation.tag) && equals(attestation.payload, otherAttestation.payload);
}

function isSameOperation(operation, otherOperation) {
	return operation.tag == otherOperation.tag && equals(operation.operand || EMPTY_OPERAND, otherOperation.operand || EMPTY_OPERAND);
}

function equals(bytes, otherBytes) {
	return bytes.length == otherBytes.length && bytes.every((byte, index) => byte == otherBytes[index]);
}

function hex(bytes) {
	return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function encodeNumber(value) {
	const bytes = [];
	do {
		const byte = value % 0x80;
		value = Math.floor(value / 0x80);
		bytes.push(value ? byte | 0x80 : byte);
	} while (value);
	return Uint8Array.from(bytes);
}

function readBytes(state, length) {
	skip(state, length);
	return state.bytes.subarray(state.offset - length, state.offset);
}

function checkTimestamp(bytes) {
	const state = { bytes, offset: 0, attestations: 0, subject: ANSWER_SUBJECT };
	readTimestamp(state, 0);
	if (state.offset != bytes.length) {
		throw new Error("the answer has " + (bytes.length - state.offset) + " bytes after the timestamp");
	}
	if (!state.attestations) {
		throw new Error("the answer holds no attestation");
	}
}

function readTimestamp(state, depth) {
	if (depth > MAX_DEPTH) {
		throw new Error("the answer is nested too deep");
	}
	let tag = readByte(state);
	while (tag == TAG_FORK) {
		readBranch(state, readByte(state), depth);
		tag = readByte(state);
	}
	readBranch(state, tag, depth);
}

function readBranch(state, tag, depth) {
	if (tag == TAG_ATTESTATION) {
		skip(state, ATTESTATION_TAG_LENGTH);
		skip(state, readLength(state, MAX_ATTESTATION_LENGTH));
		state.attestations++;
	} else {
		if (BINARY_OPERATION_TAGS.includes(tag)) {
			const length = readLength(state, MAX_OPERAND_LENGTH);
			if (!length) {
				throw new Error("the answer holds an empty operand");
			}
			skip(state, length);
		} else if (!UNARY_OPERATION_TAGS.includes(tag)) {
			throw new Error("the answer is not a timestamp (unknown tag 0x" + tag.toString(16).padStart(2, "0") + ")");
		}
		readTimestamp(state, depth + 1);
	}
}

function readByte(state) {
	if (state.offset >= state.bytes.length) {
		throw new Error(state.subject + " is truncated");
	}
	return state.bytes[state.offset++];
}

function readLength(state, maxLength) {
	return readNumber(state, maxLength, " holds a field longer than " + maxLength + " bytes");
}

function readNumber(state, maxValue, message) {
	let value = 0, shift = 0, byte;
	do {
		byte = readByte(state);
		value += (byte & 0x7f) * 2 ** shift;
		shift += 7;
		if (value > maxValue) {
			throw new Error(state.subject + message);
		}
	} while (byte & 0x80);
	return value;
}

function skip(state, length) {
	if (state.offset + length > state.bytes.length) {
		throw new Error(state.subject + " is truncated");
	}
	state.offset += length;
}

async function sha256(bytes) {
	return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

function concat(parts) {
	const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
	let offset = 0;
	parts.forEach(part => {
		result.set(part, offset);
		offset += part.length;
	});
	return result;
}
