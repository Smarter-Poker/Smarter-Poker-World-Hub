/**
 * TRIVIA DE POKER GRATIS EM PORTUGUES (/pt/poker-trivia)
 * ============================================================================
 * Dedicated Portuguese SEO/GEO/AEO landing hub for Smarter.Poker Free Poker
 * Quizzes with bidirectional hreflang (en/es/pt/x-default), CollectionPage +
 * ItemList + FAQPage + BreadcrumbList JSON-LD, interactive localized 3-question
 * mini-quiz, and links to all 32 verified poker quiz topics.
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

const PAGE_PATH = '/pt/poker-trivia';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;

const PT_MINI_QUIZ = [
    {
        id: 'pt-q1',
        question: 'Se o pote tem 100 fichas e o oponente aposta 50 fichas (meio pote), qual e a equity minima necessaria para pagar de forma lucrativa?',
        options: [
            '20% de equity',
            '25% de equity',
            '33% de equity',
            '50% de equity',
        ],
        correctIndex: 1,
        explanation: 'Voce precisa pagar 50 para disputar um pote final de 200 (100 + 50 + 50). 50 dividido por 200 resulta em exatamente 25% de equity.',
    },
    {
        id: 'pt-q2',
        question: 'No Texas Holdem voce acerta um flush draw com 9 outs no flop. Qual e a chance aproximada de completar o flush ate o river usando a regra do 4?',
        options: [
            'Cerca de 18%',
            'Cerca de 27%',
            'Cerca de 35% a 36%',
            'Cerca de 48%',
        ],
        correctIndex: 2,
        explanation: 'Com duas cartas ainda por vir do flop ao river, multiplicar 9 outs por 4 indica cerca de 36% (probabilidade exata de 35.0%).',
    },
    {
        id: 'pt-q3',
        question: 'Na bolha direta do dinheiro de um torneio MTT sob o modelo ICM, por que um stack medio deve jogar mais conservador contra o lider em fichas?',
        options: [
            'Porque cada ficha ganha vale exatamente o mesmo que cada ficha arriscada',
            'Porque o valor monetario perdido ao ser eliminado supera o valor marginal das fichas ganhas',
            'Porque o modelo ICM se aplica apenas em mesas de cash game',
            'Porque o lider em fichas tem direito a ver cartas extras no river',
        ],
        correctIndex: 1,
        explanation: 'No modelo ICM, fichas perdidas na bolha custam equity de sobrevivencia e saltos de premiacao muito maiores do que o ganho marginal ao dobrar.',
    },
];

const PT_FAQS = [
    {
        q: 'Os Quizzes De Poker Da Smarter.Poker Sao Gratuitos?',
        a: 'Sim. Todos os 32 quizzes interativos de estrategia, matematica do poker, ICM, GTO e regras TDA sao 100% gratuitos, sem cadastro obrigatorio e sem dinheiro real.',
    },
    {
        q: 'Quais Assuntos Estao Nos 32 Quizzes De Poker?',
        a: 'Os temas incluem bolha ICM, ranges preflop GTO, pot odds, defesa do big blind, continuation bet, Pot Limit Omaha, regras oficiais TDA e historia do poker.',
    },
    {
        q: 'Existem Torneios Diarios De Trivia De Poker?',
        a: 'Sim. Voce pode jogar o desafio diario gratuito e competir nos torneios diarios da 1:00 PM CT (Matinee) e 8:00 PM CT (Nightly) com diamantes de pratica sem valor monetario.',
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
            '# Trivia De Poker Gratis Em Portugues | Smarter.Poker',
            '',
            `URL: ${PAGE_URL}`,
            'Idioma: pt (Portugues)',
            `Quizzes Gratuitos: ${topics.length}`,
            'Preco: 100% Gratis Para Sempre (Sem Dinheiro Real)',
            '',
            '## Temas De Quizzes De Poker',
            ...topics.map((t) => `- [${t.heading}](https://smarter.poker/hub/trivia/quiz/${t.slug}) (${t.questionCount} perguntas)`),
            '',
            '## Perguntas Frequentes',
            ...PT_FAQS.flatMap((f) => [`### ${f.q}`, f.a, '']),
            '## Links Relacionados',
            '- [Academia De Poker Gratis Em Portugues](https://smarter.poker/pt/poker-academy)',
            '- [Ferramentas E Calculadoras De Poker Em Portugues](https://smarter.poker/pt/ferramentas-poker)',
            '- [Trivia De Poker En Espanol](https://smarter.poker/es/poker-trivia)',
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

export default function PtPokerTriviaPage({ topics = [] }) {
    const [answers, setAnswers] = useState({});
    const answeredCount = PT_MINI_QUIZ.filter((q) => answers[q.id] !== undefined).length;
    const correctCount = PT_MINI_QUIZ.reduce((sum, q) => sum + (answers[q.id] === q.correctIndex ? 1 : 0), 0);

    const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'CollectionPage',
                '@id': `${PAGE_URL}#collection`,
                name: 'Trivia De Poker Gratis Em Portugues - 32 Quizzes Interativos',
                description: `Treine sua estrategia de poker com ${topics.length} quizzes gratuitos de pot odds, bolha ICM, GTO preflop, Pot Limit Omaha e regras TDA na Smarter.Poker.`,
                url: PAGE_URL,
                inLanguage: 'pt',
                isAccessibleForFree: true,
                provider: { '@id': 'https://smarter.poker/#organization' },
            },
            {
                '@type': 'ItemList',
                name: 'Biblioteca De Quizzes De Poker Smarter.Poker',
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
                inLanguage: 'pt',
                mainEntity: PT_FAQS.map((item) => ({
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
                    { '@type': 'ListItem', position: 3, name: 'Trivia De Poker Em Portugues', item: PAGE_URL },
                ],
            },
        ],
    };

    return (
        <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }} lang="pt">
            <SEOHead
                title="Trivia De Poker Gratis Em Portugues"
                description={`Teste sua estrategia de poker com ${topics.length} quizzes gratuitos sobre pot odds, bolha ICM, GTO preflop, Pot Limit Omaha e regras TDA na Smarter.Poker.`}
                canonical={PAGE_PATH}
                ogImage="/api/og/tool-card?tool=trivia&badge=PORTUGUES&title=Trivia+De+Poker+Gratis&subtitle=32+Quizzes+De+Estrategia+%7C+ICM+%7C+GTO+%7C+Pot+Odds"
                jsonLd={jsonLd}
            >
                <link rel="alternate" hrefLang="en" href="https://smarter.poker/hub/trivia/quiz" />
                <link rel="alternate" hrefLang="es" href="https://smarter.poker/es/poker-trivia" />
                <link rel="alternate" hrefLang="pt" href="https://smarter.poker/pt/poker-trivia" />
                <link rel="alternate" hrefLang="x-default" href="https://smarter.poker/hub/trivia/quiz" />
            </SEOHead>
            <UniversalHeader pageDepth={2} />
            <main id="main-content" data-localized-trivia-hub="pt" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
                <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
                    <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
                    {' / '}
                    <Link href="/hub/trivia/quiz" style={{ color: '#38bdf8' }}>Poker Trivia</Link>
                    {' / '}
                    <span>Portugues</span>
                </nav>

                <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', borderRadius: 12, padding: 24, marginBottom: 24 }}>
                    <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
                        {'100% Gratis - Sem Dinheiro Real - 32 Temas Verificados'}
                    </p>
                    <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
                        Trivia De Poker Gratis Em Portugues
                    </h1>
                    <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 18px' }}>
                        {`Aprimore suas decisoes no Texas Holdem e Pot Limit Omaha com ${topics.length} quizzes interativos verificados de pot odds, bolha ICM, ranges GTO, jogo pos-flop e regras oficiais de torneio.`}
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                        <Link href="/hub/trivia/quiz" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', background: '#1d4ed8', color: '#f8fafc', padding: '10px 18px', borderRadius: 8, fontWeight: 700, textDecoration: 'none' }}>
                            Explorar 32 Quizzes
                        </Link>
                        <Link href="/hub/trivia/daily" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', border: '1px solid rgba(148,184,224,0.36)', color: '#38bdf8', padding: '10px 18px', borderRadius: 8, fontWeight: 600, textDecoration: 'none' }}>
                            Jogar Desafio Diario Gratis
                        </Link>
                        <Link href="/hub/trivia/embeds" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', border: '1px solid rgba(74,222,128,0.45)', color: '#4ade80', padding: '10px 18px', borderRadius: 8, fontWeight: 600, textDecoration: 'none' }}>
                            Incorporar Quiz Ou Overlay OBS
                        </Link>
                    </div>
                </header>

                <SmarterScheduleAlertBar
                    variant="learn"
                    label="Trivia De Poker Gratis"
                    redirectPath="/pt/poker-trivia"
                />

                <AiQuickAnswerBox
                    label="Resposta Rapida: Trivia De Poker Em Portugues (2027)"
                    summary="A Smarter.Poker Oferece 32 Quizzes Interativos De Poker No Navegador Para Treinar Pot Odds, Bolha ICM, Ranges Preflop GTO E Regras Oficiais De Torneio Sem Dinheiro Real."
                    links={[
                        { href: '/hub/trivia/quiz', label: 'Explorar 32 Quizzes' },
                        { href: '/pt/poker-academy', label: 'Academia Em Portugues' },
                        { href: '/pt/ferramentas-poker', label: 'Calculadoras De Poker' },
                    ]}
                />

                {/* Interactive 3-Question Portuguese Mini-Quiz */}
                <section
                    aria-labelledby="pt-mini-quiz-title"
                    data-localized-mini-quiz="pt"
                    style={{ background: '#0a1a2b', border: '1px solid #38bdf8', borderRadius: 12, padding: 20, marginBottom: 28 }}
                >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                        <h2 id="pt-mini-quiz-title" style={{ fontSize: 22, color: '#f8fafc', margin: 0 }}>
                            Mini-Quiz Interativo De Estrategia (3 Perguntas)
                        </h2>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                            <span role="status" aria-live="polite" style={{ fontSize: 13, fontWeight: 700, color: '#4ade80' }}>
                                {`Acertos: ${correctCount} / ${PT_MINI_QUIZ.length} (${answeredCount} Respondidas)`}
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
                        {PT_MINI_QUIZ.map((item, idx) => {
                            const picked = answers[item.id];
                            const answered = picked !== undefined;
                            const isCorrect = picked === item.correctIndex;
                            return (
                                <article
                                    key={item.id}
                                    style={{ background: '#071321', border: '1px solid rgba(148,184,224,0.28)', borderRadius: 10, padding: 16 }}
                                >
                                    <div style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8', marginBottom: 6 }}>
                                        {`Pergunta ${idx + 1} De ${PT_MINI_QUIZ.length}`}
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
                                                {isCorrect ? 'Correto:' : 'Incorreto:'}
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
                <section aria-labelledby="pt-topics-heading" style={{ marginBottom: 28 }}>
                    <h2 id="pt-topics-heading" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>
                        {`Todos Os ${topics.length} Quizzes Verificados De Poker`}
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
                                    <span style={{ fontSize: 12, color: '#94a3b8' }}>{`${topic.questionCount} Perguntas`}</span>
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

                <section aria-labelledby="pt-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 12, padding: 20, marginBottom: 24 }}>
                    <h2 id="pt-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>Perguntas Frequentes</h2>
                    {PT_FAQS.map((f) => (
                        <div key={f.q} style={{ marginBottom: 14 }}>
                            <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
                            <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
                        </div>
                    ))}
                </section>

                <section aria-label="Links Internacionais" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 12, padding: 20 }}>
                    <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Mais Recursos De Poker Na Smarter.Poker</h2>
                    <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
                        <li><Link href="/es/poker-trivia" style={{ color: '#38bdf8' }}>Ver Trivia De Poker En Espanol</Link></li>
                        <li><Link href="/hub/trivia/quiz" style={{ color: '#38bdf8' }}>English Poker Quiz Library</Link></li>
                        <li><Link href="/pt/poker-academy" style={{ color: '#38bdf8' }}>Academia De Poker Gratis Em Portugues</Link></li>
                        <li><Link href="/hub/trivia/embeds" style={{ color: '#38bdf8' }}>Construtor De Embeds E Overlays OBS</Link></li>
                    </ul>
                </section>
                <div style={{ marginTop: 24 }}>
                    <SmarterAccountUnlockGate
                        variant="study-deck"
                        context="pt-poker-trivia"
                        redirectPath="/pt/poker-trivia"
                    />
                </div>

                <SmarterExitIntentOffer
                    context="pt-poker-trivia"
                    redirectPath="/pt/poker-trivia"
                    headline="Antes De Sair: Salve Sua Sequencia De Trivia E Ganhe 500 Diamantes"
                    subline="Crie Sua Conta Gratis Na Smarter.Poker Para Salvar Seu Progresso Em 32 Quizzes De Poker E Entrar No KINGS CLUB."
                />
            </main>
        </div>
    );
}
