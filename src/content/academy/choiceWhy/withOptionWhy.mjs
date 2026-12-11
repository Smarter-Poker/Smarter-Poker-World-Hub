// Attaches one "why" per answer choice (choiceWhy/*.mjs) to a reader question
// as `optionWhy`. Only a complete list, one entry per option, is attached.
export function withOptionWhy(question, optionWhy) {
  if (!question || !Array.isArray(optionWhy) || optionWhy.length !== question.options?.length) return question;
  return { ...question, optionWhy: Object.freeze([...optionWhy]) };
}
