import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { MIGRATIONS } from './migrations.js';

interface CommandAuditInput {
  commandName: string;
  userId: string;
  username: string;
  guildId?: string;
  channelId?: string;
  success: boolean;
  latencyMs: number;
  errorCode?: string;
  errorMessage?: string;
  correlationId: string;
}

interface ModerationAuditInput {
  actionName: string;
  userId: string;
  username: string;
  guildId?: string;
  channelId?: string;
  targetUserId?: string;
  targetUsername?: string;
  detailsJson?: string;
}

export interface CommandAuditRecord {
  id: number;
  commandName: string;
  userId: string;
  username: string;
  guildId?: string;
  channelId?: string;
  success: boolean;
  latencyMs: number;
  errorCode?: string;
  errorMessage?: string;
  correlationId: string;
  createdAt: string;
}

export interface ModerationActionRecord {
  id: number;
  actionName: string;
  userId: string;
  username: string;
  guildId?: string;
  channelId?: string;
  targetUserId?: string;
  targetUsername?: string;
  detailsJson?: string;
  createdAt: string;
}

interface SqlCommandAuditRow {
  id: number;
  command_name: string;
  user_id: string;
  username: string;
  guild_id: string | null;
  channel_id: string | null;
  success: number;
  latency_ms: number;
  error_code: string | null;
  error_message: string | null;
  correlation_id: string;
  created_at: string;
}

interface SqlModerationActionRow {
  id: number;
  action_name: string;
  user_id: string;
  username: string;
  guild_id: string | null;
  channel_id: string | null;
  target_user_id: string | null;
  target_username: string | null;
  details_json: string | null;
  created_at: string;
}

function mapCommandAuditRow(row: SqlCommandAuditRow): CommandAuditRecord {
  return {
    id: row.id,
    commandName: row.command_name,
    userId: row.user_id,
    username: row.username,
    guildId: row.guild_id ?? undefined,
    channelId: row.channel_id ?? undefined,
    success: row.success === 1,
    latencyMs: row.latency_ms,
    errorCode: row.error_code ?? undefined,
    errorMessage: row.error_message ?? undefined,
    correlationId: row.correlation_id,
    createdAt: row.created_at,
  };
}

function mapModerationActionRow(row: SqlModerationActionRow): ModerationActionRecord {
  return {
    id: row.id,
    actionName: row.action_name,
    userId: row.user_id,
    username: row.username,
    guildId: row.guild_id ?? undefined,
    channelId: row.channel_id ?? undefined,
    targetUserId: row.target_user_id ?? undefined,
    targetUsername: row.target_username ?? undefined,
    detailsJson: row.details_json ?? undefined,
    createdAt: row.created_at,
  };
}

export class Database {
  private readonly db: DatabaseSync;

  constructor(private readonly filePath: string) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    this.db = new DatabaseSync(filePath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.ensureMigrationTable();
    this.applyMigrations();
  }

  get path(): string {
    return this.filePath;
  }

  commandCount(): number {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM command_audit').get() as { n: number } | undefined;
    return row?.n ?? 0;
  }

  close(): void {
    this.db.close();
  }

