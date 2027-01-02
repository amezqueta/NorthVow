import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { BRIEF_PATH } from '#lib/brief.ts';
import { ASKED, cleanCss, readAnswer, readNote, SECTION, sizeFor, sizeOf, STARTER_CSS, STYLE_PATH, TARGET, type DesignAnswer, type DesignPart, type Look, type OnScreen } from '#lib/design.ts';
import { SHARED_BLOCK } from '#lib/blocks.ts';
import { spansOf } from '#lib/markup.ts';
import { spokenLanguage } from '#lib/server/settings.ts';
import { OPTIONS } from './options.ts';
import { INDEX, setSection, splitFront } from '#lib/doc.ts';
import { readEntries } from '#lib/server/entries.ts';
import { docOf, readDesign, saveDraft } from '#lib/server/design.ts';
import { readText } from '#lib/server/files.ts';
import { AppError } from '#lib/server/http.ts';
import { readVariables, resolveRefs } from '#lib/server/variables.ts';
import { callModel, resolveModel } from './client.ts';

const PROMPT = `You design the interface of a project in HTML and CSS, so a person sees how it will look before it is built and the AI that builds it can copy it.

How to design:
- Follow what the documents say: what is on the screen, what it is called, its colors and its tone. If they say the interface is dark, it is dark. Do not invent features that are not there.
- Use real content taken from the documents, never "Lorem ipsum" or "Title 1". Write in the language of the documents.
- One clear focus per screen, few sizes of text, even spacing and readable contrast. Avoid decoration that says nothing.
- Place things with flex and grid, in nested boxes that make sense on their own: the person drags them to other places. Use position: absolute only for what really floats.

Rules of the format:
- It is a still picture: no scripts, no images, no external fonts and no addresses to other sites. Draw icons with a simple inline <svg>.
- ${STYLE_PATH} is the look shared by all the designs. Use its variables and classes, and do not repeat its values. What only this design needs goes in one <style> in the <head>.
- One file can hold several views or states of the same screen, each in its own <section ${SECTION}="Name"> around only what changes between them. They are seen side by side, each one as a whole screen with its own width, and what is outside every section is written once and seen in all of them. Use sections when the request asks for states or variants, never for the parts of a screen. If there are sections, change only the one the request is about.
- An element with the attribute ${SHARED_BLOCK} repeats in other designs. Keep the attribute and its name, and change what it is made of only if the request is about it.`;

const WHOLE = 'Answer with the complete document, from <!doctype html> to </html>, in one ```html block. Keep what the request does not mention exactly as it is.';
const NEW_STYLE = `${STYLE_PATH} does not exist yet: write it first, in one \`\`\`css block. It has ":root" with the variables --bg, --surface, --text, --text-dim, --border, --accent, --accent-text, --radius and --font, using #rrggbb for colors, plus the base of body and the classes that several screens will share (.card, .button, .input). Take the colors from the documents.`;
const SAME_STYLE = `Only if the request is about the look of the whole project, also write the complete new ${STYLE_PATH} in one \`\`\`css block. Otherwise leave it out.`;
const PART = `Change only the element marked with ${TARGET}. Answer with only that element and what it contains, in one \`\`\`html block, without the rest of the page. Style it with the classes and variables that exist, or with style attributes.`;

/** One question at most: it goes beside the proposal, which already stands without the answer. */
const note = (language: string | null) => `Always deliver the design, with what you would choose. Only if the documents leave open something that would really change it, ask it after the blocks of code: one single question, short, in ${language ?? 'the language of the request'}. If it is about a concrete element, mark that element in the design with ${ASKED}. If nothing is open, write nothing outside the blocks.
${OPTIONS}`;

