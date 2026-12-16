// A proof made by createProof (core/opentimestamps.js) is pending: it leads from the digest of the
// file to what calendar servers promised to put in a Bitcoin block. A few hours later the servers
// can give the rest of the path, and the proof is then complete: it leads to a block header and no
// longer depends on them. Until now only the official clients could do that step and tell the state
// of a proof. The module reads a proof (readProof), compares it with a file (isProofOf) and asks
// the servers for the rest (upgradeProof), so that the extensions can keep the proofs they made up
// to date and that single-file-cli can do it without another tool.
//
// What the module does, and why:
//  - a proof is a file anyone can hand to the user, and it names the servers to ask. Only servers
//    of the list of the official client are asked (DEFAULT_CALENDAR_WHITELIST, same patterns),
//    never more than 16 per call, with redirections refused: a crafted file must not make the
//    extension send requests wherever its author wants;
//  - the answer of a server is walked to its end within the limits of the reference implementation
//    (python-opentimestamps) before it is merged, as createProof does: an error page served with
//    a 200 must not end up in the file;
//  - a server that has nothing yet answers 404: this is not a failure, the proof stays as it is;
//  - a proof that is not changed is returned byte for byte, and a complete proof is not sent to
//    any server again;
//  - the operations the platform cannot compute (RIPEMD-160, Keccak-256, never used on the way to
//    a Bitcoin block) are kept as they are: the attestations behind them are listed and written
//    back, and nothing is asked for them.
//
// The upgraded file is read back here with a reader that shares no code with the module and
// executes the operations as a verifier does: the checks are on where the file leads, not on its
// bytes. The servers are an injected fetch, so nothing leaves the machine. Not covered here: the
// check of a block header against the Bitcoin blockchain, which the module does not do.

/* global crypto, AbortSignal */

import { createProof, readProof, isProofOf, upgradeProof, DEFAULT_CALENDAR_WHITELIST } from "../../core/opentimestamps.js";

const DATA = new TextEncoder().encode("<html><body>saved page</body></html>");
const HEADER_MAGIC = Uint8Array.from([0x00, ...new TextEncoder().encode("OpenTimestamps"), 0x00, 0x00, ...new TextEncoder().encode("Proof"), 0x00, 0xbf, 0x89, 0xe2, 0xe8, 0x84, 0xe8, 0x92, 0x94]);
const PENDING_ATTESTATION_TAG = [0x83, 0xdf, 0xe3, 0x0d, 0x2e, 0xf9, 0x0c, 0x8e];
const BITCOIN_ATTESTATION_TAG = [0x05, 0x88, 0x96, 0x0d, 0x73, 0xd7, 0x19, 0x01];
const OTHER_ATTESTATION_TAG = [0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08];
const DIGEST_LENGTH = 32;
const SUFFIX_LENGTH = 8;
const NODE_LENGTH = 32;
const CALENDAR_URLS = ["https://first.example", "https://second.example"];
// 0xfccc38 = 834616 in the variable-length encoding of the format
const BLOCK_HEIGHTS = { [CALENDAR_URLS[0]]: { value: 834616, bytes: [0xb8, 0xf8, 0x32] }, [CALENDAR_URLS[1]]: { value: 100, bytes: [0x64] } };
const MAX_REQUESTS = 16;
const NOT_ALLOWED_MESSAGE = "the server is not in the list of the allowed servers";

let failed = false;

