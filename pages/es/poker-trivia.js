/**
 * TRIVIA DE POKER GRATIS EN ESPANOL (/es/poker-trivia)
 * ============================================================================
 * Dedicated Spanish SEO/GEO/AEO landing hub for Smarter.Poker Free Poker Quizzes
 * with bidirectional hreflang (en/es/pt/x-default), CollectionPage + ItemList +
 * FAQPage + BreadcrumbList JSON-LD, interactive localized 3-question mini-quiz,
 * and links to all 32 verified poker quiz topics.
 * House style: Title Case, zero em dashes, #SMARTERDESIGN tokens.
 */

import React, { useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { listPublicQuizTopics } from '../../src/lib/trivia/publicQuizTopics.mjs';

const PAGE_PATH = '/es/poker-trivia';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;

const ES_MINI_QUIZ = [
    {
        id: 'es-q1',
        question: 'Si el bote tiene 100 fichas y tu rival apuesta 50 fichas (medio bote), que porcentaje de equity necesitas como minimo para pagar de forma rentable?',
        options: [
            '20% de equity',
            '25% de equity',
            '33% de equity',
            '50% de equity',
        ],
        correctIndex: 1,
        explanation: 'Debes pagar 50 para ganar un bote final de 200 (100 + 50 + 50). 50 dividido entre 200 equivale exactamente a 25% de equity.',
    },
    {
        id: 'es-q2',
        question: 'En Texas Holdem tienes un proyecto de color con 9 outs en el flop. Cual es tu probabilidad aproximada de completar el color antes de ver el river (regla del 4)?',
        options: [
            'Aproximadamente 18%',
            'Aproximadamente 27%',
            'Aproximadamente 35% a 36%',
            'Aproximadamente 45%',
        ],
        correctIndex: 2,
        explanation: 'Con dos cartas por salir desde el flop hasta el river, 9 outs multiplicados por 4 dan aproximadamente 36% (probabilidad exacta 35.0%).',
    },
    {
        id: 'es-q3',
        question: 'En la burbuja directa de premios de un torneo MTT bajo el modelo ICM, por que debes jugar mas apretado frente al lider en fichas?',
        options: [
            'Porque cada ficha ganada vale exactamente lo mismo que cada ficha perdida',
            'Porque las fichas perdidas cuestan mas valor monetario de supervivencia que las fichas ganadas',
            'Porque el modelo ICM solo aplica en partidas de cash game',
            'Porque el lider en fichas siempre recibe cartas mejores por regla',
        ],
        correctIndex: 1,
        explanation: 'Bajo ICM, el valor marginal de cada ficha extra disminuye mientras que quedar eliminado antes de premios destruye toda tu equity de salto de pago.',
    },
];

const ES_FAQS = [
    {
        q: 'Los Cuestionarios De Poker Trivia Son Gratis?',
        a: 'Si. Los 32 cuestionarios interactivos de estrategia, matematicas, ICM, GTO y reglas del poker son 100% gratuitos y no requieren tarjeta ni apuestas con dinero real.',
    },
    {
        q: 'Que Temas Incluyen Los 32 Cuestionarios De Poker?',
        a: 'Cubren burbuja ICM, rangos preflop GTO, pot odds, defensa de ciega grande, apuestas de continuacion, Pot Limit Omaha, reglas oficiales TDA e historia del poker.',
    },
    {
        q: 'Puedo Competir En Torneos Diarios De Trivia?',
        a: 'Si. Smarter.Poker organiza el reto diario gratuito y torneos programados a la 1:00 PM CT (Matinee) y 8:00 PM CT (Nightly) usando diamantes de practica sin dinero real.',
    },
];

export async function getServerSideProps({ req, res, query }) {
    const topics = listPublicQuizTopics().map((entry) => ({
        slug: entry.slug,
        title: entry.title,
        heading: entry.heading,
        eyebrow: entry.eyebrow,
        educationalLevel: entry.educationalLevel || 'Intermediate',
        questionCount: Array.isArray(entry.questions) ? entry.questions.length : 5,
    }));

    const wantsMd =
        query?.format === 'md' ||
        String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');
    if (wantsMd && res) {
        const mdLines = [
            '# Trivia De Poker Gratis En Espanol | Smarter.Poker',
            '',
            `URL: ${PAGE_URL}`,
            'Idioma: es (Espanol)',
            `Cuestionarios Gratuitos: ${topics.length}`,
            'Precio: 100% Gratis Para Siempre (Sin Dinero Real)',
            '',
            '## Temas De Trivia De Poker',
            ...topics.map((t) => `- [${t.heading}](https://smarter.poker/hub/trivia/quiz/${t.slug}) (${t.questionCount} preguntas)`),
            '',
            '## Preguntas Frecuentes',
            ...ES_FAQS.flatMap((f) => [`### ${f.q}`, f.a, '']),
            '## Enlaces Relacionados',
            '- [Academia De Poker Gratis En Espanol](https://smarter.poker/es/poker-academy)',
            '- [Herramientas Y Calculadoras De Poker En Espanol](https://smarter.poker/es/herramientas-poker)',
            '- [Trivia De Poker Em Portugues](https://smarter.poker/pt/poker-trivia)',
            '- [English Poker Quiz Library](https://smarter.poker/hub/trivia/quiz)',
        ];
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
        res.statusCode = 200;
        res.end(mdLines.join('\n'));
        return { props: {} };
    }

    setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400 });
    return {
        props: {
            topics,
        },
    };
}