/** The documents that speak about a design: the project, the folders above and its own, without their indexes. */
async function context(rel: string): Promise<string> {
	const [variables, rules] = await Promise.all([readVariables().catch(() => []), readEntries('rules').catch(() => [])]);
	const own = docOf(rel);
	const folders = path.posix.dirname(own).split('/');
	const above = folders.slice(0, -1).map((name, i) => `${folders.slice(0, i + 1).join('/')}/${name}.md`);
	const parts = await Promise.all([BRIEF_PATH, ...above, own].map(async (p) => {
		const text = await readText(p);
		return text ? `<document path="${p}">\n${resolveRefs(setSection(splitFront(text).body, INDEX, ''), variables).trim()}\n</document>` : '';
	}));
	if (rules.length) parts.push(`<rules>\n${rules.map((r) => `- ${resolveRefs(r.title, variables)}`).join('\n')}\n</rules>`);
	return parts.filter(Boolean).join('\n\n');
}

export interface DesignRequest extends Partial<Look> {
	path: string;
	request: string;
	/** Pixels: how wide the person sees it. */
	width: number;
	/** The design carries an element marked with TARGET: only that one changes. */
	part: boolean;
	/** The proposal it goes on from: what was asked for and, if the person answers it, what the AI asked. */
	follows?: { request: string; question?: string };
	/** The person has seen one and wants another instead. */
	again?: boolean;
}

export async function askDesign(o: DesignRequest, signal: AbortSignal): Promise<DesignAnswer> {
	if (!o.request.trim()) throw new AppError('Say what you want to see');
	const { html = '', css = '' } = o;
	const part = o.part && html.includes(TARGET);
	const { content } = await callModel({
		model: await resolveModel(), signal, purpose: 'design',
		messages: [
			{ role: 'system', content: `${PROMPT}\n\n${part ? PART : `${WHOLE}\n${css ? SAME_STYLE : NEW_STYLE}`}\n\n${note(await spokenLanguage())}` },
			{
				role: 'user', content: [
					await context(o.path),
					css && `<file path="${STYLE_PATH}">\n${css}\n</file>`,
					html && `<file path="${o.path}">\n${html}\n</file>`,
					`The design is responsive: it has to work at any width, from a phone to a big screen. ${o.width ? `The person is looking at it at ${Math.round(o.width)} pixels wide.` : ''}`.trim(),
					o.follows && `This design is your proposal for: ${o.follows.request}`,
					o.follows?.question ? `You asked: ${o.follows.question}\nThe person answers: ${o.request.trim()}\nChange the design so it follows that answer, and do not ask the same again.` : `${html ? 'Change' : 'Design'}: ${o.request.trim()}`,
					o.again && 'The person has already seen one proposal for this and wants a different one: solve it another way.'
				].filter(Boolean).join('\n\n')
			}
		]
	});
	const answer = readAnswer(content, part);
	if (!answer) throw new AppError('The model did not return a design. Try describing it another way.', 502);
	const asked = readNote(content);
	return { ...answer, ...(part ? { css: null } : {}), ...(asked ? { note: asked } : {}) };
}

