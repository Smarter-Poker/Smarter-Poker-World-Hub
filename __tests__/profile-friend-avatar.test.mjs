import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transpileModule, JsxEmit, ScriptTarget } from 'typescript';

test('Friend portraits stay square and recover once per unavailable image', () => {
  const page = readFileSync('pages/hub/user/[username].js', 'utf8');
  const component = page.slice(page.indexOf('function ProfileAvatarImage'), page.indexOf('function Avatar('));
  const friend = page.slice(page.indexOf('function FriendAvatar('), page.indexOf('function FriendAvatar(') + 800);
  assert.match(friend, /<ProfileAvatarImage/);
  assert.match(friend, /aspectRatio: '1 \/ 1'/);
  const { outputText } = transpileModule(component, {
    compilerOptions: { jsx: JsxEmit.React, target: ScriptTarget.ES2022 },
  });
  let failed = null;
  const render = new Function('React', 'useState', outputText + '\nreturn ProfileAvatarImage;')(
    { createElement: (tag, props) => ({ tag, ...props }) },
    () => [failed, (value) => { failed = value; }]
  );
  const src = 'https://lh3.googleusercontent.com/example';
  const photo = render({ src });
  assert.equal(photo.tag, 'img');
  assert.equal(photo.src, src);
  assert.equal(photo.referrerPolicy, 'no-referrer');
  photo.onError();
  assert.equal(render({ src }).src, '/default-avatar.png');
  assert.equal(render({ src }).onError, undefined);
  assert.equal(render({ src: '/updated.png' }).src, '/updated.png');
  assert.equal(render({}).src, '/default-avatar.png');
});
