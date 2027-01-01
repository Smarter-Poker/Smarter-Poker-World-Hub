// Measurement only (bookmark branch): what does the main `next build` process hold?
if (!process.send && /next(\/dist\/bin\/next)?$/.test(process.argv[1] || '') && process.argv[2] === 'build') {
  const fs = require('fs'); const v8 = require('v8'); const inspector = require('inspector');
  const out = process.env.HEAP_OUT || '/tmp/build-memory';
  v8.setFlagsFromString('--trace-gc');
  const s = new inspector.Session(); s.connect();
  s.post('HeapProfiler.startSampling', { samplingInterval: 524288 });
  const t0 = Date.now(); let n = 0;
  const mb = (x) => Math.round(x / 1048576);
  setInterval(() => {
    const m = process.memoryUsage();
    process.stderr.write(`[main-heap] t=${Math.round((Date.now() - t0) / 1000)} rss=${mb(m.rss)} heapTotal=${mb(m.heapTotal)} heapUsed=${mb(m.heapUsed)} external=${mb(m.external)} ab=${mb(m.arrayBuffers)}\n`);
    if (++n % 10 === 0) s.post('HeapProfiler.getSamplingProfile', (e, r) => { if (!e) fs.writeFileSync(`${out}/main-${String(Math.round((Date.now() - t0) / 1000)).padStart(4, '0')}.heapprofile`, JSON.stringify(r.profile)); });
  }, 2000).unref();
}
