/** An answer can say it proposed something it never proposed: small local models write it without calling the tool. */

/** "Propose", "redo" and their relatives in the languages the AI talks in. It only decides whether to ask the model, so one too many is cheap. */
const PROPOSES = /\bpropo(?!r[ct])|propuest|propus|rehag|rehec|rehic|refaig|refet|refai|redo(?:ne|ing)?\b|redid|vorschl[aä]g|vorgeschlagen|voorstel|voorgesteld|propozyc|пропон|предл|öner|اقتر|प्रस्ताव|提案|建议|建議|제안/i;

/** Without its quotes and its questions: "Shall I propose it?" says nothing has been done. */
const stated = (text: string) => text.replace(/```[\s\S]*?(?:```|$)/g, '').split(/(?<=[.!?:？。])\s+|\n+/).filter((s) => !/[?？][\s*_)"'»”]*$/.test(s)).join('\n');

export const mayClaim = (text: string) => PROPOSES.test(stated(text));

/** It says it is already done, so the person looks for a change. Only "I would propose…" does not. */
const DONE = /propuest[oa]|\bpropus(?:e|imos|o)\b|proposat|propost[oaie]?\b|propos[ée]e?s?\b|proposed|vuelto a propo|rehago|rehech|refaig|\bredone|vorgeschlagen|voorgesteld|zapropon|запропонова|предложи|önerdi|اقترحت|提案しました|제안했|已.{0,6}(?:提出|提议|建议)/i;
export const claimsDone = (text: string) => DONE.test(stated(text));

/** It announces a change of its own now, which is not the same as speaking of the ones that already wait. "I propose nothing" does not. */
const ANNOUNCES = /(?<!\b(?:no|not|non|ne|n[ãa]o|don['’]t)\s(?:\S{1,3}\s)?)(?:\bpropongo\b|\bproposo\b|\bproponho\b|\bi(?:['’]m| am)? propos(?:e|ing)\b|\bje (?:\S{1,3} )?propose\b|\bich schlage\b[^.\n]*\bvor\b)(?!\s+(?:nada|nothing|res|rien|niente|nichts)\b)/i;
export const announces = (text: string) => ANNOUNCES.test(stated(text));
