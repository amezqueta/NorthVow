import assert from 'node:assert/strict';
import { test } from 'node:test';
import { highlight } from '../../src/lib/components/pages/util.ts';
import { parseValue, valueText } from '../../src/lib/components/pages/variables.ts';
import { fitAll, layoutMap, reveal, zoomAt } from '../../src/lib/components/map/layout.ts';
import { above, buildTree, flatten, inConflict, nodeFor, statesOf } from '../../src/lib/components/map/tree.ts';
import { addParagraph, editable, joinFront, setIndex, splitFront, withEditable, withMeta } from '../../src/lib/doc.ts';
import { afterRename, format, leaves, openFrom, parse, place, replace, resize, sameContent, split, type Pane } from '../../src/lib/panes.ts';
import { phrases } from '../../src/lib/point.ts';
import { linksIn, relativeLink, renderAnswer, renderMarkdown, unclosedTags } from '../../src/lib/markdown.ts';
import { citesOf, citeValue, linkName, looseValues, mentionsOf, namesIn, placesOf, swapEdit, valuesIn } from '../../src/lib/mentions.ts';
import { optionsFor, replaced, typingAt } from '../../src/lib/complete.ts';
import { compare } from '../../src/lib/diff.ts';
import { cleanCss, dropSpot, freeDesign, hexColor, readAnswer, readTokens, relinkStyle, setToken, styleHref, visibleLines } from '../../src/lib/design.ts';
import { announces, claimsDone, mayClaim } from '../../src/lib/claims.ts';
import { elementAt, joinStyle, linesOf, rulesOf, spansOf, splitStyle, still } from '../../src/lib/markup.ts';
import { PERSONALITIES } from '../../src/lib/personalities.ts';
import type { Doc, FolderNode, ProjectInfo, Proposal, Variable } from '../../src/lib/types.ts';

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
	const at = (id: string) => map.boxes.find((b) => b.node.id === id)!;
	assert.ok(at('a/x').x > at('a').x && at('a/x/w').x > at('a/x').x && at('a/x').y > at('a').y, 'each folder hangs below its parent, to the right');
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

