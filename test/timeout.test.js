import { test, before, after } from 'node:test';
import assert from 'node:assert';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { once, getEventListeners } from 'node:events';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { init } from '../dist/esm/index.js';

// The `timeout` option and a caller's own AbortSignal, run against a local server
// (or a fetch that never answers), so these tests need no API key.

const SDK_URL = new URL('../dist/esm/index.js', import.meta.url).href;

// Lets a test force garbage collection without starting node with --expose-gc.
setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc');

let server;
let baseUrl;
let lastRequest;

before(async () => {
  // The X-Test-Mode header picks how the server behaves.
  server = createServer((req, res) => {
    const mode = req.headers['x-test-mode'];
    if (mode === 'hang') {
      return; // never answers
    }
    if (mode === 'stall') {
      // headers arrive at once, then the body never finishes
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.write('{"status":');
      return;
    }
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      lastRequest = { method: req.method, headers: req.headers, body: Buffer.concat(chunks) };
      const body = JSON.stringify({ status: 'ok' });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': body.length });
      res.end(body);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

function client(mode, config = {}) {
  return init({ apiKey: 'test-key', baseUrl, headers: { 'X-Test-Mode': mode }, ...config });
}

// A fetch that never answers; it rejects only when the request's signal aborts.
function hangingFetch(request) {
  return new Promise((_, reject) => {
    const fail = () => reject(request.signal.reason);
    if (request.signal.aborted) {
      fail();
    } else {
      request.signal.addEventListener('abort', fail, { once: true });
    }
  });
}

// How `promise` settled, or { state: 'pending' } if it hasn't within `ms`.
// A request that should have been aborted then fails its test instead of hanging it.
async function outcomeWithin(promise, ms) {
  let timer;
  const pending = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ state: 'pending' }), ms);
  });
  const settled = promise.then(
    (value) => ({ state: 'resolved', value }),
    (error) => ({ state: 'rejected', error })
  );
  try {
    return await Promise.race([settled, pending]);
  } finally {
    clearTimeout(timer);
  }
}

// `expected` is an error name, or the exact reason a caller aborted with.
function assertRejected(outcome, expected, label = 'the request') {
  assert.strictEqual(
    outcome.state,
    'rejected',
    `${label} should have been aborted, but it is ${outcome.state}`
  );
  if (typeof expected === 'string') {
    assert.strictEqual(outcome.error.name, expected, `${label} rejected with the wrong error`);
  } else {
    assert.strictEqual(outcome.error, expected, `${label} rejected with the wrong reason`);
  }
}

// Collects garbage several times over ~100 ms while a request is in flight.
async function collectGarbage() {
  for (let i = 0; i < 5; i++) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    gc();
  }
}

const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

test('a refused connection does not keep the process alive', async () => {
  // A port that was free a moment ago, so the connection is refused at once.
  const closed = createServer();
  await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve));
  const refusedUrl = `http://127.0.0.1:${closed.address().port}`;
  await new Promise((resolve) => closed.close(resolve));

  const script = `
    import { init } from ${JSON.stringify(SDK_URL)};
    const client = init({ apiKey: 'test-key', baseUrl: ${JSON.stringify(refusedUrl)}, timeout: 10000 });
    await client.health.check().then(
      () => process.exit(2),
      (error) => {
        if (error?.cause?.code !== 'ECONNREFUSED') {
          console.error(error);
          process.exit(3);
        }
      }
    );
  `;
  const child = spawn(process.execPath, ['--input-type=module', '--eval', script], {
    stdio: ['ignore', 'ignore', 'inherit']
  });
  const killer = setTimeout(() => child.kill(), 3000);
  const [code, signal] = await once(child, 'exit');
  clearTimeout(killer);

  assert.deepStrictEqual(
    { code, signal },
    { code: 0, signal: null },
    'the process should exit on its own right after the request fails'
  );
});

const stalledBodies = [
  { name: 'JSON', call: (c) => c.health.check() },
  { name: 'binary', call: (c) => c.images.getCard('card-1') }
];

for (const { name, call } of stalledBodies) {
  test(`the timeout covers a ${name} response body that stalls`, async () => {
    const outcome = await outcomeWithin(call(client('stall', { timeout: 200 })), 2000);
    assertRejected(outcome, 'AbortError');
  });
}

test("a caller's signal aborts the request before the SDK timeout", async () => {
  const reason = new Error('cancelled by the caller');
  const controller = new AbortController();
  const request = client('hang', { timeout: 5000 }).raw.GET('/health', {
    signal: controller.signal
  });
  setTimeout(() => controller.abort(reason), 50);

  assertRejected(await outcomeWithin(request, 2000), reason);
});

test('a signal that is already aborted rejects the request', async () => {
  const reason = new Error('cancelled before the call');
  const request = client('hang', { timeout: 5000 }).raw.GET('/health', {
    signal: AbortSignal.abort(reason)
  });

  assertRejected(await outcomeWithin(request, 2000), reason);
});

test("nothing stays attached to a caller's signal once the request settles", async () => {
  // A long-lived signal reused across requests must not collect listeners.
  const controller = new AbortController();
  await client('ok').raw.GET('/health', { signal: controller.signal });

  assert.strictEqual(getEventListeners(controller.signal, 'abort').length, 0);
});

