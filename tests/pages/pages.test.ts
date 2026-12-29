import assert from 'node:assert/strict';
import { test } from 'node:test';
import { highlight } from '../../src/lib/components/pages/util.ts';
import { parseValue, valueText } from '../../src/lib/components/pages/variables.ts';
import { fitAll, layoutMap, reveal, zoomAt } from '../../src/lib/components/map/layout.ts';
import { above, buildTree, flatten, inConflict, nodeFor, statesOf } from '../../src/lib/components/map/tree.ts';
import { addParagraph, editable, joinFront, setIndex, splitFront, withEditable, withMeta } from '../../src/lib/doc.ts';
import { format, leaves, openFrom, parse, place, replace, resize, sameContent, split, type Pane } from '../../src/lib/panes.ts';
import { phrases } from '../../src/lib/point.ts';
import { renderMarkdown } from '../../src/lib/markdown.ts';
import type { Doc, FolderNode, ProjectInfo, Proposal } from '../../src/lib/types.ts';

const marked = (text: string, query: string) =>
	highlight(text, query).map((s) => (s.hit ? `[${s.text}]` : s.text)).join('');

test('highlights without distinguishing accents or case and keeps the original text', () => {
	assert.equal(marked('The café and the CAFE', 'café'), 'The [café] and the [CAFE]');
	assert.equal(marked('🙂 façade', 'cade'), '🙂 fa[çade]');
	assert.equal(marked('cafe\u0301 end', 'cafe'), '[cafe\u0301] end');
	assert.equal(marked('a.b (c)', '.b ('), 'a[.b] [(]c)');
	assert.equal(marked('<b>x</b>', 'x'), '<b>[x]</b>');
	assert.equal(marked('nothing', ''), 'nothing');
	assert.equal(marked('Map view of the map', 'map vi'), '[Map] [vi]ew of the [map]');
	assert.deepEqual(highlight('', 'x'), []);
});

test('the type of a variable comes from what was written', () => {
	const type = (text: string, current?: Parameters<typeof parseValue>[1]) => parseValue(text, current);
	assert.deepEqual(type(' 1,5 '), { type: 'number', value: 1.5 });
	assert.deepEqual(type('60'), { type: 'number', value: 60 });
	assert.deepEqual(type('007'), { type: 'string', value: '007' });
	assert.deepEqual(type('61', { type: 'string', value: '60' }), { type: 'string', value: '61' });
	assert.deepEqual(type(''), { type: 'null', value: null });
	assert.deepEqual(type('no'), { type: 'string', value: 'no' });
	assert.deepEqual(type('no', { type: 'boolean', value: true }), { type: 'boolean', value: false });
	assert.deepEqual(type('[1, "a"]'), { type: 'array', value: [1, 'a'] });
	assert.deepEqual(type('[bad'), { type: 'string', value: '[bad' });
	for (const v of [{ type: 'number', value: 1.5 }, { type: 'object', value: { a: [null] } }, { type: 'string', value: 'x' }]) {
		assert.deepEqual(parseValue(valueText(v), v), v);
	}
});

test('metadata: round trip, foreign fields and lines that are not metadata', () => {
	const text = '---\ndescription: "One: two"\ncover: a b.png\nrelated:\n  - x/x.md\n  - y.md\nauthor: Ana\n---\n\n# T\n';
	const { meta, rest, body } = splitFront(text);
	assert.deepEqual(meta, { description: 'One: two', cover: 'a b.png' });
	assert.deepEqual([rest, body, joinFront(meta, rest, body)], [['related:', '  - x/x.md', '  - y.md', 'author: Ana'], '# T\n', text]);
	assert.equal(withMeta('# T\n', {}), '# T\n');
	for (const plain of ['---\n\nText\n\n---\n', '---\nnot closed: yes\n', '# T\n\n---\na: b\n---\n']) assert.equal(splitFront(plain).body, plain);
	assert.doesNotMatch(renderMarkdown(text.replace(/\n/g, '\r\n'), 'a/a.md'), /description|Ana/);
	assert.match(renderMarkdown('[x](../b/b.md) [y](../b/c.md)', 'a/a.md'), /\/\?open=b%2Fb\.md"[\s\S]*\/\?open=b%2Fc\.md"/);
});