function check(label, actual, expected) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${JSON.stringify(actual)}${ok ? "" : " (expected " + JSON.stringify(expected) + ")"}`);
	failed ||= !ok;
}

function hex(bytes) {
	return Array.from(bytes).map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function concat(...parts) {
	return Uint8Array.from(parts.flatMap(part => Array.from(part)));
}

async function sha256(bytes) {
	return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

function pendingAttestation(url) {
	const address = new TextEncoder().encode(url);
	const length = number(address.length);
	return concat([0x00], PENDING_ATTESTATION_TAG, number(address.length + length.length), length, address);
}

// a length in the encoding of the format: 7 bits per byte, the lowest first
function number(value) {
	return value < 0x80 ? [value] : [value % 0x80 | 0x80, ...number(value >> 7)];
}

// a proof file written by hand: the branches start from the digest
function proofFile(digest, branches) {
	return concat(HEADER_MAGIC, [0x01, 0x08], digest, ...branches.map((branch, index) => index < branches.length - 1 ? concat([0xff], branch) : branch));
}

// The calendars. On a POST each answers like a public one (an append of random bytes, a SHA-256 and
// a pending attestation naming the server) and keeps what it committed to. On a GET of a commitment
// it answers 404 until it is in `confirmed`, then with a path like the one to a Bitcoin block (two
// levels of a tree of SHA-256, then the attestation of a block) and keeps where the path leads.
// `responses` replaces the answer to a GET for the cases where a server misbehaves.
function startCalendars({ confirmed = [], responses = {} } = {}) {
	const requests = [], upgradeRequests = [], roots = {};
	return { requests, upgradeRequests, roots, confirmed, fetch };

	async function fetch(resource, options) {
		const url = new URL(resource);
		if (options.method == "POST") {
			const commitment = new Uint8Array(options.body);
			const suffix = crypto.getRandomValues(new Uint8Array(SUFFIX_LENGTH));
			// recorded before the hash is awaited: the servers are asked at the same time, and the
			// hashes do not always end in the order of the requests (seen on a CI runner)
			const request = { origin: url.origin };
			requests.push(request);
			request.message = hex(await sha256(concat(commitment, suffix)));
			const body = concat([0xf0, SUFFIX_LENGTH], suffix, [0x08], pendingAttestation(url.origin));
			return { ok: true, status: 200, arrayBuffer: async () => body.slice().buffer };
		}
		upgradeRequests.push({
			origin: url.origin, path: url.pathname, method: options.method, body: options.body, headers: options.headers,
			redirect: options.redirect, credentials: options.credentials, timeout: options.signal instanceof AbortSignal
		});
		const getResponse = responses[url.origin];
		if (getResponse == "unreachable") {
			throw new TypeError("fetch failed");
		}
		if (!getResponse && !confirmed.includes(url.origin)) {
			return { ok: false, status: 404, arrayBuffer: async () => new TextEncoder().encode("Pending confirmation in Bitcoin blockchain").buffer };
		}
		const message = Uint8Array.from(url.pathname.split("/").pop().match(/../g), byte => parseInt(byte, 16));
		const left = crypto.getRandomValues(new Uint8Array(NODE_LENGTH)), right = crypto.getRandomValues(new Uint8Array(NODE_LENGTH));
		const root = await sha256(concat(await sha256(concat(left, message)), right));
		roots[url.origin] = hex(root);
		const timestamp = concat([0xf1, NODE_LENGTH], left, [0x08], [0xf0, NODE_LENGTH], right, [0x08],
			[0x00], BITCOIN_ATTESTATION_TAG, [BLOCK_HEIGHTS[url.origin].bytes.length], BLOCK_HEIGHTS[url.origin].bytes);
		const { status = 200, body = timestamp } = getResponse ? getResponse(timestamp, message) : {};
		return { ok: status >= 200 && status < 300, status, arrayBuffer: async () => body.slice().buffer };
	}
}

// executes the file from the digest it declares and returns each attestation with the message it
// commits to; what follows an operation that is not executed here is read without a message
async function walkProof(proof) {
	let offset = HEADER_MAGIC.length;
	const readByte = () => {
		if (offset >= proof.length) {
			throw new Error("truncated file");
		}
		return proof[offset++];
	};
	const readBytes = length => {
		if (offset + length > proof.length) {
			throw new Error("truncated file");
		}
		offset += length;
		return proof.subarray(offset - length, offset);
	};
	const readNumber = () => {
		let value = 0, shift = 0, byte;
		do {
			byte = readByte();
			value |= (byte & 0x7f) << shift;
			shift += 7;
		} while (byte & 0x80);
		return value;
	};
	const attestations = [];
	const readBranch = async (tag, message) => {
		if (tag == 0x00) {
			const attestationTag = hex(readBytes(8));
			const payload = readBytes(readNumber());
			attestations.push({ tag: attestationTag, payload: hex(payload), message: message && hex(message) });
		} else if (tag == 0xf0) {
			const operand = readBytes(readNumber());
			await readTimestamp(message && concat(message, operand));
		} else if (tag == 0xf1) {
			const operand = readBytes(readNumber());
			await readTimestamp(message && concat(operand, message));
		} else if (tag == 0x08) {
			await readTimestamp(message && await sha256(message));
		} else if (tag == 0x67) {
			await readTimestamp();
		} else {
			throw new Error("unexpected tag " + tag);
		}
	};
	const readTimestamp = async message => {
		let tag = readByte();
		while (tag == 0xff) {
			await readBranch(readByte(), message);
			tag = readByte();
		}
		await readBranch(tag, message);
	};
	const header = hex(readBytes(2));
	const digest = readBytes(DIGEST_LENGTH);
	await readTimestamp(digest);
	if (offset != proof.length) {
		throw new Error("bytes after the timestamp");
	}
	return { header, digest: hex(digest), attestations };
}

function attestationsOf(walked, tag) {
	return walked.attestations.filter(attestation => attestation.tag == hex(tag));
}

async function getError(run) {
	try {
		await run();
	} catch (error) {
		return error.message;
	}
}

// a pending proof is read and compared with the data
{
	const calendars = startCalendars();
	const { proof } = await createProof(DATA, { calendarUrls: CALENDAR_URLS, fetch: calendars.fetch });
	const info = await readProof(proof);
	check("the digest of the proof is read", hex(info.digest), hex(await sha256(DATA)));
	check("the kind of the digest is given", info.digestAlgorithm, "SHA-256");
	check("a proof with pending attestations only is not complete", info.complete, false);
	check("the servers of the pending attestations are listed", info.attestations, CALENDAR_URLS.map(url => ({ type: "pending", url })));
	check("a proof given as an ArrayBuffer is read", (await readProof(proof.slice().buffer)).attestations.length, 2);
	check("the proof is the proof of the data", await isProofOf(proof, DATA), true);
	check("the proof is not the proof of other data", await isProofOf(proof, new TextEncoder().encode("<html><body>saved page!</body></html>")), false);
	check("the data can be given as a digest", await isProofOf(proof, undefined, { digest: await sha256(DATA) }), true);
	check("another digest is not the one of the proof", await isProofOf(proof, undefined, { digest: await sha256(new Uint8Array(1)) }), false);
}

// nothing changes while the servers have nothing more
{
	const calendars = startCalendars();
	const { proof } = await createProof(DATA, { calendarUrls: CALENDAR_URLS, fetch: calendars.fetch });
	const result = await upgradeProof(proof, { calendarWhitelist: CALENDAR_URLS, fetch: calendars.fetch });
	check("a proof the servers cannot complete yet is not changed", [result.changed, result.complete, hex(result.proof) == hex(proof)], [false, false, true]);
	check("a server that has nothing yet is not a failure", result.failures, []);
	check("each server is asked for the message it committed to", calendars.upgradeRequests.map(({ origin, path }) => [origin, path]),
		calendars.requests.map(({ origin, message }) => [origin, "/timestamp/" + message]));
	const [request] = calendars.upgradeRequests;
	check("the request is a GET with no body", [request.method, request.body], [undefined, undefined]);
	check("the answer is asked in the OpenTimestamps format", request.headers, { accept: "application/vnd.opentimestamps.v1" });
	check("redirections are refused and the request can time out", [request.redirect, request.timeout], ["error", true]);
}

// one server has the rest of the path: the proof is complete
{
	const calendars = startCalendars({ confirmed: [CALENDAR_URLS[0]] });
	const { proof } = await createProof(DATA, { calendarUrls: CALENDAR_URLS, fetch: calendars.fetch });
	const result = await upgradeProof(proof, { calendarWhitelist: CALENDAR_URLS, fetch: calendars.fetch, userAgent: "single-file-test/1.0", fetchOptions: { credentials: "omit" } });
	check("the proof is changed and complete", [result.changed, result.complete, result.failures], [true, true, []]);
	check("the block is listed with the pending attestations",
		result.attestations.slice().sort((first, second) => first.type < second.type ? -1 : 1),
		[{ type: "bitcoin", height: BLOCK_HEIGHTS[CALENDAR_URLS[0]].value }, ...CALENDAR_URLS.map(url => ({ type: "pending", url }))]);
	check("the user agent and the fetch options of the caller are passed", [calendars.upgradeRequests[0].headers["user-agent"], calendars.upgradeRequests[0].credentials], ["single-file-test/1.0", "omit"]);
	const before = await walkProof(proof), after = await walkProof(result.proof);
	check("the upgraded file keeps its header and its digest", [after.header, after.digest], [before.header, before.digest]);
	check("the upgraded file leads to the block the server committed to", attestationsOf(after, BITCOIN_ATTESTATION_TAG).map(({ message, payload }) => [message, payload]),
		[[calendars.roots[CALENDAR_URLS[0]], hex(BLOCK_HEIGHTS[CALENDAR_URLS[0]].bytes)]]);
	check("the upgraded file keeps what the pending attestations commit to", attestationsOf(after, PENDING_ATTESTATION_TAG).map(({ message }) => message).sort(),
		attestationsOf(before, PENDING_ATTESTATION_TAG).map(({ message }) => message).sort());
	check("the upgraded file is still the proof of the data", await isProofOf(result.proof, DATA), true);

	const requestCount = calendars.upgradeRequests.length;
	calendars.confirmed.push(CALENDAR_URLS[1]);
	const again = await upgradeProof(result.proof, { calendarWhitelist: CALENDAR_URLS, fetch: calendars.fetch });
	check("a complete proof is returned as it is", [again.changed, again.complete, hex(again.proof) == hex(result.proof)], [false, true, true]);
	check("no server is asked for a complete proof", calendars.upgradeRequests.length, requestCount);
}

// the two servers have the rest of the path
{
	const calendars = startCalendars({ confirmed: CALENDAR_URLS });
	const { proof } = await createProof(DATA, { calendarUrls: CALENDAR_URLS, fetch: calendars.fetch });
	const result = await upgradeProof(proof, { calendarWhitelist: CALENDAR_URLS, fetch: calendars.fetch });
	const after = await walkProof(result.proof);
	check("the answers of two servers are merged in the file", attestationsOf(after, BITCOIN_ATTESTATION_TAG).map(({ message }) => message).sort(), Object.values(calendars.roots).sort());
	check("the two blocks are listed", result.attestations.filter(({ type }) => type == "bitcoin").map(({ height }) => height).sort(), Object.values(BLOCK_HEIGHTS).map(({ value }) => value).sort());
}

// an answer that brings nothing new does not change the file
{
	const calendars = startCalendars({ responses: { [CALENDAR_URLS[0]]: () => ({ body: pendingAttestation(CALENDAR_URLS[0]) }) } });
	const { proof } = await createProof(DATA, { calendarUrls: CALENDAR_URLS.slice(0, 1), fetch: calendars.fetch });
	const result = await upgradeProof(proof, { calendarWhitelist: CALENDAR_URLS, fetch: calendars.fetch });
	check("an answer with the attestation the file already holds changes nothing", [result.changed, result.complete, hex(result.proof) == hex(proof), result.failures], [false, false, true, []]);
}

// an answer that is not a complete timestamp is left out and reported
const INVALID_ANSWERS = {
	"a truncated timestamp": timestamp => ({ body: timestamp.subarray(0, timestamp.length - 2) }),
	"a timestamp followed by other bytes": timestamp => ({ body: concat(timestamp, [0x00]) }),
	"an error page served with a 200": () => ({ body: new TextEncoder().encode("<html><body>Service unavailable</body></html>") }),
	"an answer longer than the limit": timestamp => ({ body: concat(new Uint8Array(10000).fill(0x08), timestamp) }),
	"an answer naming a server with an address that is not plain": () => ({ body: pendingAttestation("https://first.example/?next=1") }),
	"an answer with a block height followed by other bytes": timestamp => ({ body: concat(timestamp.subarray(0, timestamp.length - 4), [0x04, 0xb8, 0xf8, 0x32, 0x00]) }),
	"an HTTP error": () => ({ status: 500 }),
	"a server that cannot be reached": "unreachable"
};
for (const [description, getResponse] of Object.entries(INVALID_ANSWERS)) {
	const calendars = startCalendars({ confirmed: [CALENDAR_URLS[1]], responses: { [CALENDAR_URLS[0]]: getResponse } });
	const { proof } = await createProof(DATA, { calendarUrls: CALENDAR_URLS, fetch: calendars.fetch });
	const result = await upgradeProof(proof, { calendarWhitelist: CALENDAR_URLS, fetch: calendars.fetch });
	check(description + " is reported", result.failures.map(failure => failure.url), [CALENDAR_URLS[0]]);
	const after = await walkProof(result.proof);
	check(description + " is left out, the answer of the other server is kept", [result.complete, attestationsOf(after, BITCOIN_ATTESTATION_TAG).map(({ message }) => message)],
		[true, [calendars.roots[CALENDAR_URLS[1]]]]);
}
{
	const calendars = startCalendars({ responses: { [CALENDAR_URLS[0]]: () => ({ status: 503 }) } });
	const { proof } = await createProof(DATA, { calendarUrls: CALENDAR_URLS.slice(0, 1), fetch: calendars.fetch });
	const result = await upgradeProof(proof, { calendarWhitelist: CALENDAR_URLS, fetch: calendars.fetch });
	check("a proof whose only server fails is returned as it is", [result.changed, result.complete, hex(result.proof) == hex(proof)], [false, false, true]);
	check("the HTTP status of the server is reported", /503/.test(result.failures[0].message), true);
}

// only the servers of the list are asked
{
	const digest = await sha256(DATA);
	const allowedUrls = ["https://alice.btc.calendar.opentimestamps.org", "https://bob.btc.calendar.opentimestamps.org", "https://finney.calendar.eternitywall.com", "https://btc.calendar.catallaxy.com"];
	const refusedUrls = [
		"https://evil.example",
		"https://calendar.opentimestamps.org.evil.example",
		"https://evilcalendar.opentimestamps.org",
		"http://alice.btc.calendar.opentimestamps.org",
		"https://alice.btc.calendar.opentimestamps.org:8443",
		"https://alice.btc.calendar.opentimestamps.org/elsewhere",
		"https://alice.btc.calendar.opentimestamps.org.",
		"file:///etc/hosts",
		"not an address"
	].filter(url => /^[A-Za-z0-9\-._/:]+$/.test(url));
	const proof = proofFile(digest, [...allowedUrls, ...refusedUrls].map((url, index) => concat([0xf0, 0x01, index], pendingAttestation(url))));
	const asked = [];
	const result = await upgradeProof(proof, {
		fetch: async resource => {
			asked.push(new URL(resource).origin);
			return { ok: false, status: 404 };
		}
	});
	check("the default list is the one of the official client", DEFAULT_CALENDAR_WHITELIST, ["https://*.calendar.opentimestamps.org", "https://*.calendar.eternitywall.com", "https://*.calendar.catallaxy.com"]);
	check("the calendars of the public servers are asked", asked.sort(), allowedUrls.slice().sort());
	check("the other servers named by the file are not asked and are reported", result.failures, refusedUrls.map(url => ({ url, message: NOT_ALLOWED_MESSAGE })));
	check("the file is not changed", hex(result.proof) == hex(proof), true);

	// a list given by the caller: an address without a wildcard is the whole name of the host
	const otherProof = proofFile(digest, ["https://first.example", "https://notfirst.example", "https://first.example.org"].map((url, index) => concat([0xf0, 0x01, index], pendingAttestation(url))));
	asked.length = 0;
	const otherResult = await upgradeProof(otherProof, {
		calendarWhitelist: ["https://first.example"],
		fetch: async resource => {
			asked.push(new URL(resource).origin);
			return { ok: false, status: 404 };
		}
	});
	check("a server of the list of the caller is asked, a longer host name is not", [asked, otherResult.failures.map(failure => failure.url)], [["https://first.example"], ["https://notfirst.example", "https://first.example.org"]]);
}

// Chromium writes the "*" of a host name as "%2A" when it parses an address (Chrome 159:
// new URL("https://*.calendar.opentimestamps.org").hostname is "%2A.calendar.opentimestamps.org"),
// where Firefox, Deno and Node.js keep it. A pattern read through the parser then matched no
// server at all there: the Manifest V3 extension refused the four public calendars and could not
// complete any proof (found on 2026-12-16 with a real proof, which Firefox completed). The parser
// of this runtime is given the behaviour of the one of Chromium for this block.
{
	const digest = await sha256(DATA);
	const allowedUrls = ["https://alice.btc.calendar.opentimestamps.org", "https://bob.btc.calendar.opentimestamps.org", "https://finney.calendar.eternitywall.com", "https://btc.calendar.catallaxy.com"];
	const refusedUrls = ["https://evil.example", "https://calendar.opentimestamps.org.evil.example", "https://evilcalendar.opentimestamps.org", "https://single-file-wildcard.calendar.opentimestamps.org.evil.example"];
	const proof = proofFile(digest, [...allowedUrls, ...refusedUrls].map((url, index) => concat([0xf0, 0x01, index], pendingAttestation(url))));
	const asked = [];
	const NativeURL = globalThis.URL;
	globalThis.URL = class extends NativeURL {
		get hostname() {
			return super.hostname.replace(/\*/g, "%2A");
		}
	};
	let result;
	try {
		check("control: the parser writes the wildcard of a host name as Chromium does", new URL("https://*.example.org").hostname, "%2A.example.org");
		result = await upgradeProof(proof, {
			fetch: async resource => {
				asked.push(new NativeURL(resource).origin);
				return { ok: false, status: 404 };
			}
		});
	} finally {
		globalThis.URL = NativeURL;
	}
	check("the calendars of the public servers are asked with the address parser of Chromium", asked.sort(), allowedUrls.slice().sort());
	check("the other servers are still refused with it", result.failures, refusedUrls.map(url => ({ url, message: NOT_ALLOWED_MESSAGE })));
}

// a file naming many servers gets a bounded number of requests
{
	const digest = await sha256(DATA);
	const proof = proofFile(digest, Array.from({ length: MAX_REQUESTS + 4 }, (_, index) => concat([0xf0, 0x01, index], pendingAttestation(CALENDAR_URLS[0]))));
	const calendars = startCalendars();
	const result = await upgradeProof(proof, { calendarWhitelist: CALENDAR_URLS, fetch: calendars.fetch });
	check("at most 16 requests are sent for one file", calendars.upgradeRequests.length, MAX_REQUESTS);
	check("the servers left out are reported", result.failures.length, 4);
}

// what cannot be computed is kept as it is
{
	const digest = await sha256(DATA);
	const otherAttestation = concat([0x00], OTHER_ATTESTATION_TAG, [0x02, 0xaa, 0xbb]);
	const proof = proofFile(digest, [concat([0x67], otherAttestation), concat([0x67], pendingAttestation(CALENDAR_URLS[1])), concat([0xf0, 0x01, 0x07], pendingAttestation(CALENDAR_URLS[0]))]);
	const calendars = startCalendars({ confirmed: CALENDAR_URLS });
	const info = await readProof(proof);
	check("an attestation of another kind is listed as unknown", info.attestations.map(({ type }) => type).sort(), ["pending", "pending", "unknown"]);
	const result = await upgradeProof(proof, { calendarWhitelist: CALENDAR_URLS, fetch: calendars.fetch });
	check("nothing is asked for a commitment that cannot be computed", calendars.upgradeRequests.map(({ origin }) => origin), [CALENDAR_URLS[0]]);
	const after = await walkProof(result.proof);
	check("the upgraded file keeps what is behind an operation that cannot be computed",
		[attestationsOf(after, OTHER_ATTESTATION_TAG).map(({ payload, message }) => [payload, message]), attestationsOf(after, PENDING_ATTESTATION_TAG).length, attestationsOf(after, BITCOIN_ATTESTATION_TAG).length],
		[[["aabb", undefined]], 2, 1]);
}

// a file that is not a proof is refused
{
	const digest = await sha256(DATA);
	const valid = proofFile(digest, [pendingAttestation(CALENDAR_URLS[0])]);
	const INVALID_PROOFS = {
		"a file of another kind": [new TextEncoder().encode("<html><body>saved page</body></html>"), "the file is not an OpenTimestamps proof"],
		"an empty file": [new Uint8Array(0), "the file is not an OpenTimestamps proof"],
		"a file in another version of the format": [concat(HEADER_MAGIC, [0x02, 0x08], digest, pendingAttestation(CALENDAR_URLS[0])), "the proof is in a version of the format that is not supported"],
		"a file with a digest of an unknown kind": [concat(HEADER_MAGIC, [0x01, 0x09], digest, pendingAttestation(CALENDAR_URLS[0])), "the proof holds a digest of an unknown kind"],
		"a truncated file": [valid.subarray(0, valid.length - 3), "the proof is truncated"],
		"a file followed by other bytes": [concat(valid, [0x00, 0x00]), "the proof has 2 bytes after the timestamp"],
		"a file with an unknown operation": [concat(HEADER_MAGIC, [0x01, 0x08], digest, [0x09], pendingAttestation(CALENDAR_URLS[0])), "the proof is not a timestamp (unknown tag 0x09)"],
		"a file nested too deep": [concat(HEADER_MAGIC, [0x01, 0x08], digest, new Uint8Array(257).fill(0x08), pendingAttestation(CALENDAR_URLS[0])), "the proof is nested too deep"],
		"a file whose messages grow past the limit": [concat(HEADER_MAGIC, [0x01, 0x08], digest, [0xf0, 0xff, 0x1f], new Uint8Array(4095), [0xf0, 0x40], new Uint8Array(64), pendingAttestation(CALENDAR_URLS[0])), "the proof holds a message longer than 4096 bytes"],
		"a file naming a server with an address that is not plain": [proofFile(digest, [pendingAttestation("https://first.example/?next=1")]), "the proof holds an invalid server address"],
		"a file naming a server with a very long address": [proofFile(digest, [pendingAttestation("https://first.example/" + "a".repeat(1000))]), "the proof holds a field longer than 1000 bytes"],
		"a file longer than the limit": [concat(valid, new Uint8Array(1024 * 1024)), "the proof is longer than 1048576 bytes"]
	};
	check("the control: the file written by hand is read", (await readProof(valid)).attestations, [{ type: "pending", url: CALENDAR_URLS[0] }]);
	for (const [description, [proof, message]] of Object.entries(INVALID_PROOFS)) {
		check(description + " is refused", await getError(() => readProof(proof)), message);
	}
	const calendars = startCalendars({ confirmed: CALENDAR_URLS });
	check("a refused file is not sent to any server", [await getError(() => upgradeProof(valid.subarray(0, valid.length - 3), { calendarWhitelist: CALENDAR_URLS, fetch: calendars.fetch })), calendars.upgradeRequests.length],
		["the proof is truncated", 0]);
}

if (failed) {
	console.log("FAILED");
	Deno.exit(1);
}
console.log("OK");