test('comparison: only what changes is shown, with its words marked', () => {
	const show = (a: string[], b: string[]) => compare(a, b).map((r) => (r.kind === 'same' ? r.lines : `${r.kind === 'add' ? '+' : '-'}${r.parts.map((p) => (p.changed ? `[${p.text}]` : p.text)).join('')}`));
	assert.deepEqual(show(['a', 'b', 'The light is red.', 'c'], ['a', 'b', 'The light is blue.', 'c']), [2, '-The light is [red].', '+The light is [blue].', 1]);
	assert.deepEqual(show(['The mark says why.'], ['The mark says why. It opens a chat.']), ['-The mark says why.', '+The mark says why.[ It opens a chat.]']);
	assert.deepEqual(show(['One thing'], ['Wholly different words here']), ['-One thing', '+Wholly different words here'], 'with nothing in common nothing is marked');
	assert.deepEqual(show([], ['x', 'y']), ['+x', '+y']);
	assert.deepEqual(show(['x', 'y', 'x'], ['x', 'x']), [1, '-y', 1], 'a repeated line counts as many times as it is');
	assert.deepEqual(show(['same'], ['same']), [1]);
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

test('panes: one that shows a renamed file goes on with it', () => {
	assert.equal(afterRename('/design?path=a%2Fold.html&proposal=1', 'a/old.html', 'a/new.html'), '/design?path=a%2Fnew.html&proposal=1');
	assert.equal(afterRename('/?open=a%2Fb.md', 'a/b.md', 'a/c.md'), '/?open=a%2Fc.md');
	for (const at of ['/', '/design?path=a%2Fother.html', '/search?q=a%2Fold.html']) assert.equal(afterRename(at, 'a/old.html', 'x'), at);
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
	const drawing = '/design?path=a.html';
	assert.deepEqual(ats(openFrom({ id: 1, at: drawing }, 1, drawing, true, big).tree), [drawing], 'what is already open is not opened twice');
	const designs = split(split(one, 1, 'row', drawing).tree, 2, 'column', '/design?path=b.html', true).tree;
	assert.deepEqual([openFrom(designs, 1, drawing, true, big).id, ats(openFrom(designs, 1, drawing, true, big).tree)], [2, ats(designs)]);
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

const variable = (key: string, value: unknown, unit = ''): Variable => ({ id: key, key, value, type: typeof value, unit, description: '' });

test('relative links: from one folder to another and back', () => {
	for (const [from, to, link] of [['a/a.md', 'b/b.md', '../b/b.md'], ['a/a.md', 'a/x/x.md', 'x/x.md'], ['a/x/x.md', 'project.md', '../../project.md'], ['project.md', 'a/my file.md', 'a/my%20file.md']]) {
		assert.equal(relativeLink(from, to), link);
		assert.deepEqual(linksIn(from, `[x](${link})`), [to]);
	}
});

test('mentions: links and names, without counting the indexes, the code or the headings', () => {
	const texts = [
		{ path: 'a/a.md', text: '# A\n\nMe: Night boat.\n' },
		{ path: 'b/b.md', text: '# B\n\nOne.\n\n- It goes to [the boat](../a/a.md#x).\n' },
		{ path: 'c/c.md', text: '---\ndescription: night boat\n---\n\n# C\n\n## Night boat\n\nThe **night boat** arrives.\n' },
		{ path: 'd/d.md', text: '# D\n\n`Night boat` and ```[x](../a/a.md)```\n\n```\nNight boat\n```\n\n## Index\n\n- [Night boat](../a/a.md): Night boat\n' },
		{ path: 'e/e.md', text: '# E\n\nThe night boats.\n' }
	];
	assert.deepEqual(mentionsOf('a/a.md', 'Night boat', texts), {
		linked: [{ path: 'b/b.md', line: '- It goes to [the boat](../a/a.md#x).' }],
		named: [{ path: 'c/c.md', line: 'The **night boat** arrives.' }]
	});
	assert.equal(linkName('c/c.md', texts[2].text, 'a/a.md', 'Night boat'), texts[2].text.replace('**night boat**', '**[night boat](../a/a.md)**'));
});

test('mentions: a title of one word is not confused with a common word', () => {
	const count = (text: string) => namesIn(text, 'Search').length;
	assert.deepEqual(['Search is fast.', '- Search is fast.', 'Fast. Search it.', 'It has a search box.', 'See Research.', 'see /Search/x'].map(count), [0, 0, 0, 0, 0, 0]);
	assert.deepEqual(['It opens Search.', 'It opens "Search" beside.'].map(count), [1, 1]);
	assert.equal(namesIn('Any text', 'Te').length, 0);
});

test('values written by hand: only the ones that are surely the variable', () => {
	const battery = variable('lighthouse.battery', 40, 'seconds');
	const count = (text: string, v: Variable) => valuesIn(text, v).length;
	assert.deepEqual(['It lasts 40 seconds.', 'It lasts 40seconds', 'It lasts 40.', '140 seconds', '1.40 seconds', '{{lighthouse.battery}} seconds', '```\n40 seconds\n```'].map((t) => count(t, battery)), [1, 1, 0, 0, 0, 0, 0]);
	assert.equal(count('It costs 1,5 €', variable('price', 1.5, '€')), 1);
	const url = variable('url', 'http://x.com:80/v1');
	assert.deepEqual(['At `http://x.com:80/v1`.', '[x](http://x.com:80/v1)', 'http://x.com:80/v1/models', 'http://x.com:80/v12'].map((t) => count(t, url)), [1, 0, 0, 0]);
	assert.deepEqual([count('A dark sky', variable('theme', 'dark')), count('It is Mara', variable('hero', 'Mara')), count('true', variable('on', true)), count('It is 7', variable('n', 7))], [0, 1, 0, 0]);

	const text = '---\ndescription: 40 seconds\n---\n\n# T\n\n40 seconds, and then 40 seconds.\n';
	assert.deepEqual(looseValues({ path: 'a.md', text }, [battery, url]), [{ path: 'a.md', line: '40 seconds, and then 40 seconds.', key: battery.key, written: '40 seconds' }]);
	assert.equal(citeValue(text, battery), text.replace('40 seconds, and then 40', '{{lighthouse.battery}} seconds, and then {{lighthouse.battery}}'));
});

test('while writing: what is offered and what is replaced', () => {
	assert.deepEqual(typingAt('one [[bo', 8), { kind: 'document', start: 4, query: 'bo' });
	assert.deepEqual(typingAt('{{a}} {{', 8), { kind: 'variable', start: 6, query: '' });
	for (const text of ['[[a]]', '[[a\nb', '[a', '{{a}}', 'x']) assert.equal(typingAt(text, text.length), null, text);

	const doc = (path: string, title: string): Doc => ({ path, title, description: '', variables: [], links: [], empty: false });
	const docs = [doc('a/a.md', 'The café'), doc('b/b.md', 'Café'), doc('c/c.md', 'Other')];
	const ask = (query: string, from: string | null) => optionsFor({ kind: 'document', start: 0, query }, from, docs, []).map((o) => o.insert);
	assert.deepEqual(ask('cafe', 'c/c.md'), ['[Café](../b/b.md)', '[The café](../a/a.md)']);
	assert.deepEqual(ask('cafe', 'a/a.md'), ['[Café](../b/b.md)'], 'not itself');
	assert.deepEqual(ask('', null), []);
	const vars = optionsFor({ kind: 'variable', start: 0, query: 'batt' }, null, [], [variable('lighthouse.battery', 40, 's'), variable('x', 1)]);
	assert.deepEqual(vars.map((o) => [o.insert, o.hint]), [['{{lighthouse.battery}}', '40 s']]);
	assert.deepEqual(replaced('{{a}} b', 3, { kind: 'variable', start: 0, query: 'a' }), { start: 0, end: 5 });
	assert.deepEqual(replaced('{{a b', 3, { kind: 'variable', start: 0, query: 'a' }), { start: 0, end: 3 });
});

test('design: takes the answer of the model however it comes', () => {
	const page = '<!doctype html>\n<html><body>x</body></html>';
	for (const text of [page, `Here:\n${page}\nDone.`, `\`\`\`html\n${page}\n\`\`\``, `\`\`\`html\n${page}`]) assert.deepEqual(readAnswer(text, false), { html: page, css: null }, text);
	assert.deepEqual(readAnswer(`\`\`\`css\n:root{}\n\`\`\`\n${page}`, false), { html: page, css: ':root{}' });
	assert.deepEqual(readAnswer('Sure: <b>x</b> ok', true), { html: '<b>x</b>', css: null });
	assert.equal(readAnswer('I cannot', false), null);
});

test('design: shared look, names and links', () => {
	const css = ':root {\n  --bg: #FFF;\n  --font: "A", serif\n}\n.a { --bg: red; }\n';
	assert.deepEqual(readTokens(css.replace('serif\n', 'serif;\n')), [{ name: '--bg', value: '#FFF' }, { name: '--font', value: '"A", serif' }]);
	assert.equal(setToken(css, '--bg', '#000; } x {'), css.replace('#FFF', '#000  x'));
	assert.equal(setToken(css, '--bg', ' '), css);
	assert.deepEqual([hexColor('#FA0'), hexColor('#AABBCC'), hexColor('red')], ['#ffaa00', '#aabbcc', null]);
	assert.equal(styleHref('screens/map/map.html'), '../../design.css');
	assert.equal(relinkStyle('<link rel="stylesheet" href="../../design.css"><a href="../design.css">', 'a/b.html'), '<link rel="stylesheet" href="../design.css"><a href="../design.css">');
	assert.equal(freeDesign('screens/map', ['map.md', 'MAP.html', 'map-2.html']), 'screens/map/map-3.html');
	assert.equal(cleanCss('@import "x.css";a{background:url(https://e.com/x)}b{background:url("data:image/png;base64,AA")}'), 'a{background:none}b{background:url("data:image/png;base64,AA")}');
	assert.deepEqual(visibleLines('<style>\n.a{}\n</style>\n<p class="b">Hi</p>').split('\n').map((l) => l.trim()), ['', '', '', 'Hi']);
});

test('design: where something lands when it is dropped', () => {
	const box = { x: 0, y: 0, w: 300, h: 300 };
	const row = [0, 100, 200].map((x) => ({ x, y: 0, w: 90, h: 50 }));
	assert.equal(dropSpot(row, box, 10, 20, false).index, 0);
	assert.deepEqual(dropSpot(row, box, 180, 20, false), { index: 2, line: { x: 190, y: 0, w: 0, h: 50 } });
	const column = [0, 60].map((y) => ({ x: 0, y, w: 300, h: 50 }));
	assert.deepEqual(dropSpot(column, box, 290, 70, true), { index: 1, line: { x: 0, y: 60, w: 300, h: 0 } });
	assert.equal(dropSpot(column, box, 10, 290, false).index, 2);
	assert.equal(dropSpot([], box, 10, 10, false).index, 0);
	assert.equal(dropSpot([row[0]], box, 80, 5, true).index, 1);
});

test('with several documents on a page, links to them stay on it', () => {
	const together = { id: (path: string, heading = '') => `${path}#${heading}`, has: (path: string) => path === 'a/a.md' || path === 'b/b.md' };
	const html = renderMarkdown('## Two words\n\n[x](../b/b.md#caf%C3%A9) [y](#two-words) [z](../variables.json) [w](../b/no.md) [v](https://x.com/)', 'a/a.md', together);
	assert.match(html, /<h2 id="a\/a\.md#two-words">/);
	assert.ok(html.includes(`href="#${encodeURIComponent('b/b.md#café')}" data-doc="b/b.md"`));
	assert.ok(html.includes(`href="#${encodeURIComponent('a/a.md#two-words')}" data-doc="a/a.md"`));
	assert.match(html, /href="\/variables"/);
	assert.match(html, /href="\/\?open=b%2Fno\.md"/);
	assert.match(html, /href="https:\/\/x\.com\/" target="_blank"/);
});

const alone = { id: (path: string, heading = '') => `${path}#${heading}`, has: () => false };

test('reading everything: a variable is told apart and leads to its row', () => {
	const variables = [
		{ ...variable('llm.url', 'http://127.0.0.1/v1'), description: 'The "usual" one' }, variable('n', 40), variable('empty', null), { ...variable('KEY', null), type: 'env' }
	];
	const html = (text: string) => renderMarkdown(text, 'a/a.md', { ...alone, variables });
	assert.match(html('By default {{llm.url}}.'), /default <a class="var" href="\/variables\?quote=llm\.url" data-beside title="Variable llm\.url: The &quot;usual&quot; one">http:\/\/127\.0\.0\.1\/v1<\/a>\./);
	assert.match(html('{{empty}} {{KEY}} {{other}}'), />empty<\/a> .*>KEY<\/a> \{\{other\}\}/);
	assert.match(html('`x {{n}}`'), /<code>x <a class="var"[^>]*>40<\/a><\/code>/);
	assert.match(html('## For {{n}}'), /<h2 id="a\/a\.md#for-40">/);
	const inside = html('[go {{n}} `{{n}}`](b.md#{{n}}) ![of {{n}}](f.png)');
	assert.equal(inside.match(/<a class="var"/), null, 'no link inside another');
	assert.match(inside, /b\.md#40"[\s\S]*alt="of 40"/);
	assert.match(renderMarkdown('{{n}}', 'a/a.md'), /\{\{n\}\}/);
});

test('tags: not read as text in a document, seen in the chat, and only a closed prompt is folded', () => {
	const prompt = 'Before\n<!--prompt-->\n### Who\n\nMe.\n<!--/prompt-->\n\nTakes <!--default-->4<!--/default--> s.';
	const folded = renderMarkdown(prompt, 'a/a.md', { ...alone, fold: true });
	assert.match(folded, /<p>Before<\/p>\s*<div class="fold">[\s\S]*<div class="fold-body">\s*<h3[\s\S]*<p>Me\.<\/p>\s*<\/div><\/div>\s*<p>Takes 4 s\.<\/p>/);
	assert.doesNotMatch(renderMarkdown(prompt, 'a/a.md'), /fold|prompt/);
	assert.doesNotMatch(renderMarkdown(prompt.replace('<!--/prompt-->', ''), 'a/a.md', { ...alone, fold: true }), /fold/);
	assert.match(renderMarkdown('The `<!--prompt-->` tag', 'a/a.md'), /<code>&lt;!--prompt--&gt;<\/code>/);
	assert.match(renderAnswer('It lacks <!--/prompt-->'), /&lt;!--\/prompt--&gt;/);
	assert.deepEqual([unclosedTags(prompt), unclosedTags(prompt.replace('<!--/prompt-->', '')), unclosedTags('`<!--prompt-->`')], [[], ['prompt'], []]);
});

test('personalities: the prompt is the one of its document, word for word', async () => {
	const { readFile } = await import('node:fs/promises');
	for (const p of PERSONALITIES) {
		const doc = (await readFile(`_projectbook/functions/chat/personalities/${p.id}.md`, 'utf8')).replace(/\r\n/g, '\n');
		assert.equal(/<!--prompt-->\n([\s\S]*)\n<!--\/prompt-->/.exec(doc)?.[1].trim(), p.prompt);
	}
});

test('what an answer claims: only what it states, in several languages', () => {
	for (const t of ['Propuesto con su cierre.\n\n¿Cerramos?', 'Lo rehago con apertura y cierre:', 'He vuelto a proponer el cambio.', 'I have proposed it.', 'Propuse una línea entre secciones.', 'Ich habe es vorgeschlagen.', '提案しました。']) assert.ok(mayClaim(t) && claimsDone(t), t);
	assert.deepEqual([mayClaim('Antes de proponer nada, leo las reglas.'), claimsDone('Antes de proponer nada, leo las reglas.')], [true, false], 'asked, but without a notice');
	for (const t of ['Propongo ajustarlo para que convivan.', 'Lo propongo en el documento.', 'I propose a shorter one.', "I'm proposing it now."]) assert.ok(announces(t), t);
	for (const t of ['No propongo nada.', 'No lo propongo todavía.', 'Propongo nada más.', "I don't propose it.", '¿Lo propongo así?', 'Las propuestas están en el editor; la de Style sigue esperando.']) assert.ok(!announces(t), t);
	for (const t of ['¿Lo propongo así?', 'La idea es buena.', 'Shall I propose it?\n\n```options\nYes, propose it\n```', '']) assert.ok(!mayClaim(t), t);
});

test('style: designs in a section per main folder, with the proposed ones, and without empty folders', async () => {
	const { designSections } = await import('../../src/lib/design.ts');
	const folder = (path: string, files: string[], children: any[] = []): any => ({ path, title: path, files: files.map((f) => ({ path: `${path}/${f}` })), children });
	const sections = designSections(folder('', [], [folder('a', ['a.md', 'a.png'], [folder('a/b', ['b.html', 'b.md'])]), folder('c', ['c.md']), folder('d', ['d.md'])]), ['d/d.html', 'a/b/b.html']);
	assert.deepEqual(sections.map((f) => [f.path, f.designs]), [['a', ['a/b/b.html']], ['d', ['d/d.html']]]);
});

test('style: a design is off the look when it takes nothing from it, has its own type or more colors than shared', async () => {
	const { offLook } = await import('../../src/lib/design.ts');
	const css = ':root {\n  --bg: #101010;\n  --accent: #7a3fd1;\n  --font: Inter;\n}\n';
	const page = (style: string, link = '<link rel="stylesheet" href="../../design.css">') => `<!doctype html><html><head>${link}<style>${style}</style></head><body><p>#ff0000 is only text</p></body></html>`;
	assert.equal(offLook(page('p { color: var(--accent); background: var(--bg); border-color: #245c3c; }'), css), null);
	assert.equal(offLook(page('p { color: #fff; box-shadow: 0 0 9px rgb(0 0 0 / 0.4); background: #7A3FD1; }'), css), null, 'neutral, see-through and shared values');
	assert.match(offLook(page('', ''), css)!, /does not use design\.css/);
	assert.match(offLook(page('p { font-family: Georgia, serif; }'), css)!, /own type: Georgia/);
	assert.match(offLook(page('p { color: #a96a45; background: #7a4a2f; border-color: var(--accent); }'), css)!, /2 colors of its own/);
});

test('the code of a design leads to its elements and back', () => {
	const html = [
		'<!doctype html><html><head><style>b > i {}</style></head>',
		'<body>',
		'<!-- <p>not here</p> -->',
		'<header title="a > b"><br><img src="x.png">',
		'  <svg><path d="M1"/><g></g></svg>',
		'  <h1>Shop</h1>',
		'</header>',
		'<main>',
		'  <textarea><p>text</p></textarea>',
		'  <p>One',
		'</main>',
		'</body></html>'
	].join('\n');
	assert.deepEqual(
		spansOf(html).map((s) => [s.way.join(), html.slice(s.start, s.end).slice(0, 5)]),
		[['0', '<head'], ['0,0', '<br>'], ['0,1', '<img '], ['0,2', '<svg>'], ['0,3', '<h1>S'], ['1', '<main'], ['1,0', '<text'], ['1,1', '<p>On']]
	);
	assert.deepEqual(linesOf(html, [0]), { from: 3, to: 6 });
	assert.deepEqual(linesOf(html, [0, 3]), { from: 5, to: 5 });
	assert.equal(linesOf(html, [7]), null);
	assert.deepEqual(elementAt(html, html.indexOf('Shop')), [0, 3]);
	// A line with nothing of its own belongs to the one around it.
	assert.deepEqual(elementAt(html, html.indexOf('</header>')), [0]);
	assert.equal(elementAt(html, 0), null);
});

test('the style of a design is taken apart from its markup and put back', () => {
	const html = '<html><head><style>p { color: red; }</style></head><body><style>b {}</style></body></html>';
	const { html: markup, css } = splitStyle(html);
	assert.deepEqual([css, markup.includes('red'), joinStyle(markup, css)], ['p { color: red; }', false, html]);
	assert.equal(joinStyle('<html><head></head><body></body></html>', 'i {}'), '<html><head><style>i {}</style>\n</head><body></body></html>');
	assert.equal(joinStyle(markup, 'a {}</style><p>'), html.replace('p { color: red; }', 'a {}><p>'));
});

test('the rules of a style sheet, with their lines', () => {
	const css = [
		'/* .no { } */', ':root { --a: "}"; }', '.tile,', '.card:hover {', '\tcolor: red;', '}', '@media (max-width: 9px) {', '\t.tile { gap: 0; }', '}',
		'@keyframes x { from { top: 0; } }', '@import "a.css"; p { & b { top: 0; } margin: 0; }'
	].join('\n');
	assert.deepEqual(rulesOf(css).map((r) => [r.selector.replace(/\s+/g, ' '), r.from, r.to]), [[':root', 1, 1], ['.tile, .card:hover', 2, 5], ['.tile', 7, 7], ['p', 10, 10]]);
	assert.deepEqual(['a:hover, b::before', 'li > :focus', 'p:first-child', '::selection'].map(still), ['a, b', 'li > *', 'p:first-child', '']);
});

test('a value and its key: whole words, prompts apart, and a change that finds its place', () => {
	const text = ['---', 'description: Mira keeps the light', '---', '# Mira', '', 'Mira waits. Miranda does not, nor mira or img/Mira.png.', '[Mira](../Mira.md)', '', '<!--prompt-->', 'You are Mira.', '<!--/prompt-->', '', 'Mira waits for {{hero}}.'].join('\n');
	const t = { path: 'a/a.md', text };
	const found = placesOf(t, 'Mira');
	assert.deepEqual(found.map((p) => [p.before, p.after, p.prompt]), [
		['description: ', ' keeps the light', false], ['', ' waits. Miranda does not, nor mira or img/Mira.png.', false], ['[', '](../Mira.md)', false], ['You are ', '.', true], ['', ' waits for {{hero}}.', false]
	]);
	assert.deepEqual(placesOf({ path: 'n.md', text: '60 s, 60.5, 160, 1,60 and 60.' }, '60').map((p) => p.at), [0, 26]);
	assert.deepEqual([placesOf(t, ' '), citesOf(t, 'hero').length, citesOf(t, 'her')], [[], 1, []]);
	const edit = swapEdit(t, [found[4], found[1]], '{{hero}}');
	assert.equal(text.split(edit.before!).length, 2);
	assert.equal(text.replace(edit.before!, () => edit.after), text.replace('\nMira waits.', '\n{{hero}} waits.').replace('\nMira waits for', '\n{{hero}} waits for'));
	// The same line twice: it takes what is around.
	const twice = { path: 'b.md', text: '\nsix\nsix' };
	assert.deepEqual(swapEdit(twice, placesOf(twice, 'six').slice(1), '6'), { path: 'b.md', before: 'six\nsix', after: 'six\n6' });
});