/** The person has answered in Questions what a proposal, already accepted, left in the air: it is proposed again with that answer. */
export async function redoDesign(rel: string, o: { request: string; question: string; answer: string }, signal: AbortSignal): Promise<{ ok: true }> {
	const { html, css } = await readDesign(rel);
	if (!html) throw new AppError(`${rel} no longer exists`, 404);
	const size = /projectbook-size"[^>]*content="([^"]*)"/i.exec(html)?.[1];
	const made = await askDesign({ path: rel, html, css, width: sizeOf(size).w, part: false, request: o.answer, follows: { request: o.request, question: o.question } }, signal);
	signal.throwIfAborted();
	const { html: next, way } = finish(made.html, size);
	return saveDraft(rel, {
		id: randomUUID(), request: o.request, at: new Date().toISOString(), html: next,
		css: cleanCss(made.css ?? (css || STARTER_CSS)), ...(made.note ? { note: { ...made.note, ...(way ? { way } : {}) } } : {})
	});
}

const tagOf = (html: string, start: number) => html.slice(start, html.indexOf('>', start));

/** The whole page the model wrote, with the size it is first seen at and without the mark of what it asks about. */
function finish(html: string, size?: string): { html: string; way?: number[] } {
	if (!/<body[\s>][\s\S]*<\/html>\s*$/i.test(html)) throw new AppError('The model did not return a design. Try it again.', 502);
	const sized = size && !html.includes('projectbook-size') ? html.replace(/<head[^>]*>/i, (head) => `${head}<meta name="projectbook-size" content="${size}">`) : html;
	const way = spansOf(sized).find((s) => tagOf(sized, s.start).includes(ASKED))?.way;
	return { html: `${sized.replaceAll(new RegExp(` ${ASKED}(?:="[^"]*")?`, 'g'), '').trim()}\n`, ...(way ? { way } : {}) };
}

/** The element the model wrote, without what it may have put around it. */
function pieceOf(answer: string): string {
	const page = `<body>${answer}</body>`;
	const spans = spansOf(page);
	const own = spans.find((s) => tagOf(page, s.start).includes(TARGET)) ?? spans.find((s) => s.way.length === 1 && !/^<style\b/i.test(page.slice(s.start, s.end)));
	if (!own) throw new AppError('The model did not return the element. Try it again.', 502);
	return page.slice(own.start, own.end).replace(new RegExp(`\\s${TARGET}(?:="[^"]*")?`, 'g'), '');
}

/** Draws from the chat what the person has in view in the editor, and leaves it waiting there. What it draws is what it goes on from in the same answer. */
export async function drawOnScreen(screen: OnScreen, request: string, words: string, session: string | null, signal: AbortSignal): Promise<void> {
	const { path: rel, html, css, width, part } = screen;
	const old = screen.draft ? (await readDesign(rel)).drafts.find((d) => d.id === screen.draft) : undefined;
	const at = (text: string) => spansOf(text).find((s) => s.way.join() === part?.way.join());
	const span = part && at(html);
	if (part && !span) throw new AppError('The chosen element is no longer in the design. Ask the person to choose it again.');
	const mark = span ? span.start + /^<[^\s/>]+/.exec(html.slice(span.start))![0].length : 0;
	const made = await askDesign({
		path: rel, css, width, part: !!part, html: span ? `${html.slice(0, mark)} ${TARGET}=""${html.slice(mark)}` : html,
		request: !words || request.includes(words) ? request : `${request}\n\nThe person said: ${words}`,
		...(old ? { follows: { request: old.request, question: old.note?.question } } : {})
	}, signal);
	signal.throwIfAborted();
	const size = /projectbook-size"[^>]*content="([^"]*)"/i.exec(html)?.[1] ?? sizeFor(width).id;
	const { html: next, way } = finish(span ? html.slice(0, span.start) + pieceOf(made.html) + html.slice(span.end) : made.html, size);
	const now = part && at(next);
	const changed: DesignPart | undefined = now && span ? { way: part.way, name: part.name, before: part.before ?? html.slice(span.start, span.end), after: next.slice(now.start, now.end) } : undefined;
	const id = old?.id ?? randomUUID();
	const look = { html: next, css: cleanCss(made.css ?? (css || STARTER_CSS)) };
	await saveDraft(rel, {
		id, ...look, request: old ? `${old.request} · ${request}` : request, at: new Date().toISOString(),
		...(old?.session ? { session: old.session } : !old && session ? { session } : {}),
		// One that was made in the editor or in another conversation goes on from this one.
		...(old && session && !(old.session === session) ? { talk: session } : old?.talk ? { talk: old.talk } : {}),
		...(changed ? { part: changed } : {}), ...(made.note ? { note: { ...made.note, ...(way ? { way } : {}) } } : {})
	});
	Object.assign(screen, look, { draft: id }, changed ? { part: { way: changed.way, name: changed.name, before: changed.before } } : {});
}
