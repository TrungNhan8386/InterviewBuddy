// SCRUM-279: UC-17 Delete personal data – request contract of DELETE /api/settings/data and the
// browser client of the confirmation dialog (no Supabase).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameOrigin, validDeleteBody } from '../lib/settings/contract.mjs';
import { DeleteDataError, deleteMyData, parseDeleteResult } from '../lib/settings/delete-client.ts';

test('only { confirmation: "DELETE" } is accepted (UC-17 AF4)', () => {
  assert.equal(validDeleteBody({ confirmation: 'DELETE' }), true);
  for (const body of [null, undefined, 'DELETE', [], {}, { confirmation: 'delete' }, { confirmation: 'DELETE ' },
    { confirmation: ' DELETE' }, { confirmation: '' }, { confirmation: 'DELETE', extra: 1 }, { confirm: 'DELETE' }]) {
    assert.equal(validDeleteBody(body), false, JSON.stringify(body));
  }
});

test('cross-site requests are refused', () => {
  const req = (headers) => new Request('https://app.test/api/settings/data', { method: 'DELETE', headers });
  assert.equal(sameOrigin(req({})), true);
  assert.equal(sameOrigin(req({ origin: 'https://app.test', 'sec-fetch-site': 'same-origin' })), true);
  assert.equal(sameOrigin(req({ origin: 'https://evil.test' })), false);
  assert.equal(sameOrigin(req({ 'sec-fetch-site': 'cross-site' })), false);
});

test('a successful deletion needs both counts as whole numbers ≥ 0 (0 when there was nothing, AF3)', () => {
  assert.deepEqual(parseDeleteResult({ sessionsDeleted: 0, analysesDeleted: 0 }), { sessionsDeleted: 0, analysesDeleted: 0 });
  assert.deepEqual(parseDeleteResult({ sessionsDeleted: 12, analysesDeleted: 3 }), { sessionsDeleted: 12, analysesDeleted: 3 });
  for (const body of [null, {}, { sessionsDeleted: 1 }, { sessionsDeleted: -1, analysesDeleted: 0 }, { sessionsDeleted: 1.5, analysesDeleted: 0 },
    { sessionsDeleted: '1', analysesDeleted: 0 }]) {
    assert.equal(parseDeleteResult(body), null, JSON.stringify(body));
  }
});

async function withFetch(impl, run) {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  try { return await run(); } finally { globalThis.fetch = original; }
}

test('the client sends the typed word and returns the counts', async () => {
  let sent;
  const result = await withFetch(async (url, init) => { sent = { url, init }; return Response.json({ sessionsDeleted: 4, analysesDeleted: 2 }); },
    () => deleteMyData('DELETE'));
  assert.deepEqual(result, { sessionsDeleted: 4, analysesDeleted: 2 });
  assert.equal(sent.url, '/api/settings/data');
  assert.equal(sent.init.method, 'DELETE');
  assert.deepEqual(JSON.parse(sent.init.body), { confirmation: 'DELETE' });
});

test('failures never look like success (UC-17 AF2)', async () => {
  const cases = [
    [async () => Response.json({ error: { message: 'Không xóa được dữ liệu.' } }, { status: 500 }), 500],
    [async () => Response.json({ error: { message: 'Vui lòng đăng nhập lại.' } }, { status: 401 }), 401],
    [async () => new Response('<html>', { status: 200 }), 200],
    [async () => Response.json({ ok: true }), 200],
    [async () => { throw new TypeError('offline'); }, 0],
  ];
  for (const [impl, status] of cases) {
    await assert.rejects(withFetch(impl, () => deleteMyData('DELETE')), (e) => e instanceof DeleteDataError && e.status === status);
  }
});
