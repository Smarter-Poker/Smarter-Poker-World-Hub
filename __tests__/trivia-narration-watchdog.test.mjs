import assert from 'node:assert/strict';
import test from 'node:test';
import { narrationWatchdogMs, playQuestion, playQuizClip } from '../src/lib/trivia/questionShow.mjs';

const prompt = 'What Is The Next Poker Tournament Round?';

function installWindow(t, events) {
    let utterance;
    const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { configurable: true, value: {
        SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
        speechSynthesis: {
            speaking: false,
            getVoices: () => [{ lang: 'en-US', name: 'Natural', localService: true }],
            speak: u => { utterance = u; },
            cancel: () => { events.push('cancel'); utterance?.onerror?.(); },
        },
    } });
    t.after(() => original ? Object.defineProperty(globalThis, 'window', original) : delete globalThis.window);
    return () => utterance;
}

test('missing speech completion stops narration before silent reading and ignores stale completion', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const events = [];
    const getUtterance = installWindow(t, events);
    const cancel = playQuestion(prompt, () => events.push('race'), () => events.push('silent-read'), () => {});
    const lateEnd = getUtterance().onend;
    t.mock.timers.tick(narrationWatchdogMs(prompt) - 1);
    assert.deepEqual(events, []);
    t.mock.timers.tick(1);
    lateEnd();
    cancel();
    assert.deepEqual(events, ['cancel', 'silent-read']);
});

test('normal speech completion starts the race once and disarms the watchdog', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const events = [];
    const getUtterance = installWindow(t, events);
    const cancel = playQuestion(prompt, () => events.push('race'), () => events.push('silent-read'), () => {});
    const end = getUtterance().onend;
    end();
    end();
    t.mock.timers.tick(narrationWatchdogMs(prompt) + 1);
    cancel();
    assert.deepEqual(events, ['race']);
});

test('navigation cancels speech without invoking either reading or race callbacks', t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const events = [];
    const getUtterance = installWindow(t, events);
    const cancel = playQuestion(prompt, () => events.push('race'), () => events.push('silent-read'), () => {});
    const lateEnd = getUtterance().onend;
    cancel();
    lateEnd();
    t.mock.timers.tick(narrationWatchdogMs(prompt) + 1);
    assert.deepEqual(events, ['cancel']);
});

test('a stalled public clip stops before falling back to the full silent reading window', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const events = [];
    const original = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
    Object.defineProperty(globalThis, 'Audio', { configurable: true, value: class {
        pause() { events.push('pause'); }
    } });
    t.after(() => original ? Object.defineProperty(globalThis, 'Audio', original) : delete globalThis.Audio);
    let requestSignal;
    let requested;
    const fetchStarted = new Promise(resolve => { requested = resolve; });
    t.mock.method(globalThis, 'fetch', (_url, { signal }) => {
        requestSignal = signal;
        requested();
        return new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
        });
    });
    const cancel = playQuizClip(prompt, () => events.push('race'), () => events.push('silent-read'), () => {});
    await fetchStarted;
    t.mock.timers.tick(narrationWatchdogMs(prompt) - 1);
    assert.deepEqual(events, []);
    t.mock.timers.tick(1);
    assert.equal(requestSignal.aborted, true);
    await Promise.resolve();
    cancel();
    assert.deepEqual(events, ['pause', 'silent-read']);
});
