module.exports = { id: 3, name: 'product', up(db) {
    db.exec(`
        ALTER TABLE chats ADD COLUMN avatar TEXT REFERENCES uploads(id);
        ALTER TABLE chats ADD COLUMN description TEXT NOT NULL DEFAULT '';
        ALTER TABLE chats ADD COLUMN admins_only INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE chats ADD COLUMN edit_admins_only INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE chats ADD COLUMN disappearing_seconds INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE chats ADD COLUMN pinned_message TEXT;
        ALTER TABLE members ADD COLUMN role TEXT NOT NULL DEFAULT 'member';
        ALTER TABLE members ADD COLUMN joined_seq INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE messages ADD COLUMN expires_at INTEGER;
        UPDATE members SET role='admin' WHERE EXISTS(SELECT 1 FROM chats c WHERE c.id=members.chat_id AND c.kind='group' AND c.owner=members.user_id);
        CREATE TABLE group_invites(chat_id TEXT PRIMARY KEY REFERENCES chats(id),token_hash TEXT NOT NULL UNIQUE,approval INTEGER NOT NULL DEFAULT 1,expiry INTEGER NOT NULL);
        CREATE TABLE group_requests(chat_id TEXT NOT NULL REFERENCES chats(id),user_id TEXT NOT NULL REFERENCES users(id),created INTEGER NOT NULL,PRIMARY KEY(chat_id,user_id));
        CREATE TABLE contacts(owner TEXT NOT NULL REFERENCES users(id),target TEXT NOT NULL REFERENCES users(id),favorite INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(owner,target));
        CREATE TABLE reports(id TEXT PRIMARY KEY,reporter TEXT NOT NULL REFERENCES users(id),target TEXT NOT NULL REFERENCES users(id),message_id TEXT REFERENCES messages(id),reason TEXT NOT NULL,created INTEGER NOT NULL,state TEXT NOT NULL DEFAULT 'pending');
        CREATE INDEX reports_state ON reports(state,created);
        CREATE TABLE hidden_messages(user_id TEXT NOT NULL REFERENCES users(id),message_id TEXT NOT NULL REFERENCES messages(id),PRIMARY KEY(user_id,message_id));
        CREATE TABLE poll_options(message_id TEXT NOT NULL REFERENCES messages(id),idx INTEGER NOT NULL,label TEXT NOT NULL,PRIMARY KEY(message_id,idx));
        CREATE TABLE poll_votes(message_id TEXT NOT NULL,user_id TEXT NOT NULL REFERENCES users(id),option_idx INTEGER NOT NULL,PRIMARY KEY(message_id,user_id),FOREIGN KEY(message_id,option_idx) REFERENCES poll_options(message_id,idx));
        CREATE INDEX poll_votes_option ON poll_votes(message_id,option_idx);
        CREATE INDEX messages_expiry ON messages(expires_at) WHERE expires_at IS NOT NULL;
        CREATE VIRTUAL TABLE message_search USING fts5(body, tokenize='unicode61 remove_diacritics 2');
        INSERT INTO message_search(rowid,body) SELECT seq,body FROM messages WHERE deleted=0 AND body<>'';
        CREATE TRIGGER message_search_insert AFTER INSERT ON messages WHEN new.deleted=0 AND new.body<>'' BEGIN
            INSERT INTO message_search(rowid,body) VALUES(new.seq,new.body);
        END;
        CREATE TRIGGER message_search_update AFTER UPDATE OF body,deleted ON messages BEGIN
            DELETE FROM message_search WHERE rowid=old.seq;
            INSERT INTO message_search(rowid,body) SELECT new.seq,new.body WHERE new.deleted=0 AND new.body<>'';
        END;
        CREATE TRIGGER poll_clear_deleted AFTER UPDATE OF deleted ON messages WHEN new.deleted=1 AND old.deleted=0 BEGIN
            DELETE FROM poll_votes WHERE message_id=new.id;
            DELETE FROM poll_options WHERE message_id=new.id;
        END;
        CREATE TRIGGER message_search_delete AFTER DELETE ON messages BEGIN
            DELETE FROM message_search WHERE rowid=old.seq;
        END;
    `);
} };
