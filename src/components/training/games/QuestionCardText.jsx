import React from 'react';
import { readablePokerCard } from '../../../lib/pokerCardMarkup';
import { formatTrainingQuestionPrompt } from '../../../lib/training/formatQuestionPrompt.mjs';
import { exactQuestionCards, questionCardTokens, trainingCardImage, trainingCardFallbackSource, trainingQuestionParagraphs } from '../../../lib/training/questionPresentation.mjs';
import styles from './QuestionCardText.module.css';

export function onTrainingCardImageError(event) {
    const image = event.currentTarget;
    const fallback = trainingCardFallbackSource(image.src);
    if (!fallback || image.dataset.trainingCardFallback === 'true') return;
    image.dataset.trainingCardFallback = 'true';
    image.src = fallback;
}

export function QuestionCards({ cards, compact = false }) {
    return <span className={`${styles.cards}${compact ? ` ${styles.compact}` : ''}`}>
        {exactQuestionCards(cards).map((card, index) => <img key={`${card}-${index}`} src={trainingCardImage(card)}
            alt={readablePokerCard(card[0], card[1])} width={30} height={42} draggable={false} onError={onTrainingCardImageError} />)}
    </span>;
}

export default function QuestionCardText({ text, titleCase = false }) {
    return <>{questionCardTokens(text).map((token, index) => token.cards
        ? <QuestionCards key={index} cards={token.cards} compact />
        : <React.Fragment key={index}>{titleCase ? formatTrainingQuestionPrompt(token.text) : token.text}</React.Fragment>)}</>;
}

export function TrainingQuestionPrompt({ question, portugueseParagraphs }) {
    return <div lang={portugueseParagraphs ? 'pt' : undefined} className={styles.prompt} data-training-question-text="true" data-training-structured-question="true" tabIndex={-1}>
        {(portugueseParagraphs || trainingQuestionParagraphs(question)).map((paragraph, index) => <p key={index}><QuestionCardText text={paragraph} /></p>)}
    </div>;
}
