// What the assessment and grade APIs need to answer in Spanish, in one module
// they import lazily, only for a lang=es request: English requests never load
// the Spanish question files.
export { loadSpanishQuestions } from './loadSpanish.mjs';
export { localizeGradedPayload, localizeSanitizedQuestions } from './overlay.mjs';

export { academyAssessmentTitle } from './navigation.mjs';
