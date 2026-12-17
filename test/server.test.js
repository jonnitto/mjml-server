import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const endpoint = 'http://127.0.0.1:8080/';
const headers = { 'Content-Type': 'application/json; charset=utf-8' };
const payload = JSON.parse(await readFile(new URL('./payload.json', import.meta.url), 'utf8'));

function request(body, requestHeaders = headers) {
  return fetch(endpoint, { method: 'POST', headers: requestHeaders, body });
}

test('renders MJML and returns the configured CORS headers', async () => {
  const response = await request(JSON.stringify(payload));
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/html/);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.match(html, /<html/);
  assert.match(html, /teststring Bärn with umlaut/);
  assert.match(html, /Smiley: 😁/);
});

test('honors request-specific MJML options', async () => {
  const mjml = '<mjml><mj-body><!-- retained comment --><mj-section><mj-column><mj-text>Hello</mj-text></mj-column></mj-section></mj-body></mjml>';
  const response = await request(JSON.stringify({
    mjml,
    config: { keepComments: true, minify: false },
  }));

  assert.equal(response.status, 200);
  assert.match(await response.text(), /<!-- retained comment -->/);
});

test('rejects requests without a JSON content type', async () => {
  const response = await request('{}', { 'Content-Type': 'text/plain' });
  assert.equal(response.status, 500);
  assert.match(await response.text(), /Content-Type must be set to application\/json/);
});

test('rejects malformed JSON and missing MJML', async () => {
  const malformed = await request('{');
  assert.equal(malformed.status, 400);
  assert.match(malformed.headers.get('content-type'), /^text\/plain/);

  const missing = await request('{}');
  assert.equal(missing.status, 500);
  assert.match(await missing.text(), /must provide a mjml key/);
});

test('applies the requested validation level', async () => {
  const mjml = '<mjml><mj-body><mj-section><mj-column><mj-unknown /></mj-column></mj-section></mj-body></mjml>';
  const soft = await request(JSON.stringify({ mjml, config: { validationLevel: 'soft' } }));
  assert.equal(soft.status, 200);

  const strict = await request(JSON.stringify({ mjml, config: { validationLevel: 'strict' } }));
  assert.equal(strict.status, 400);
  assert.match(await strict.text(), /mj-unknown/);
});
