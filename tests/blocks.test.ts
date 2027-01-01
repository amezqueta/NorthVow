import assert from 'node:assert/strict';
import test from 'node:test';
import { blocksOf, differences, likeBlock, structureOf } from '../src/lib/blocks.ts';

const page = (body: string, css = '') => `<!doctype html>\n<html><head><style>${css}</style></head><body>${body}</body></html>\n`;
const nav = (items: string) => `<nav shared-block="sidebar" class="nav">${items}</nav>`;
const item = (name: string, more = '') => `<a href="/${name}"${more}><svg viewBox="0 0 2 2"><path d="M1 1"/></svg> ${name}</a>`;

test('a block is the same with other texts and another active element', () => {
	assert.equal(structureOf(nav(item('Map', ' aria-current="page"') + item('Read'))), structureOf(nav(item('Mapa') + item('Leer', ' class="on"'))));
	assert.notEqual(structureOf(nav(item('Map'))), structureOf(nav(item('Map') + '<hr>')));
	assert.notEqual(structureOf('<div class="a" style="gap: 4px;"></div>'), structureOf('<div class="a" style="gap:6px"></div>'));
	assert.equal(structureOf('<div style="gap: 4px;"></div>'), structureOf('<div style="gap:4px"></div>'));
	// What is inside another block is compared there.
	assert.equal(structureOf('<div><p shared-block="x"><b>1</b></p></div>'), structureOf('<div><p shared-block="x">1</p></div>'));
});

test('the blocks of a design and their names', () => {
	const html = page(`<main><div shared-block="card">a</div><div shared-block='card'><i shared-block=""></i></div></main>`);
	assert.deepEqual(blocksOf(html).map((b) => [b.name, b.way]), [['card', [0, 0]], ['card', [0, 1]]]);
});

test('made like another, a block keeps its texts and its active element', () => {
	const own = nav(item('Mapa') + item('Leer', ' aria-current="page"'));
	const made = likeBlock(own, nav(`${item('Map', ' aria-current="page"')}<hr>${item('Read')}`).replace('class="nav"', 'class="nav wide"'));
	assert.match(made, /^<nav class="nav wide" shared-block="sidebar"><a href="\/Mapa"><svg/);
	assert.match(made, /Mapa<\/a><hr><a href="\/Leer" aria-current="page">/);
	assert.doesNotMatch(made, /Map<|Read</);
});

test('a difference is proposed in each design, each one like the other', () => {
	const at = (path: string, html: string, time: number, size = 'desktop') => ({ path, html, size, at: time });
	const old = page('<div class="card" shared-block="card"><h3>A</h3></div>', '\n.card { gap: 1px; }\n');
	const next = page('<div class="card" shared-block="card"><h3>B</h3><p class="more">New</p></div>', '\n.card { gap: 1px; }\n.more { color: red; }\n');
	assert.deepEqual(differences([at('a/a.html', old, 1), at('b/b.html', old.replace('A', 'Z'), 2)], ''), []);
	const found = differences([at('a/a.html', old, 1), at('b/b.html', next, 3), at('c/c.html', old, 2), at('d/d.html', old, 9, 'phone')], '');
	assert.deepEqual(found.map((d) => [d.path, d.like]), [['a/a.html', 'b/b.html'], ['b/b.html', 'a/a.html'], ['c/c.html', 'b/b.html']]);
	assert.equal(found[0].after, '<div class="card" shared-block="card"><h3>A</h3><p class="more">New</p></div>');
	assert.equal(found[0].styles, '.more { color: red; }');
	assert.equal(found[1].after, '<div class="card" shared-block="card"><h3>B</h3></div>');
	assert.equal(found[1].styles, '');
	assert.equal(structureOf(found[0].after), found[0].shapes[1]);
});
