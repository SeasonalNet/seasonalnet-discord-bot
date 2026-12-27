import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { Database } from '../src/storage/database.js';

test('stores community events, RSVP state, reminders, cancellations, and suggestions', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seasonal-community-test-'));
  const database = new Database(path.join(directory, 'bot.db'));
  try {
    const startsAt = Date.now() + 30 * 60 * 1000;
    const eventId = database.createCommunityEvent({
      guildId: 'guild-1', creatorId: 'user-1', title: 'Community chat', description: 'Bring questions', startsAt, channelId: 'channel-1',
    });
    assert.equal(database.listCommunityEvents('guild-1', Date.now())[0]?.id, eventId);
    assert.equal(database.addEventRsvp(eventId, 'guild-1', 'user-2'), true);
    assert.deepEqual(database.getEventRsvps(eventId, 'guild-1'), ['user-2']);
    assert.equal(database.getDueCommunityReminders(Date.now())[0]?.id, eventId);
    database.markCommunityReminderSent(eventId);
    assert.deepEqual(database.getDueCommunityReminders(Date.now()), []);
    assert.equal(database.cancelCommunityEvent(eventId, 'guild-1', 'user-1'), true);
    assert.deepEqual(database.listCommunityEvents('guild-1', Date.now()), []);
    const suggestionId = database.saveSuggestion({ guildId: 'guild-1', userId: 'user-2', messageId: 'message-1', content: 'Add a book club' });
    assert.ok(suggestionId > 0);
  } finally {
    database.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