test('index, paragraphs and manual editing: they change their own part and nothing else', () => {
	const text = '# T\n\nOne.\n\n## Look\n\nx\n\n## Index\n\n- [Old](v/v.md): x\n\nMy note.\n';
	const next = setIndex(text, [{ title: 'A', href: 'a/a.md', description: 'd' }]);
	assert.equal(next, text.replace('- [Old](v/v.md): x', '- [A](a/a.md): d'));
	assert.equal(setIndex(next, [{ title: 'A', href: 'a/a.md', description: 'd' }]), next);
	assert.equal(addParagraph(text, ' Two.\n'), text.replace('One.\n', 'One.\n\nTwo.\n'));
	assert.equal(addParagraph('# T\n', 'Two.'), '# T\n\nTwo.\n');

	const full = `---\ndescription: d\nauthor: Ana\n---\n\n${text}`;
	const parts = editable(full.replace(/\n/g, '\r\n'));
	assert.deepEqual(parts, { description: 'd', body: '# T\n\nOne.\n\n## Look\n\nx' });
	assert.equal(withEditable(full, parts), full);
	assert.equal(withEditable(full, { description: 'e', body: '# T\n\nTwo.' }), '---\ndescription: e\nauthor: Ana\n---\n\n# T\n\nTwo.\n\n## Index\n\n- [Old](v/v.md): x\n\nMy note.\n');
});

function sample() {
	const docs: Doc[] = [];
	const folder = (path: string, children: FolderNode[] = []): FolderNode => {
		const name = path.split('/').at(-1)!;
		const mainDoc = path ? `${path}/${name}.md` : 'project.md';
		docs.push({ path: mainDoc, title: name, description: path ? 'd' : '', variables: [], links: [], empty: false });
		return { path, name, title: name, description: 'd', mainDoc, image: null, files: [], children };
	};
	const root = folder('', [folder('a', [folder('a/x', [folder('a/x/w')]), folder('a/z')]), folder('b', [folder('b/y')]), folder('c')]);
	return buildTree({ name: '', type: '', missing: false, root, paths: ['variables.json'], docs } satisfies ProjectInfo);
}

test('map: each branch in its column, nothing covered', () => {
	const tree = sample();
	const nodes = flatten(tree);
	const map = layoutMap(tree, new Set());
	assert.deepEqual([map.boxes.length, map.lines.length], [nodes.length, nodes.length - 1], 'there are only lines from folder to content');
	for (const [i, a] of map.boxes.entries()) for (const b of map.boxes.slice(i + 1)) {
		assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, 'no card covers another');
	}
	const spans = [0, 1, 2].map((n) => map.boxes.filter((b) => b.branch === n)).map((bs) => [Math.min(...bs.map((b) => b.x)), Math.max(...bs.map((b) => b.x + b.w))]);
	assert.ok(spans[0][1] < spans[1][0] && spans[1][1] < spans[2][0], 'branches do not mix');
	assert.ok(map.boxes.every((b) => b.x >= 0 && b.x + b.w <= map.width && b.y + b.h <= map.height));
	assert.equal(layoutMap(tree, new Set(['a'])).boxes.length, nodes.length - 3);
	assert.equal(nodeFor(nodes, 'a/x/photo.png')!.id, 'a/x');
	assert.equal(nodeFor(nodes, 'project.md')!.id, '');
	assert.equal(nodeFor(nodes, 'nothing'), null);
	assert.deepEqual(above(nodes, 'a/x/w'), ['a/x', 'a', '']);
	const clash = { kind: 'conflict', title: 'Clash', quotes: [{ path: 'a/x/w/w.md', text: '' }, { path: 'b/y/y.md', text: '' }], edits: [] } as unknown as Proposal;
	assert.deepEqual([...inConflict(nodes, [clash], new Set())].sort(), ['a/x/w', 'b/y']);
	assert.deepEqual([...inConflict(nodes, [clash], new Set(['a', 'a/x']))].sort(), ['a', 'b/y'], 'collapsed, the visible folder warns');
});

test('camera: zooming keeps the pointed spot still and what is open stays in view', () => {
	const cam = { x: 30, y: -20, z: 0.8 };
	const next = zoomAt(cam, 1.6, 200, 100);
	assert.deepEqual([(200 - next.x) / next.z, (100 - next.y) / next.z].map(Math.round), [(200 - cam.x) / cam.z, (100 - cam.y) / cam.z].map(Math.round));
	assert.equal(zoomAt(cam, 99, 0, 0).z, 2);
	const map = layoutMap(sample(), new Set());
	const all = fitAll(map, 900, 600);
	assert.ok(all.x >= 0 && all.y >= 0 && all.x + map.width * all.z <= 900 && all.y + map.height * all.z <= 600);
	for (const from of [all, { x: -4000, y: 900, z: 1 }, { x: 0, y: 0, z: 0.2 }]) for (const b of map.boxes) {
		const c = reveal(from, b, 700, 600);
		assert.ok(c.x + b.x * c.z >= 0 && c.x + (b.x + b.w) * c.z <= 700 && c.y + b.y * c.z >= 0 && c.y + (b.y + b.h) * c.z <= 600, b.node.id);
	}
});

test('state of each card', () => {
	const nodes = flatten(sample());
	const states = statesOf(nodes, new Set([nodes[1].id]), 2);
	assert.equal(states.get(nodes[1].id)!.kind, 'conflict');
	assert.equal(states.has(''), false);
	for (const n of nodes.slice(2)) {
		const kind = n.doc && !n.doc.empty ? 'written' : n.children.length || n.id === 'variables.json' ? 'group' : 'empty';
		assert.equal(states.get(n.id)!.kind, kind, n.id);
	}
});

