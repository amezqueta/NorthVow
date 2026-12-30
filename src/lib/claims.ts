/** An answer can say it proposed something it never proposed: small local models write it without calling the tool. */

/** "Propose", "redo" and their relatives in the languages the AI talks in. It only decides whether to ask the model, so one too many is cheap. */
const PROPOSES = /\bpropo(?!r[ct])|propuest|propus|rehag|rehec|rehic|refaig|refet|refai|redo(?:ne|ing)?\b|redid|vorschl[aä]g|vorgeschlagen|voorstel|voorgesteld|propozyc|пропон|предл|öner|اقتر|प्रस्ताव|提案|建议|建議|제안/i;

/** Without its quotes and its questions: "Shall I propose it?" says nothing has been done. */
const stated = (text: string) => text.replace(/```[\s\S]*?(?:```|$)/g, '').split(/(?<=[.!?:？。])\s+|\n+/).filter((s) => !/[?？][\s*_)"'»”]*$/.test(s)).join('\n');

export const mayClaim = (text: string) => PROPOSES.test(stated(text));

/** It says it is already done, so the person looks for a change. Only "I would propose…" does not. */
const DONE = /propuest[oa]|\bpropus(?:e|imos|o)\b|proposat|propost[oaie]?\b|propos[ée]e?s?\b|proposed|vuelto a propo|rehago|rehech|refaig|\bredone|vorgeschlagen|voorgesteld|zapropon|запропонова|предложи|önerdi|اقترحت|提案しました|제안했|已.{0,6}(?:提出|提议|建议)/i;
export const claimsDone = (text: string) => DONE.test(stated(text));
