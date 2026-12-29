import { AppError } from '#lib/server/http.ts';
import { readText } from '#lib/server/files.ts';
import { BRIEF_PATH } from '#lib/brief.ts';
import { callModel, resolveModel } from './client.ts';

const PROMPT = `You draw sketches in SVG so a person sees at a glance how something of their project will look: a screen, a place or a scheme.

- Respond with only the SVG, no text around it and no code block.
- Use viewBox="0 0 640 360" and a background that covers the whole drawing.
- It is a sketch: simple shapes, clear lines and short labels in the language of the documents, legible (size 14 or more) and not running outside or stepping on each other.
- Use only rect, circle, ellipse, line, path, polygon, polyline, text and g, with their style attributes. No scripts, images, links or external fonts.
- Draw what the documents say. Do not invent features that are not there.`;

const ALLOWED = new Set(['svg', 'g', 'rect', 'circle', 'ellipse', 'line', 'path', 'polygon', 'polyline', 'text', 'tspan', 'title', 'desc', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath']);

/** Keeps only an SVG made with shapes. It is shown as an image, so it could not run anything either. */
export function cleanSvg(text: string): string {
	const svg = /<svg[\s\S]*<\/svg>/i.exec(text)?.[0];
	if (!svg) throw new AppError('The model did not return a drawing. Try describing it another way.', 502);
	for (const [, tag] of svg.matchAll(/<\/?\s*([a-zA-Z][\w:-]*)/g)) {
		if (!ALLOWED.has(tag.toLowerCase())) throw new AppError(`The drawing uses "${tag}", which is not allowed. Try again.`, 502);
	}
	if (/\son\w+\s*=|<!<\?|(?:href|src)\s*=|url\(\s*['"]?(?!#)/i.test(svg)) throw new AppError('The drawing carries content that is not allowed. Try again.', 502);
	return /<svg[^>]*\sxmlns=/.test(svg) ? svg : svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
}

export async function drawSketch(doc: string, request: string, signal: AbortSignal): Promise<{ svg: string }> {
	if (!request.trim()) throw new AppError('Say what you want drawn');
	const [brief, text] = await Promise.all([readText(BRIEF_PATH), doc === BRIEF_PATH ? '' : readText(doc)]);
	const { content } = await callModel({
		model: await resolveModel(), signal, purpose: 'sketch',
		messages: [
			{ role: 'system', content: PROMPT },
			{ role: 'user', content: `<project>\n${brief}\n</project>\n\n${text ? `<folder>\n${text}\n</folder>\n\n` : ''}Draw: ${request.trim()}` }
		]
	});
	return { svg: cleanSvg(content) };
}