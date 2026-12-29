// Presentation only. The signed English packet remains the reviewed source.
// This dictionary stays server-side. Project only strings already visible at
// this stage, in display order. No canonical option index or grade is needed.
import phrases from './psychologyPortuguese.json' with { type: 'json' };

function translate(text) {
  return typeof text === 'string' && Object.hasOwn(phrases, text) && phrases[text]?.trim() || null;
}
export function withPortugueseText(publicQuestion) {
  const { scenario, options, question } = publicQuestion;
  if (!scenario?.isPsychology || !Array.isArray(options) || options.length !== 4) return publicQuestion;
  const prompt = translate(question);
  const context = translate(scenario.description);
  const labels = options.map(option => translate(option?.text));
  if (!prompt || !context || labels.some(label => !label) || new Set(labels).size !== 4) return publicQuestion;
  return { ...publicQuestion, ptText: { prompt, context, labels } };
}

export function portugueseReview(gradedQuestion) {
  if (!gradedQuestion?.scenario?.isPsychology) return {};
  const review = translate(gradedQuestion.explanation);
  return review ? { ptReview: review } : {};
}
