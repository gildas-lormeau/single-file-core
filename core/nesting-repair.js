/*
 * Copyright 2010-2025 Gildas Lormeau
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

export {
	fixInvalidNesting
};

function fixInvalidNesting(document, NESTING_TRACK_ID_ATTRIBUTE_NAME, preventCleanup = false, options = {}) {
	const START_MARKER = NESTING_TRACK_ID_ATTRIBUTE_NAME + "-start ";
	const END_MARKER = NESTING_TRACK_ID_ATTRIBUTE_NAME + "-end ";
	const RECREATED_ATTRIBUTE_NAME = NESTING_TRACK_ID_ATTRIBUTE_NAME + "-recreated";
	if (document.currentScript) {
		document.currentScript.remove();
	}
	const roots = [];
	if (options.rootElement) {
		roots.push(options.rootElement);
	} else if (document.body) {
		addRoots(document.body);
	}
	roots.forEach(root => {
		recreateElements(root);
		if (!options.recreateOnly) {
			moveElements(root);
		}
	});
	if (!preventCleanup) {
		roots.forEach(root => {
			const elements = Array.from(root.querySelectorAll("[" + NESTING_TRACK_ID_ATTRIBUTE_NAME + "]"));
			if (root.getAttribute && root.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME)) {
				elements.push(root);
			}
			elements.forEach(element => element.removeAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME));
		});
	}

	function addRoots(root) {
		roots.push(root);
		root.querySelectorAll("*").forEach(element => {
			if (element.shadowRoot) {
				addRoots(element.shadowRoot);
			}
		});
	}

	function recreateElements(root) {
		const startComments = [];
		const walker = document.createTreeWalker(root, 128);
		while (walker.nextNode()) {
			if (walker.currentNode.data.startsWith(START_MARKER)) {
				startComments.push(walker.currentNode);
			}
		}
		startComments.forEach(startComment => {
			const separatorIndex = startComment.data.indexOf(" ", START_MARKER.length);
			let endComment, data;
			if (separatorIndex != -1) {
				const id = startComment.data.substring(START_MARKER.length, separatorIndex);
				endComment = startComment.nextSibling;
				while (endComment && !(endComment.nodeType == 8 && endComment.data == END_MARKER + id)) {
					endComment = endComment.nextSibling;
				}
				try {
					data = globalThis.JSON.parse(decodeURIComponent(startComment.data.substring(separatorIndex + 1)));
				} catch {
					/* ignored */
				}
			}
			if (endComment && data) {
				const element = document.createElement(data.tag);
				data.attributes.forEach(([name, value]) => {
					try {
						element.setAttribute(name, value);
					} catch {
						/* ignored */
					}
				});
				if (preventCleanup) {
					element.setAttribute(RECREATED_ATTRIBUTE_NAME, "");
				}
				startComment.before(element);
				while (startComment.nextSibling != endComment) {
					element.appendChild(startComment.nextSibling);
				}
				startComment.remove();
				endComment.remove();
			}
		});
	}

	function moveElements(root) {
		const trackIds = {};
		const elements = [];
		if (root.getAttribute) {
			buildTrackIdMap(root);
		} else {
			Array.from(root.children).forEach(buildTrackIdMap);
		}
		elements.forEach(element => {
			const id = element.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME);
			const originalElement = trackIds[id];
			if (originalElement != element) {
				if (!preventCleanup || options.mergeCopies) {
					if (originalElement.contains(element)) {
						element.replaceWith(...element.childNodes);
					} else {
						originalElement.append(...element.childNodes);
						element.remove();
					}
				}
			} else {
				const idParts = id.split(".");
				if (idParts.length > 1) {
					const parentId = idParts.slice(0, -1).join(".");
					const expectedParent = trackIds[parentId];
					if (expectedParent && element.parentElement !== expectedParent && !element.contains(expectedParent)) {
						const followingNodes = [];
						let sibling = element.nextSibling;
						while (sibling && sibling.nodeType != 1) {
							followingNodes.push(sibling);
							sibling = sibling.nextSibling;
						}
						expectedParent.appendChild(element);
						if (sibling && trackIds[sibling.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME)] === sibling && getParentTrackId(sibling) == parentId) {
							expectedParent.append(...followingNodes);
						}
					}
				}
			}
		});

		function getParentTrackId(element) {
			return element.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME).split(".").slice(0, -1).join(".");
		}

		function buildTrackIdMap(element) {
			const id = element.getAttribute(NESTING_TRACK_ID_ATTRIBUTE_NAME);
			if (id) {
				if (!(id in trackIds)) {
					trackIds[id] = element;
				}
				elements.push(element);
			}
			Array.from(element.children).forEach(buildTrackIdMap);
		}
	}
}
