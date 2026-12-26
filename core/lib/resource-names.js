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

const Set = globalThis.Set;

const INDEXED_RESOURCE_PREFIXES = ["images/", "fonts/", "scripts/"];
const REGEXP_RESOURCE_NAME = /(?:images|fonts|scripts|frames)\/\d+|stylesheet_\d+/g;

export {
	getReservedResourceNames,
	isReservedResourceIndex,
	getAvailableResourceName
};

function getReservedResourceNames(pageContent, shadowRoots) {
	const contents = [pageContent].concat((shadowRoots || []).map(shadowRoot => shadowRoot.content));
	return new Set(contents.flatMap(content => (content && content.match(REGEXP_RESOURCE_NAME)) || []));
}

function isReservedResourceIndex(index, reservedNames) {
	return Boolean(reservedNames) && INDEXED_RESOURCE_PREFIXES.some(prefix => reservedNames.has(prefix + index));
}

function getAvailableResourceName(prefix, position, reservedNames) {
	let index = 0;
	let remaining = position;
	while (remaining || (reservedNames && reservedNames.has(prefix + index))) {
		if (!reservedNames || !reservedNames.has(prefix + index)) {
			remaining--;
		}
		index++;
	}
	return prefix + index;
}
