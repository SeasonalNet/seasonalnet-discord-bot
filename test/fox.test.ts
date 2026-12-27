import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { Database } from '../src/storage/database.js';
import { fetchFoxImage, getLocalDateTime } from '../src/modules/fox/index.js';

test('persists the last local fox-post date per guild', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seasonal-fox-test-'));
  const database = new Database(path.join(directory, 'bot.db'));
  try {
    assert.equal(database.getFoxPostDate('guild-1'), undefined);
    database.setFoxPostDate('guild-1', '2026-12-27');
    assert.equal(database.getFoxPostDate('guild-1'), '2026-12-27');
    database.setFoxPostDate('guild-1', '2026-12-28');
    assert.equal(database.getFoxPostDate('guild-1'), '2026-12-28');
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('formats the scheduled time in the configured timezone', () => {
  const local = getLocalDateTime(new Date('2026-12-27T17:05:00.000Z'), 'America/Los_Angeles');
  assert.deepEqual(local, { date: '2026-12-27', time: '09:05' });
});

test('reads a secure fox image URL from the public API', async () => {
  const fox = await fetchFoxImage(async () => new Response(JSON.stringify({
    image: 'https://images.example/fox.jpg',
    link: 'https://randomfox.ca/?i=1',
  }), { status: 200, headers: { 'content-type': 'application/json' } }));
  assert.deepEqual(fox, {
    image: 'https://images.example/fox.jpg',
    link: 'https://randomfox.ca/?i=1',
  });
});

test('rejects insecure image URLs from the public API', async () => {
  await assert.rejects(
    fetchFoxImage(async () => new Response(JSON.stringify({ image: 'http://images.example/fox.jpg' }), { status: 200 })),
    /non-HTTPS image URL/,
  );
});

test('rejects malformed fox API payloads', async () => {
  await assert.rejects(
    fetchFoxImage(async () => new Response(JSON.stringify({ image: 23 }), { status: 200 })),
    /did not include an image URL/,
  );
});
