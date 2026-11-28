import { localTrainingEquity } from './localTrainingEquity.js';

export async function runLocalTrainingEquity(input) {
    // An offline tab already has this module. A new worker chunk may still
    // need a network request on its first use, and restricted browsers may
    // omit or refuse `new Worker(...)` synchronously.
    if (
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        typeof Worker !== 'function'
    ) {
        return localTrainingEquity(input);
    }
    let worker;
    try {
        worker = new Worker(new URL('./trainingEquity.worker.js', import.meta.url));
    } catch {
        return localTrainingEquity(input);
    }
    return new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => {
            worker.terminate();
            if (data.success) resolve(data);
            else reject(new Error(data.error));
        };
        worker.onerror = () => {
            worker.terminate();
            try {
                resolve(localTrainingEquity(input));
            } catch (err) {
                reject(err instanceof Error ? err : new Error('Unable To Calculate This Spot'));
            }
        };
        worker.postMessage(input);
    });
}
