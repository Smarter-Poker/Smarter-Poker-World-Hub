import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { REFUSED_PORTS, portFor } from '../scripts/ci/e2e-port.mjs';

test('runner-derived E2E ports skip curl-reserved SIP port 5060', () => {
  const previousRunner = process.env.RUNNER_NAME;
  const previousOffset = process.env.CA_E2E_PORT_OFFSET;

  try {
    process.env.RUNNER_NAME = 'runner-710'; // hashes to offset 206, formerly port 5060
    delete process.env.CA_E2E_PORT_OFFSET;
    const runnerPort = portFor(3000);
    assert.notEqual(runnerPort, 5060);
    assert.ok(runnerPort >= 3000 && runnerPort < 6000);

    process.env.CA_E2E_PORT_OFFSET = '206';
    assert.throws(() => portFor(3000), /5060 is reserved/);
  } finally {
    if (previousRunner === undefined) delete process.env.RUNNER_NAME;
    else process.env.RUNNER_NAME = previousRunner;
    if (previousOffset === undefined) delete process.env.CA_E2E_PORT_OFFSET;
    else process.env.CA_E2E_PORT_OFFSET = previousOffset;
  }
});

test('no runner is ever handed a port Next.js refuses, in any job', () => {
  const { KNOWN_RESERVED_PORTS } = createRequire(import.meta.url)('next/dist/lib/helpers/get-reserved-port.js');
  const refused = Object.keys(KNOWN_RESERVED_PORTS).map(Number).filter(port => port > 1024);
  assert.ok(refused.includes(3659));
  assert.deepEqual(refused.filter(port => !REFUSED_PORTS.has(port)), []);
  const previousRunner = process.env.RUNNER_NAME;
  const previousOffset = process.env.CA_E2E_PORT_OFFSET;
  try {
    delete process.env.CA_E2E_PORT_OFFSET;
    for (const base of [3000, 3099]) {
      for (let runner = 0; runner < 5000; runner++) {
        process.env.RUNNER_NAME = `runner-${runner}`;
        assert.equal(REFUSED_PORTS.has(portFor(base)), false, `${base} runner-${runner}`);
      }
    }
  } finally {
    if (previousRunner === undefined) delete process.env.RUNNER_NAME;
    else process.env.RUNNER_NAME = previousRunner;
    if (previousOffset !== undefined) process.env.CA_E2E_PORT_OFFSET = previousOffset;
  }
});
