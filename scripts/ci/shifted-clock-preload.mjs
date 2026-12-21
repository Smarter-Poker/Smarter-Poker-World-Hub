/**
 * Preload for scripts/ci/check-tests-under-shifted-clock.mjs.
 *
 *   CLOCK_SHIFT_DAYS=400 node --import ./scripts/ci/shifted-clock-preload.mjs --test <file>
 *
 * Moves what the process believes "now" is by CLOCK_SHIFT_DAYS without
 * touching the machine clock: Date.now(), new Date() and Date() answer the
 * shifted time; new Date(value) and Date.parse are untouched. A node:vm
 * context has its own Date, so one created without a Date of its own is given
 * the shifted one (the route harnesses run handlers that way).
 *
 * Not shifted: file modification times, timers, performance.now(). A test that
 * compares Date.now() with a file's mtime fails here for that reason alone.
 */
import vm from 'node:vm';
import { syncBuiltinESMExports } from 'node:module';

const days = Number(process.env.CLOCK_SHIFT_DAYS || 0);
const offsetMs = Number.isFinite(days) ? Math.round(days * 86_400_000) : 0;

if (offsetMs !== 0) {
    const RealDate = Date;
    const realNow = RealDate.now.bind(RealDate);

    function ShiftedDate(...args) {
        if (!new.target) return new RealDate(realNow() + offsetMs).toString();
        if (args.length === 0) return Reflect.construct(RealDate, [realNow() + offsetMs], new.target);
        return Reflect.construct(RealDate, args, new.target);
    }
    Object.setPrototypeOf(ShiftedDate, RealDate);
    ShiftedDate.prototype = RealDate.prototype;
    ShiftedDate.now = () => realNow() + offsetMs;
    globalThis.Date = ShiftedDate;

    const give = sandbox => {
        if (sandbox && typeof sandbox === 'object' && !Object.hasOwn(sandbox, 'Date')) sandbox.Date = ShiftedDate;
        return sandbox;
    };
    const realCreateContext = vm.createContext;
    vm.createContext = function createContext(sandbox = {}, ...rest) {
        return give(realCreateContext.call(this, sandbox, ...rest));
    };
    const realRunInNewContext = vm.runInNewContext;
    vm.runInNewContext = function runInNewContext(code, sandbox = {}, ...rest) {
        return realRunInNewContext.call(this, code, give(sandbox), ...rest);
    };
    syncBuiltinESMExports();
}
