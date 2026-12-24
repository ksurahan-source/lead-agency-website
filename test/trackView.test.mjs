import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { hashedContact } from '../lib/metaContact.js';

const sha = (text) => createHash('sha256').update(text).digest('hex');

test('a contact leaves only as the hashes Meta matches on', async () => {
  assert.deepEqual(await hashedContact({ email: ' Boss@Shop.kr ', phone: '010-1234-5678' }), { em: [sha('boss@shop.kr')], ph: [sha('821012345678')] });
  assert.deepEqual(await hashedContact({ phone: '+82 10-1234-5678' }), { ph: [sha('821012345678')] });
  assert.deepEqual(await hashedContact({}), {});
  assert.deepEqual(await hashedContact({ email: 5, phone: { a: 1 } }), {});
});