// A signal derived from another one is only weakly linked to it, so these would
// pass in a quick test and fail in production once the garbage collector had run.
const afterGarbageCollection = [
  { abortedBy: "the caller's signal", phase: 'waiting for headers', mode: 'hang', timeout: 5000 },
  { abortedBy: "the caller's signal", phase: 'reading the body', mode: 'stall', timeout: 5000 },
  { abortedBy: 'the timeout', phase: 'waiting for headers', mode: 'hang', timeout: 400 },
  { abortedBy: 'the timeout', phase: 'reading the body', mode: 'stall', timeout: 400 }
];

for (const { abortedBy, phase, mode, timeout } of afterGarbageCollection) {
  test(`${abortedBy} still aborts after garbage collection, while ${phase}`, async () => {
    const controller = new AbortController();
    const request = client(mode, { timeout }).raw.GET('/health', { signal: controller.signal });
    request.catch(() => {}); // it may reject while garbage is being collected

    await collectGarbage();
    if (abortedBy === "the caller's signal") {
      controller.abort();
    }

    assertRejected(await outcomeWithin(request, 2000), 'AbortError');
  });
}

test('the request handed to fetch stays reachable until the call settles, and no longer', async () => {
  // Headers at once, then a body that stalls until the signal aborts. It takes the signal
  // alone, so nothing here keeps the request itself reachable.
  const stalledResponse = (signal) => {
    const body = new ReadableStream({
      start(stream) {
        stream.enqueue(new TextEncoder().encode('{"status":'));
        signal.addEventListener('abort', () => stream.error(signal.reason), { once: true });
      }
    });
    return new Response(body, { headers: { 'Content-Type': 'application/json' } });
  };

  let handedToFetch;
  const controller = new AbortController();
  const { raw } = init({
    apiKey: 'test-key',
    baseUrl: 'http://sdk.test',
    fetch: async (request) => {
      handedToFetch = new WeakRef(request);
      return stalledResponse(request.signal);
    }
  });
  const call = raw.GET('/health', { signal: controller.signal });

  await collectGarbage();
  assert.ok(handedToFetch.deref(), 'collected while the body was still being read');

  controller.abort();
  assertRejected(await outcomeWithin(call, 2000), 'AbortError');

  await collectGarbage();
  assert.strictEqual(handedToFetch.deref(), undefined, 'still held after the call settled');
});

test('every raw request method runs under the timeout', async () => {
  const { raw } = init({
    apiKey: 'test-key',
    baseUrl: 'http://sdk.test',
    timeout: 50,
    fetch: hangingFetch
  });

  // Every method the HTTP client offers, so a new one can't go without a timeout unnoticed.
  const methods = Object.keys(raw).filter((name) => name !== 'use' && name !== 'eject');
  assert.deepStrictEqual(methods.sort(), [
    'DELETE',
    'GET',
    'HEAD',
    'OPTIONS',
    'PATCH',
    'POST',
    'PUT',
    'TRACE',
    'request'
  ]);

  // fetch itself refuses TRACE requests, so there is nothing to time out.
  for (const name of methods.filter((method) => method !== 'TRACE')) {
    const call = name === 'request' ? raw.request('get', '/health') : raw[name]('/health');
    assertRejected(await outcomeWithin(call, 1000), 'AbortError', name);
  }
});

test('a fetch passed to a single raw call is used instead of the configured one', async () => {
  const { raw } = init({
    apiKey: 'test-key',
    baseUrl: 'http://sdk.test',
    fetch: () => {
      throw new Error('the configured fetch should not be called');
    }
  });

  const { data } = await raw.GET('/health', {
    fetch: async () => Response.json({ status: 'from the per-call fetch' })
  });

  assert.deepStrictEqual(data, { status: 'from the per-call fetch' });
});

test('an upload reaches the server with its method, headers and body intact', async () => {
  const image = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

  await client('ok').identify.card(new Blob([image], { type: 'image/jpeg' }));

  assert.strictEqual(lastRequest.method, 'POST');
  assert.strictEqual(lastRequest.headers['x-api-key'], 'test-key');
  assert.match(lastRequest.headers['content-type'], /^multipart\/form-data; boundary=/);
  assert.ok(lastRequest.body.includes(image), 'the multipart body should contain the image bytes');
  assert.strictEqual(
    lastRequest.headers['content-length'],
    String(lastRequest.body.length),
    'the upload should still be sent with a Content-Length, not chunked'
  );
});

test('requests time out after 30 seconds by default', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const request = init({ apiKey: 'test-key', baseUrl: 'http://sdk.test', fetch: hangingFetch })
    .health.check()
    .then(
      () => 'resolved',
      (error) => error.name
    );
  let outcome = 'pending';
  request.then((result) => (outcome = result));

  await nextTurn();
  t.mock.timers.tick(29_999);
  await nextTurn();
  assert.strictEqual(outcome, 'pending');

  t.mock.timers.tick(1);
  await nextTurn();
  assert.strictEqual(outcome, 'AbortError');
});

test('timeout: 0 turns the timeout off', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controller = new AbortController();
  const request = init({
    apiKey: 'test-key',
    baseUrl: 'http://sdk.test',
    timeout: 0,
    fetch: hangingFetch
  })
    .raw.GET('/health', { signal: controller.signal })
    .then(
      () => 'resolved',
      (error) => error.name
    );
  let outcome = 'pending';
  request.then((result) => (outcome = result));

  await nextTurn();
  t.mock.timers.tick(10 * 60 * 1000);
  await nextTurn();
  assert.strictEqual(outcome, 'pending', 'no timeout should fire, however long the request takes');

  // The caller's signal still works without a timeout.
  controller.abort();
  assert.strictEqual(await request, 'AbortError');
});
