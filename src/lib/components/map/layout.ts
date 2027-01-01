import type { MapNode } from './tree.ts';

export interface Box {
	node: MapNode;
	x: number;
	y: number;
	w: number;
	h: number;
	/** The branch it belongs to, in order. -1 is the project. */
	branch: number;
}

export interface Line {
	branch: number;
	d: string;
}

export interface Layout {
	width: number;
	height: number;
	boxes: Box[];
	lines: Line[];
}

export const CARD = { w: 190, cover: 68, title: 72, text: 112 };
const ROOT = { w: 300, h: 64 };
const INDENT = 24;
const GAP = 16;
const BRANCH_GAP = 30;
const ROOT_GAP = 86;

export const heightOf = (n: MapNode) => (n.image || n.design ? CARD.cover : 0) + (n.description ? CARD.text : CARD.title);

/**
 * The project on top and each main folder in its own column. Inside it every folder hangs below its parent, indented, and its line enters from the left.
 * What a folder contains never mixes with that of another, so no line crosses.
 */
export function layoutMap(root: MapNode, closed: ReadonlySet<string>): Layout {
	const boxes: Box[] = [];
	const lines: Line[] = [];
	const top = ROOT.h + ROOT_GAP;
	let x = 0;
	let height = ROOT.h;
	root.children.forEach((main, branch) => {
		let y = top;
		let right = x + CARD.w;
		const place = (node: MapNode, left: number): Box => {
			const box = { node, x: left, y, w: CARD.w, h: heightOf(node), branch };
			boxes.push(box);
			y += box.h + GAP;
			right = Math.max(right, left + CARD.w);
			if (!closed.has(node.id)) for (const c of node.children) {
				const child = place(c, left + INDENT);
				const [lx, cy] = [left + INDENT / 2, child.y + 32];
				lines.push({ branch, d: `M ${lx} ${box.y + box.h} V ${cy - 10} Q ${lx} ${cy} ${lx + 10} ${cy} H ${child.x}` });
			}
			return box;
		};
		place(main, x);
		height = Math.max(height, y - GAP);
		x = right + BRANCH_GAP;
	});
	const width = Math.max(ROOT.w, x - BRANCH_GAP);
	const center = width / 2;
	for (const b of boxes.filter((b) => b.node.depth === 1)) {
		const [to, mid] = [b.x + b.w / 2, ROOT.h + ROOT_GAP / 2];
		lines.push({ branch: b.branch, d: `M ${center} ${ROOT.h} C ${center} ${mid + 14}, ${to} ${mid - 14}, ${to} ${top}` });
	}
	boxes.unshift({ node: root, x: center - ROOT.w / 2, y: 0, ...ROOT, branch: -1 });
	return { width, height, boxes, lines };
}

export interface Camera {
	x: number;
	y: number;
	/** Zoom: 1 is the real size. */
	z: number;
}

export const ZOOM = { min: 0.12, max: 2, read: 0.55 };
export const clampZoom = (z: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, z));

/** Changes the zoom without moving the point of the screen being pointed at. */
export function zoomAt(c: Camera, z: number, px: number, py: number): Camera {
	const next = clampZoom(z);
	const k = next / c.z;
	return { x: px - (px - c.x) * k, y: py - (py - c.y) * k, z: next };
}

const PAD = { x: 32, top: 76, bottom: 76 };

/** The given cards, in view and to the right of left. */
export function frame(boxes: Box[], left: number, w: number, h: number): Camera {
	const [x1, y1] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))];
	const [width, height] = [Math.max(...boxes.map((b) => b.x + b.w)) - x1, Math.max(...boxes.map((b) => b.y + b.h)) - y1];
	const c = fitAll({ width, height }, w - left, h);
	return { x: c.x + left - x1 * c.z, y: c.y - y1 * c.z, z: c.z };
}

/** The whole map in view. */
export function fitAll(map: Pick<Layout, 'width' | 'height'>, w: number, h: number): Camera {
	const z = Math.min(1, clampZoom(Math.min((w - PAD.x * 2) / map.width, (h - PAD.top - PAD.bottom) / map.height)));
	return { x: (w - map.width * z) / 2, y: PAD.top + Math.max(0, (h - PAD.top - PAD.bottom - map.height * z) / 2), z };
}

/** Moves just enough to see a card. If the map is far, it zooms in until it can be read. */
export function reveal(c: Camera, b: Box, w: number, h: number): Camera {
	if (c.z < ZOOM.read) return { x: w / 2 - (b.x + b.w / 2) * 0.9, y: h / 3 - (b.y + b.h / 2) * 0.9, z: 0.9 };
	const move = (at: number, size: number, view: number, before: number, after: number) => {
		const [from, to] = [at, at + size * c.z];
		if (from < before) return before - from;
		return to > view - after ? Math.max(before - from, view - after - to) : 0;
	};
	return { ...c, x: c.x + move(c.x + b.x * c.z, b.w, w, 32, 32), y: c.y + move(c.y + b.y * c.z, b.h, h, 76, 76) };
}