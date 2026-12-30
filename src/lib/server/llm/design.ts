import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { BRIEF_PATH } from '#lib/brief.ts';
import { ASKED, cleanCss, readAnswer, readNote, sizeOf, STARTER_CSS, STYLE_PATH, TARGET, type DesignAnswer, type Look } from '#lib/design.ts';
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
- ${STYLE_PATH} is the look shared by all the designs. Use its variables and classes, and do not repeat its values. What only this design needs goes in one <style> in the <head>.`;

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
					o.follows?.question ? `You asked: ${o.follows.question}\nThe person answers: ${o.request.trim()}\nChange the design so it follows that answer, and do not ask the same again.` : `${html ? 'Change' : 'Design'}: ${o.request.trim()}`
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
	if (!/<body[\s>][\s\S]*<\/html>\s*$/i.test(made.html)) throw new AppError('The model did not return a design. Try it again.', 502);
	signal.throwIfAborted();
	const sized = size && !made.html.includes('projectbook-size') ? made.html.replace(/<head[^>]*>/i, (head) => `${head}<meta name="projectbook-size" content="${size}">`) : made.html;
	return saveDraft(rel, {
		id: randomUUID(), request: o.request, at: new Date().toISOString(), html: `${sized.replaceAll(new RegExp(` ${ASKED}(?:="[^"]*")?`, 'g'), '')}\n`,
		css: cleanCss(made.css ?? (css || STARTER_CSS)), ...(made.note ? { note: made.note } : {})
	});
}
