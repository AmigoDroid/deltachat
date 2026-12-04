module.exports = { id: 1, name: "initial", up(db) {
        db.exec(`
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE, email TEXT UNIQUE COLLATE NOCASE, password TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL, bio TEXT DEFAULT '', avatar TEXT, last_seen INTEGER DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS codes(user_id TEXT, purpose TEXT, hash TEXT, expiry INTEGER, attempts INTEGER DEFAULT 0, PRIMARY KEY(user_id,purpose));
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expiry INTEGER);
CREATE TABLE IF NOT EXISTS chats(id TEXT PRIMARY KEY,kind TEXT NOT NULL,title TEXT,created INTEGER NOT NULL,owner TEXT,direct_key TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS members(chat_id TEXT REFERENCES chats(id),user_id TEXT REFERENCES users(id),read_seq INTEGER DEFAULT 0,delivered_seq INTEGER DEFAULT 0,PRIMARY KEY(chat_id,user_id));
CREATE TABLE IF NOT EXISTS uploads(id TEXT PRIMARY KEY,owner TEXT REFERENCES users(id),mime TEXT,size INTEGER,name TEXT,created INTEGER);
CREATE TABLE IF NOT EXISTS messages(seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE,chat_id TEXT REFERENCES chats(id),sender TEXT REFERENCES users(id),kind TEXT,body TEXT,upload_id TEXT REFERENCES uploads(id),reply_to TEXT,created INTEGER,edited INTEGER,deleted INTEGER DEFAULT 0,client_id TEXT,UNIQUE(sender,client_id));
CREATE INDEX IF NOT EXISTS messages_chat ON messages(chat_id,seq); CREATE INDEX IF NOT EXISTS members_user ON members(user_id);
CREATE TABLE IF NOT EXISTS reactions(message_id TEXT REFERENCES messages(id),user_id TEXT REFERENCES users(id),emoji TEXT,PRIMARY KEY(message_id,user_id));
CREATE TABLE IF NOT EXISTS blocks(owner TEXT,target TEXT,PRIMARY KEY(owner,target));
CREATE TABLE IF NOT EXISTS statuses(id TEXT PRIMARY KEY,owner TEXT REFERENCES users(id),body TEXT,upload_id TEXT REFERENCES uploads(id),created INTEGER);
CREATE TABLE IF NOT EXISTS stars(user_id TEXT,message_id TEXT,PRIMARY KEY(user_id,message_id));
CREATE TABLE IF NOT EXISTS prefs(user_id TEXT,chat_id TEXT,archived INTEGER DEFAULT 0,muted INTEGER DEFAULT 0,pinned INTEGER DEFAULT 0,PRIMARY KEY(user_id,chat_id));
CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY,caller TEXT,callee TEXT,kind TEXT,state TEXT,created INTEGER,ended INTEGER);
`);
    } };
