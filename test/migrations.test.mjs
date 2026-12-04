import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from '../database/migrate.mjs';
import initial from '../database/migrations/001-initial.cjs';

test('banco novo: tabelas de negócio, migrations idempotentes e índices', () => {
    const db = new DatabaseSync(':memory:');
    try {
        migrate(db);
        migrate(db);
        const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(x => x.name);
        for (const name of ['users','messages','hidden_messages','poll_options','poll_votes','message_search']) assert.ok(tables.includes(name));
        assert.deepEqual(db.prepare('SELECT id FROM schema_migrations ORDER BY id').all().map(x => x.id), [1, 2, 3]);
        assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name='sessions_expiry'").get());
    } finally { db.close(); }
});

test('atualização da estrutura Build 01 preserva usuários, sessões e mensagens em disco', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dc-migrate-'));
    const file = join(dir, 'chat.sqlite');
    let db = new DatabaseSync(file);
    try {
        // O DDL inicial é o mesmo DDL IF NOT EXISTS usado no server.mjs da Build 01.
        initial.up(db);
        db.exec("INSERT INTO users(id,username,email,password,verified,name,created) VALUES('a','alice','a@example.com','hash',1,'Alice',1),('b','bruno','b@example.com','hash',1,'Bruno',1);");
        db.exec("INSERT INTO sessions VALUES('session-hash','a',9999999999999); INSERT INTO chats VALUES('c','direct',NULL,1,'a','a:b'); INSERT INTO members(chat_id,user_id) VALUES('c','a'),('c','b'); INSERT INTO messages(id,chat_id,sender,kind,body,created,client_id) VALUES('m','c','a','text','mensagem antiga',1,'client-m');");
        db.close();
        db = new DatabaseSync(file);
        migrate(db);
        db.close();
        db = new DatabaseSync(file);
        migrate(db);
        assert.equal(db.prepare('SELECT count(*) n FROM users').get().n, 2);
        assert.equal(db.prepare('SELECT body FROM messages WHERE id=?').get('m').body, 'mensagem antiga');
        assert.equal(db.prepare('SELECT user_id FROM sessions WHERE hash=?').get('session-hash').user_id, 'a');
        assert.equal(db.prepare('SELECT count(*) n FROM schema_migrations').get().n, 3);
        assert.equal(db.prepare("SELECT count(*) n FROM message_search WHERE message_search MATCH 'antiga'").get().n,1);
        assert.equal(db.prepare("SELECT joined_seq FROM members WHERE chat_id='c' AND user_id='b'").get().joined_seq,0);
        assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});
