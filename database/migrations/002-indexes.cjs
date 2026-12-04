module.exports = { id: 2, name: 'indexes', up(db) {
        db.exec(`
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expiry);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS codes_expiry ON codes(expiry);
CREATE INDEX IF NOT EXISTS statuses_created ON statuses(created);
CREATE INDEX IF NOT EXISTS messages_upload ON messages(upload_id);
CREATE INDEX IF NOT EXISTS statuses_upload ON statuses(upload_id);
CREATE INDEX IF NOT EXISTS users_avatar ON users(avatar);
CREATE INDEX IF NOT EXISTS uploads_created ON uploads(created);
CREATE INDEX IF NOT EXISTS calls_caller_state ON calls(caller,state);
CREATE INDEX IF NOT EXISTS calls_callee_state ON calls(callee,state);
`);
    } };
