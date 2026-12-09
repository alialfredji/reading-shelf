import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertPublicUrl, guessKind } from '../server/fetcher.mjs';
import { cleanTag, cleanKind, slugId, estimateMinutes } from '../server/db.mjs';

test('refuses private and odd addresses', async () => {
  for (const u of ['http://127.0.0.1/', 'http://10.0.0.5/x', 'http://192.168.1.1/', 'http://169.254.169.254/latest', 'http://[::1]/', 'file:///etc/passwd', 'http://user:pw@example.com/', 'http://100.100.1.1/'])
    await assert.rejects(assertPublicUrl(u), u);
});

test('guesses kinds from links', () => {
  assert.equal(guessKind('https://www.youtube.com/watch?v=x'), 'video');
  assert.equal(guessKind('https://open.spotify.com/episode/1'), 'podcast');
  assert.equal(guessKind('https://x.com/paper.pdf'), 'research');
  assert.equal(guessKind('https://a.substack.com/p/b'), 'article');
});

test('cleans tags, kinds and ids', () => {
  assert.equal(cleanTag('  #Deep Work '), 'deep-work');
  assert.equal(cleanTag('<script>'), 'script');
  assert.equal(cleanKind(''), 'article');
  assert.equal(cleanKind('Thread!'), 'thread');
  assert.match(slugId('Hello, World!'), /^hello-world-[0-9a-f]{4}$/);
  assert.equal(estimateMinutes('word '.repeat(460)), 2);
});