  logCommand(input: CommandAuditInput): void {
    const statement = this.db.prepare(`
      INSERT INTO command_audit (
        command_name, user_id, username, guild_id, channel_id,
        success, latency_ms, error_code, error_message, correlation_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    statement.run(
      input.commandName,
      input.userId,
      input.username,
      input.guildId ?? null,
      input.channelId ?? null,
      input.success ? 1 : 0,
      input.latencyMs,
      input.errorCode ?? null,
      input.errorMessage ?? null,
      input.correlationId,
    );
  }

  logModerationAction(input: ModerationAuditInput): number {
    const statement = this.db.prepare(`
      INSERT INTO moderation_actions (
        action_name, user_id, username, guild_id, channel_id,
        target_user_id, target_username, details_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = statement.run(
      input.actionName,
      input.userId,
      input.username,
      input.guildId ?? null,
      input.channelId ?? null,
      input.targetUserId ?? null,
      input.targetUsername ?? null,
      input.detailsJson ?? null,
    );

    return Number(result.lastInsertRowid);
  }

  getRecentCommandAudit(limit: number, userId?: string): CommandAuditRecord[] {
    const normalizedLimit = Math.max(1, Math.min(limit, 25));
    if (userId) {
      const rows = this.db.prepare(`
        SELECT id, command_name, user_id, username, guild_id, channel_id,
               success, latency_ms, error_code, error_message, correlation_id, created_at
        FROM command_audit
        WHERE user_id = ?
        ORDER BY id DESC
        LIMIT ?
      `).all(userId, normalizedLimit) as unknown as SqlCommandAuditRow[];
      return rows.map(mapCommandAuditRow);
    }

    const rows = this.db.prepare(`
      SELECT id, command_name, user_id, username, guild_id, channel_id,
             success, latency_ms, error_code, error_message, correlation_id, created_at
      FROM command_audit
      ORDER BY id DESC
      LIMIT ?
    `).all(normalizedLimit) as unknown as SqlCommandAuditRow[];
    return rows.map(mapCommandAuditRow);
  }

  getRecentModerationActions(limit: number, targetUserId?: string): ModerationActionRecord[] {
    const normalizedLimit = Math.max(1, Math.min(limit, 25));
    if (targetUserId) {
      const rows = this.db.prepare(`
        SELECT id, action_name, user_id, username, guild_id, channel_id,
               target_user_id, target_username, details_json, created_at
        FROM moderation_actions
        WHERE target_user_id = ?
        ORDER BY id DESC
        LIMIT ?
      `).all(targetUserId, normalizedLimit) as unknown as SqlModerationActionRow[];
      return rows.map(mapModerationActionRow);
    }

    const rows = this.db.prepare(`
      SELECT id, action_name, user_id, username, guild_id, channel_id,
             target_user_id, target_username, details_json, created_at
      FROM moderation_actions
      ORDER BY id DESC
      LIMIT ?
    `).all(normalizedLimit) as unknown as SqlModerationActionRow[];
    return rows.map(mapModerationActionRow);
  }

  getModerationActionById(id: number): ModerationActionRecord | null {
    const row = this.db.prepare(`
      SELECT id, action_name, user_id, username, guild_id, channel_id,
             target_user_id, target_username, details_json, created_at
      FROM moderation_actions
      WHERE id = ?
      LIMIT 1
    `).get(id) as SqlModerationActionRow | undefined;

    return row ? mapModerationActionRow(row) : null;
  }


  updateModerationActionDetails(id: number, detailsJson: string): void {
    this.db.prepare(`
      UPDATE moderation_actions
      SET details_json = ?
      WHERE id = ?
    `).run(detailsJson, id);
  }

  createCommunityEvent(input: { guildId: string; creatorId: string; title: string; description: string; startsAt: number; channelId: string }): number {
    const result = this.db.prepare(`
      INSERT INTO community_events (guild_id, creator_id, title, description, starts_at, channel_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(input.guildId, input.creatorId, input.title, input.description, input.startsAt, input.channelId);
    return Number(result.lastInsertRowid);
  }

  listCommunityEvents(guildId: string, now: number): Array<{ id: number; guildId: string; creatorId: string; title: string; description: string; startsAt: number; channelId: string; reminderSent: boolean }> {
    const rows = this.db.prepare(`
      SELECT id, guild_id, creator_id, title, description, starts_at, channel_id, reminder_sent
      FROM community_events WHERE guild_id = ? AND cancelled = 0 AND starts_at > ? ORDER BY starts_at LIMIT 20
    `).all(guildId, now) as Array<{ id: number; guild_id: string; creator_id: string; title: string; description: string; starts_at: number; channel_id: string; reminder_sent: number }>;
    return rows.map((row) => ({ id: row.id, guildId: row.guild_id, creatorId: row.creator_id, title: row.title, description: row.description, startsAt: row.starts_at, channelId: row.channel_id, reminderSent: row.reminder_sent === 1 }));
  }

  addEventRsvp(eventId: number, guildId: string, userId: string): boolean {
    const event = this.db.prepare('SELECT 1 AS present FROM community_events WHERE id = ? AND guild_id = ? AND cancelled = 0').get(eventId, guildId);
    if (!event) return false;
    this.db.prepare('INSERT OR IGNORE INTO community_event_rsvps (event_id, guild_id, user_id) VALUES (?, ?, ?)').run(eventId, guildId, userId);
    return true;
  }

  cancelCommunityEvent(eventId: number, guildId: string, creatorId: string): boolean {
    const result = this.db.prepare('UPDATE community_events SET cancelled = 1 WHERE id = ? AND guild_id = ? AND creator_id = ? AND cancelled = 0').run(eventId, guildId, creatorId);
    return Number(result.changes) > 0;
  }

  getDueCommunityReminders(now: number): Array<{ id: number; guildId: string; creatorId: string; title: string; description: string; startsAt: number; channelId: string; reminderSent: boolean }> {
    const rows = this.db.prepare(`
      SELECT id, guild_id, creator_id, title, description, starts_at, channel_id, reminder_sent
      FROM community_events WHERE cancelled = 0 AND reminder_sent = 0 AND starts_at > ? AND starts_at <= ?
    `).all(now, now + 60 * 60 * 1000) as Array<{ id: number; guild_id: string; creator_id: string; title: string; description: string; starts_at: number; channel_id: string; reminder_sent: number }>;
    return rows.map((row) => ({ id: row.id, guildId: row.guild_id, creatorId: row.creator_id, title: row.title, description: row.description, startsAt: row.starts_at, channelId: row.channel_id, reminderSent: row.reminder_sent === 1 }));
  }

  getEventRsvps(eventId: number, guildId: string): string[] {
    const rows = this.db.prepare('SELECT user_id FROM community_event_rsvps WHERE event_id = ? AND guild_id = ? ORDER BY created_at').all(eventId, guildId) as Array<{ user_id: string }>;
    return rows.map((row) => row.user_id);
  }

  markCommunityReminderSent(eventId: number): void {
    this.db.prepare('UPDATE community_events SET reminder_sent = 1 WHERE id = ?').run(eventId);
  }

  saveSuggestion(input: { guildId: string; userId: string; messageId: string; content: string }): number {
    const result = this.db.prepare('INSERT INTO community_suggestions (guild_id, user_id, message_id, content) VALUES (?, ?, ?, ?)').run(input.guildId, input.userId, input.messageId, input.content);
    return Number(result.lastInsertRowid);
  }

  getFoxPostDate(guildId: string): string | undefined {
    const row = this.db.prepare('SELECT local_date FROM fox_daily_posts WHERE guild_id = ?').get(guildId) as { local_date?: string } | undefined;
    return row?.local_date;
  }

  setFoxPostDate(guildId: string, localDate: string): void {
    this.db.prepare(`
      INSERT INTO fox_daily_posts (guild_id, local_date) VALUES (?, ?)
      ON CONFLICT(guild_id) DO UPDATE SET local_date = excluded.local_date
    `).run(guildId, localDate);
  }

  setModelPreference(userId: string, provider: 'openai' | 'anthropic', model: string): void {
    this.db.prepare(`
      INSERT INTO user_model_preferences (user_id, provider, model, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, provider) DO UPDATE SET
        model = excluded.model,
        updated_at = CURRENT_TIMESTAMP
    `).run(userId, provider, model);
  }

  getModelPreference(userId: string, provider: 'openai' | 'anthropic'): string | undefined {
    const row = this.db.prepare(`
      SELECT model FROM user_model_preferences
      WHERE user_id = ? AND provider = ?
    `).get(userId, provider) as { model?: string } | undefined;
    return row?.model;
  }

  touchAgentSession(sessionId: string, target: string, userId: string, guildId?: string, channelId?: string): void {
    const statement = this.db.prepare(`
      INSERT INTO agent_sessions (
        session_id, target, user_id, guild_id, channel_id, last_used_at
      ) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(session_id) DO UPDATE SET
        target = excluded.target,
        user_id = excluded.user_id,
        guild_id = excluded.guild_id,
        channel_id = excluded.channel_id,
        last_used_at = CURRENT_TIMESTAMP
    `);

    statement.run(
      sessionId,
      target,
      userId,
      guildId ?? null,
      channelId ?? null,
    );
  }

  private ensureMigrationTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
  }

  private applyMigrations(): void {
    for (const migration of MIGRATIONS) {
      const existing = this.db.prepare('SELECT 1 AS present FROM schema_migrations WHERE name = ?').get(migration.name) as { present?: number } | undefined;
      if (existing?.present === 1) {
        continue;
      }

      this.db.exec(migration.sql);
      this.db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(migration.name);
    }
  }
}
