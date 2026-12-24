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

test('a name leaves as the hash of the given name and the family name', async () => {
  const split = async (name) => { const { fn, ln } = await hashedContact({ name }); return [fn?.[0], ln?.[0]]; };
  for (const [name, fn, ln] of [['김민수', '민수', '김'], [' 이 준 ', '준', '이'], ['남궁민수', '민수', '남궁'], ['황보관', '관', '황보'], ['독고영재', '영재', '독고'], ['Mary Jane O\'Neil', 'mary jane', 'oneil'], ['Mary', 'mary', undefined]])
    assert.deepEqual(await split(name), [sha(fn), ln && sha(ln)], name);
});
test('what is not clearly a name of a person is not sent as one', async () => {
  for (const name of ['', '히옵', '맛있는집', '이쁜가게', '김', '김민수 대표님', '(주)한빛', '010-1234-5678', 'a@b.kr', 5, null, undefined]) assert.deepEqual(await hashedContact({ name }), {}, String(name));
});
