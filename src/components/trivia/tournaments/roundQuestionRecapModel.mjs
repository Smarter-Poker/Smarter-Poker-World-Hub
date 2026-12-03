/**
 * Arranges the server's settled review items for the inline round recap.
 * Nothing is graded here: `wasCorrect`, `wasSkipped`, `selectedIndex` and
 * `correctIndex` are the server's.
 */
export function buildRoundQuestionRows(items) {
    const list = Array.isArray(items) ? items.filter(item => item && typeof item === 'object') : [];
    return list.map((item, index) => {
        const options = Array.isArray(item.options) ? item.options.map(option => String(option ?? '')) : [];
        const pick = Number.isInteger(item.selectedIndex) && item.selectedIndex >= 0 && item.selectedIndex < options.length
            ? options[item.selectedIndex]
            : '';
        const correct = Number.isInteger(item.correctIndex) && item.correctIndex >= 0 && item.correctIndex < options.length
            ? options[item.correctIndex]
            : '';
        const skipped = item.wasSkipped === true || (!pick && item.wasCorrect !== true);
        const result = item.wasCorrect === true ? 'correct' : skipped ? 'skipped' : 'missed';
        return {
            key: String(item.questionId || item.position || index),
            position: Number.isInteger(item.position) ? item.position : index + 1,
            question: String(item.question || ''),
            yourAnswer: pick,
            correctAnswer: correct,
            result,
            resultLabel: result === 'correct' ? 'Correct' : result === 'skipped' ? 'No Answer' : 'Missed',
            mark: result === 'correct' ? '✓' : result === 'skipped' ? '–' : '✕',
        };
    });
}