const url = (at: string) => new URL(at, 'http://x');
const ats = (p: Pane) => leaves(p).map((l) => l.at);

test('panes: the address stores them and restores them', () => {
	const one: Pane = { id: 1, at: '/review?x=1#a' };
	assert.equal(format(one), '/review?x=1#a');
	assert.deepEqual(parse(url(format(one)), { id: 4, at: '/' }), { id: 4, at: one.at }, 'with a single one, the pane stays the same');
	const two = split(one, 1, 'column', '/?open=the%20sea', true);
	const three = split(two.tree, two.id, 'row', '/read').tree;
	assert.deepEqual(parse(url(format(three)), one), three);
	for (const bad of ['x', '[]', '[1,"//bad.com"]', '[1,"/panes?d=1"]', '["r",0.5,[1,"/"],[1,"/read"]]', '["r",0.5,[1,"/"]]']) {
		assert.deepEqual(parse(url(`/panes?d=${encodeURIComponent(bad)}`), one), { id: 1, at: '/' }, bad);
	}
	assert.deepEqual(replace(three, 1, null), { ...(three as any).b }, 'when one closes, the other takes its place');
	assert.ok(sameContent('/?open=a&quote=b#c', '/?open=a') && !sameContent('/?open=a', '/?open=b'));
});

test('panes: they share the whole space and are resized', () => {
	const tree = split(split({ id: 1, at: '/' }, 1, 'row', '/read').tree, 2, 'column', '/search').tree;
	const { panes, dividers } = place(resize(tree, 'b', 0.25));
	assert.deepEqual(panes.map((p) => p.rect), [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 0.25 }, { x: 0.5, y: 0.25, w: 0.5, h: 0.75 }]);
	assert.deepEqual(dividers.map((d) => [d.path, d.dir]), [['', 'row'], ['b', 'column']]);
	assert.equal((resize(tree, '', 0) as any).part, 0.15);
});

test('panes: a link opens beside without covering what was visible', () => {
	const big = { w: 1200, h: 800 };
	const one: Pane = { id: 1, at: '/review' };
	const two = openFrom(one, 1, '/?open=a', false, big);
	assert.deepEqual([ats(two.tree), two.id], [['/review', '/?open=a'], 2]);
	assert.deepEqual(ats(openFrom(two.tree, 1, '/?open=b', false, big).tree), ['/review', '/?open=b'], 'it reuses the map');
	assert.deepEqual(ats(openFrom(two.tree, 1, '/variables', false, big).tree), ['/review', '/variables'], 'it reuses the one another link opened');
	assert.deepEqual(ats(openFrom(two.tree, 2, '/?open=c', false, big).tree), ['/review', '/?open=c'], 'in the same section, right there');
	assert.deepEqual(ats(openFrom(two.tree, 2, '/read', false, big).tree), ['/review', '/?open=a', '/read'], 'from the second, one more');
	assert.deepEqual(ats(openFrom({ id: 1, at: '/' }, 1, '/?open=a', true, big).tree), ['/', '/?open=a'], 'beside even in the same section');
	assert.deepEqual(ats(openFrom(one, 1, '/read', false, { w: 380, h: 500 }).tree), ['/read'], 'without room it does not split');
	assert.equal((openFrom(one, 1, '/read', false, { w: 600, h: 900 }).tree as any).dir, 'column');
	const mine = split(one, 1, 'row', '/search').tree;
	assert.deepEqual(ats(openFrom(mine, 1, '/read', false, { w: 2000, h: 800 }).tree), ['/review', '/read', '/search'], 'it does not change a pane the person placed');
});

test('quotes: searched without Markdown marks and by pieces', () => {
	const show = (l: string) => l.replace(/[*`]/g, '');
	assert.deepEqual(phrases('- **Hello** world', show), ['Hello world']);
	assert.deepEqual(phrases('description: A phrase', show), ['A phrase']);
	assert.deepEqual(phrases('| a | the long cell |', show).at(-1), 'the long cell');
	assert.deepEqual(phrases('- one\n- two and three', show), ['one two and three', 'two and three', 'one'].slice(0, 3));
	assert.deepEqual(phrases('  ', show), []);
});

test('images of a document open their page, except inside a link', () => {
	assert.match(renderMarkdown('![x](f.png)', 'a/a.md'), /<a href="\/document\?path=a%2Ff\.png" data-beside[^>]*><img src="\/api\/raw\?path=a%2Ff\.png"/);
	assert.doesNotMatch(renderMarkdown('[![x](f.png)](b.md) ![y](https://x.com/y.png)', 'a/a.md'), /data-beside/);
});