export default function EsPokerTriviaPage({ topics = [] }) {
    const [answers, setAnswers] = useState({});
    const answeredCount = ES_MINI_QUIZ.filter((q) => answers[q.id] !== undefined).length;
    const correctCount = ES_MINI_QUIZ.reduce((sum, q) => sum + (answers[q.id] === q.correctIndex ? 1 : 0), 0);

    const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'CollectionPage',
                '@id': `${PAGE_URL}#collection`,
                name: 'Trivia De Poker Gratis En Espanol - 32 Cuestionarios Interactivos',
                description: `Practica estrategia de poker con ${topics.length} cuestionarios gratuitos de pot odds, ICM, GTO, reglas TDA y Pot Limit Omaha en Smarter.Poker.`,
                url: PAGE_URL,
                inLanguage: 'es',
                isAccessibleForFree: true,
                provider: { '@id': 'https://smarter.poker/#organization' },
            },
            {
                '@type': 'ItemList',
                name: 'Biblioteca De Cuestionarios De Poker Smarter.Poker',
                numberOfItems: topics.length,
                itemListElement: topics.map((topic, idx) => ({
                    '@type': 'ListItem',
                    position: idx + 1,
                    name: topic.heading,
                    url: `https://smarter.poker/hub/trivia/quiz/${topic.slug}`,
                })),
            },
            {
                '@type': 'FAQPage',
                inLanguage: 'es',
                mainEntity: ES_FAQS.map((item) => ({
                    '@type': 'Question',
                    name: item.q,
                    acceptedAnswer: { '@type': 'Answer', text: item.a },
                })),
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
                    { '@type': 'ListItem', position: 2, name: 'Free Poker Quizzes', item: 'https://smarter.poker/hub/trivia/quiz' },
                    { '@type': 'ListItem', position: 3, name: 'Trivia De Poker En Espanol', item: PAGE_URL },
                ],
            },
        ],
    };

    return (
        <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }} lang="es">
            <SEOHead
                title="Trivia De Poker Gratis En Espanol"
                description={`Pon a prueba tu estrategia con ${topics.length} cuestionarios gratis de poker sobre pot odds, burbuja ICM, GTO preflop, Pot Limit Omaha y reglas TDA en Smarter.Poker.`}
                canonical={PAGE_PATH}
                ogImage="/api/og/tool-card?tool=trivia&badge=ESPANOL&title=Trivia+De+Poker+Gratis&subtitle=32+Cuestionarios+De+Estrategia+%7C+ICM+%7C+GTO+%7C+Pot+Odds"
                jsonLd={jsonLd}
            >
                <link rel="alternate" hrefLang="en" href="https://smarter.poker/hub/trivia/quiz" />
                <link rel="alternate" hrefLang="es" href="https://smarter.poker/es/poker-trivia" />
                <link rel="alternate" hrefLang="pt" href="https://smarter.poker/pt/poker-trivia" />
                <link rel="alternate" hrefLang="x-default" href="https://smarter.poker/hub/trivia/quiz" />
            </SEOHead>
            <UniversalHeader pageDepth={2} />
            <main id="main-content" data-localized-trivia-hub="es" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
                <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
                    <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
                    {' / '}
                    <Link href="/hub/trivia/quiz" style={{ color: '#38bdf8' }}>Poker Trivia</Link>
                    {' / '}
                    <span>Espanol</span>
                </nav>

                <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', borderRadius: 12, padding: 24, marginBottom: 24 }}>
                    <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
                        {'100% Gratis - Sin Dinero Real - 32 Temas Verificados'}
                    </p>
                    <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
                        Trivia De Poker Gratis En Espanol
                    </h1>
                    <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 18px' }}>
                        {`Entrena tus decisiones en Texas Holdem y Pot Limit Omaha con ${topics.length} cuestionarios interactivos verificados de pot odds, burbuja ICM, rangos GTO, juego postflop y reglas oficiales de torneo.`}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                        <Link href="/hub/trivia/quiz" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', background: '#1d4ed8', color: '#f8fafc', padding: '10px 18px', borderRadius: 8, fontWeight: 700, textDecoration: 'none' }}>
                            Explorar 32 Cuestionarios
                        </Link>
                        <Link href="/hub/trivia/daily" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', border: '1px solid rgba(148,184,224,0.36)', color: '#38bdf8', padding: '10px 18px', borderRadius: 8, fontWeight: 600, textDecoration: 'none' }}>
                            Jugar Reto Diario Gratis
                        </Link>
                        <Link href="/hub/trivia/embeds" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', border: '1px solid rgba(74,222,128,0.45)', color: '#4ade80', padding: '10px 18px', borderRadius: 8, fontWeight: 600, textDecoration: 'none' }}>
                            Insertar Quiz O Overlay OBS
                        </Link>
                    </div>
                </header>

                <SmarterScheduleAlertBar
                    variant="learn"
                    label="Trivia De Poker Gratis"
                    redirectPath="/es/poker-trivia"
                />

                <AiQuickAnswerBox
                    label="Respuesta Rapida: Trivia De Poker En Espanol (2027)"
                    summary="Smarter.Poker Ofrece 32 Cuestionarios Interactivos De Poker En El Navegador Para Entrenar Pot Odds, Burbuja ICM, Rangos Preflop GTO Y Reglas Oficiales De Torneo Sin Dinero Real."
                    links={[
                        { href: '/hub/trivia/quiz', label: 'Explorar 32 Cuestionarios' },
                        { href: '/es/poker-academy', label: 'Academia En Espanol' },
                        { href: '/es/herramientas-poker', label: 'Calculadoras De Poker' },
                    ]}
                />

                {/* Interactive 3-Question Spanish Mini-Quiz */}
                <section
                    aria-labelledby="es-mini-quiz-title"
                    data-localized-mini-quiz="es"
                    style={{ background: '#0a1a2b', border: '1px solid #38bdf8', borderRadius: 12, padding: 20, marginBottom: 28 }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                        <h2 id="es-mini-quiz-title" style={{ fontSize: 22, color: '#f8fafc', margin: 0 }}>
                            Mini-Quiz Interactivo De Estrategia (3 Preguntas)
                        </h2>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                            <span role="status" aria-live="polite" style={{ fontSize: 13, fontWeight: 700, color: '#4ade80' }}>
                                {`Aciertos: ${correctCount} / ${ES_MINI_QUIZ.length} (${answeredCount} Respondidas)`}
                            </span>
                            {answeredCount > 0 ? (
                                <button
                                    type="button"
                                    onClick={() => setAnswers({})}
                                    style={{
                                        minHeight: 38,
                                        padding: '6px 12px',
                                        borderRadius: 8,
                                        border: '1px solid #38bdf8',
                                        background: '#071321',
                                        color: '#38bdf8',
                                        fontSize: 12.5,
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                    }}
                                >
                                    Reiniciar Quiz
                                </button>
                            ) : null}
                        </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        {ES_MINI_QUIZ.map((item, idx) => {
                            const picked = answers[item.id];
                            const answered = picked !== undefined;
                            const isCorrect = picked === item.correctIndex;
                            return (
                                <article
                                    key={item.id}
                                    style={{ background: '#071321', border: '1px solid rgba(148,184,224,0.28)', borderRadius: 10, padding: 16 }}
                                >
                                    <div style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8', marginBottom: 6 }}>
                                        {`Pregunta ${idx + 1} De ${ES_MINI_QUIZ.length}`}
                                    </div>
                                    <p style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 700, color: '#f8fafc', lineHeight: 1.45 }}>
                                        {item.question}
                                    </p>
                                    <div style={{ display: 'grid', gap: 8 }}>
                                        {item.options.map((opt, optIdx) => {
                                            const showRight = answered && optIdx === item.correctIndex;
                                            const showWrong = answered && picked === optIdx && !showRight;
                                            return (
                                                <button
                                                    key={`${item.id}-${optIdx}`}
                                                    type="button"
                                                    disabled={answered}
                                                    data-localized-quiz-option={`${item.id}-${optIdx}`}
                                                    onClick={() => setAnswers((prev) => ({ ...prev, [item.id]: optIdx }))}
                                                    style={{
                                                        minHeight: 44,
                                                        padding: '10px 12px',
                                                        borderRadius: 8,
                                                        textAlign: 'left',
                                                        fontSize: 14,
                                                        color: '#f8fafc',
                                                        cursor: answered ? 'default' : 'pointer',
                                                        background: showRight
                                                            ? 'rgba(74, 222, 128, 0.18)'
                                                            : showWrong
                                                                ? 'rgba(239, 68, 68, 0.18)'
                                                                : '#0a1a2b',
                                                        border: showRight
                                                            ? '1px solid #4ade80'
                                                            : showWrong
                                                                ? '1px solid #ef4444'
                                                                : '1px solid rgba(148,184,224,0.32)',
                                                    }}
                                                >
                                                    <strong style={{ marginRight: 8, color: '#38bdf8' }}>
                                                        {`${String.fromCharCode(65 + optIdx)}.`}
                                                    </strong>
                                                    {opt}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {answered ? (
                                        <p
                                            role="status"
                                            style={{
                                                margin: '10px 0 0',
                                                padding: '8px 12px',
                                                borderRadius: 8,
                                                background: '#0a1a2b',
                                                border: `1px solid ${isCorrect ? '#4ade80' : '#ef4444'}`,
                                                fontSize: 13.5,
                                                color: '#cbd5e1',
                                                lineHeight: 1.5,
                                            }}
                                        >
                                            <strong style={{ color: isCorrect ? '#4ade80' : '#ef4444', marginRight: 6 }}>
                                                {isCorrect ? 'Correcto:' : 'Incorrecto:'}
                                            </strong>
                                            {item.explanation}
                                        </p>
                                    ) : null}
                                </article>
                            );
                        })}
                    </div>
                </section>

                {/* All 32 Verified Poker Quiz Topics */}
                <section aria-labelledby="es-topics-heading" style={{ marginBottom: 28 }}>
                    <h2 id="es-topics-heading" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>
                        {`Todos Los ${topics.length} Cuestionarios Verificados De Poker`}
                    </h2>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                        {topics.map((topic) => (
                            <article
                                key={topic.slug}
                                style={{
                                    background: '#0a1a2b',
                                    border: '1px solid rgba(148,184,224,0.24)',
                                    borderRadius: 10,
                                    padding: 16,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 8,
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                                    <span style={{ color: '#38bdf8', fontWeight: 700 }}>{topic.eyebrow}</span>
                                    <span style={{ color: '#94a3b8' }}>{topic.educationalLevel}</span>
                                </div>
                                <h3 style={{ margin: 0, fontSize: 16, color: '#f8fafc' }}>{topic.heading}</h3>
                                <div style={{ marginTop: 'auto', paddingTop: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ fontSize: 12, color: '#94a3b8' }}>{`${topic.questionCount} Preguntas`}</span>
                                    <Link
                                        href={`/hub/trivia/quiz/${topic.slug}`}
                                        style={{ color: '#38bdf8', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}
                                    >
                                        Iniciar Quiz
                                    </Link>
                                </div>
                            </article>
                        ))}
                    </div>
                </section>

                <section aria-labelledby="es-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 12, padding: 20, marginBottom: 24 }}>
                    <h2 id="es-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>Preguntas Frecuentes</h2>
                    {ES_FAQS.map((f) => (
                        <div key={f.q} style={{ marginBottom: 14 }}>
                            <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
                            <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
                        </div>
                    ))}
                </section>

                <section aria-label="Enlaces Internacionales" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 12, padding: 20 }}>
                    <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Mas Recursos De Poker En Smarter.Poker</h2>
                    <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
                        <li><Link href="/pt/poker-trivia" style={{ color: '#38bdf8' }}>Ver Trivia De Poker Em Portugues</Link></li>
                        <li><Link href="/hub/trivia/quiz" style={{ color: '#38bdf8' }}>English Poker Quiz Library</Link></li>
                        <li><Link href="/es/poker-academy" style={{ color: '#38bdf8' }}>Academia De Poker Gratis En Espanol</Link></li>
                        <li><Link href="/hub/trivia/embeds" style={{ color: '#38bdf8' }}>Generador De Embeds Y Overlays OBS</Link></li>
                    </ul>
                </section>
                <div style={{ marginTop: 24 }}>
                    <SmarterAccountUnlockGate
                        variant="study-deck"
                        context="es-poker-trivia"
                        redirectPath="/es/poker-trivia"
                    />
                </div>

                <SmarterExitIntentOffer
                    context="es-poker-trivia"
                    redirectPath="/es/poker-trivia"
                    headline="Antes De Salir: Guarda Tu Racha De Trivia Y Reclama 500 Diamantes"
                    subline="Crea Tu Cuenta Gratis En Smarter.Poker Para Guardar Tu Progreso En 32 Cuestionarios De Poker Y Unirte A KINGS CLUB."
                />
            </main>
        </div>
    );
}
