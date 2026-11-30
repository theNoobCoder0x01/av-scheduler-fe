import { open, Database } from "sqlite";
import sqlite3 from "sqlite3";
import fs from "fs";
import path from "path";
import { APP_CONFIG_DIR } from "./settings";

let connection: Promise<Database> | null = null;

/** Publish a connection only after schema initialization, including under concurrent requests. */
async function connectDB(): Promise<Database> {
  if (!connection) {
    connection = (async () => {
      await fs.promises.mkdir(APP_CONFIG_DIR, { recursive: true });
      const db = await open({ filename: path.join(APP_CONFIG_DIR, "db.sqlite"), driver: sqlite3.Database });
      try {
        await db.exec(`
          PRAGMA busy_timeout = 5000;
          CREATE TABLE IF NOT EXISTS scheduled_actions (
            id INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT, event_name TEXT,
            action_type TEXT NOT NULL, time TEXT NOT NULL, date TEXT, is_daily INTEGER,
            timezone TEXT, is_active INTEGER DEFAULT 1, retry_count INTEGER DEFAULT 0,
            max_retries INTEGER DEFAULT 3, last_run INTEGER, next_run INTEGER,
            created_at INTEGER DEFAULT (strftime('%s', 'now')),
            updated_at INTEGER DEFAULT (strftime('%s', 'now'))
          );
          CREATE TABLE IF NOT EXISTS calendar_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT, summary TEXT, start INTEGER, end INTEGER,
            description TEXT, location TEXT, uid TEXT, raw_string TEXT,
            created_at INTEGER DEFAULT (strftime('%s', 'now')),
            updated_at INTEGER DEFAULT (strftime('%s', 'now'))
          );
        `);
        return db;
      } catch (error) { await db.close(); throw error; }
    })().catch(error => { connection = null; throw error; });
  }
  return connection;
}

export async function query(sql: string, params: unknown[] = []) {
  return (await connectDB()).all(sql, params);
}

export async function execute(sql: string, params: unknown[] = []) {
  return (await connectDB()).run(sql, params);
}

export async function initializeDB(): Promise<void> { await connectDB(); }
export default connectDB;
