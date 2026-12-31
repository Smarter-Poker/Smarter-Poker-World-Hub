import test from 'node:test';
import assert from 'node:assert/strict';
import * as passes from '../src/content/product/passes.mjs';
import { fakeRes, loadRoute } from './helpers/route-harness.mjs';

const user = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const preview = '01234567890142348901234567890123';
const origin = 'https://fixture.invalid';
const imageUrl = origin + '/storage/v1/object/public/custom-avatars/generated/' + user + '_' + preview + '.png';
const saved = { id: 'owned', image_url: imageUrl, status: 'saved', prompt: 'a fox' };
async function save({ identity = { user: { id:user } }, access = { hasAccess:true, isVip:false },
  data = saved, error = null, body = {} } = {}) {
  const calls = [];
  const handler = await loadRoute('pages/api/avatar/accept.js', {
    // Saving is proven with creation switched on; it is off for players.
    imports: {
      passes: { ...passes, CUSTOM_AVATAR_CREATION_OPEN: true },
      serverAuth: { getServerUserWithFallback: async () => identity },
      supabaseServerClient: { createClient: () => ({
        async rpc(name, args) { calls.push({ name, ...args }); return { data, error }; },
      }) },
      serverFeatureGate: { checkServerFeatureAccess: async (db,id,feature) => {
        assert.equal(id,user); assert.equal(feature,'custom_avatar'); return access;
      } },
    },
    globals: { process: { env: { NEXT_PUBLIC_SUPABASE_URL:origin, SUPABASE_SERVICE_ROLE_KEY:'fixture' } } },
  });
  const res = fakeRes();
  await handler.default({ method:'POST', headers:{ authorization:'Bearer fixture' },
    body:{ userId:'forged', isVip:true, prompt:' a fox ', imageUrl, ...body } },res);
  return { res,calls };
}
test('only an authenticated, entitled owner can accept their actual preview',async () => {
  for (const [options,status] of [
    [{ identity:{} },401], [{ identity:{ status:503 } },503],
    [{ access:{ reason:'not-entitled' } },403], [{ access:{ reason:'pass-unavailable' } },503],
    [{ body:{ imageUrl:imageUrl.replace(user,'other') } },400],
    [{ body:{ imageUrl:imageUrl + '?other' } },400], [{ body:{ prompt:'  ' } },400],
    [{ body:{ prompt:'a'.repeat(501) } },400],
  ]) {
    const { calls,res } = await save(options);
    assert.equal(res.statusCode,status);
    assert.equal(calls.length,0);
    assert.equal(res.body.success,false);
  }
  const { calls,res } = await save();
  assert.deepEqual(calls,[{name:'accept_generated_poker_avatar',p_user_id:user,p_is_vip:false,p_preview_id:preview,p_prompt:'a fox'}]);
  assert.deepEqual(res.body,{success:true,avatar:saved});
});
test('refused, stale, full, missing and mismatched receipts cannot report success',async () => {
  for (const [options,status] of [
    [{error:{code:'42501'}},503], [{data:null},503], [{data:{...saved,image_url:'other'}},503],
    [{data:{status:'full'}},409], [{data:{status:'changed'}},409],
  ]) {
    const { res } = await save(options);
    assert.equal(res.statusCode,status);
    assert.equal(res.body.success,false);
  }
});
