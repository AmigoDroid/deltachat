
import initial from './migrations/001-initial.cjs';
import indexes from './migrations/002-indexes.cjs';
import product from './migrations/003-product.cjs';
const migrations = [initial, indexes, product];
export function migrate(db) {
    db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied INTEGER NOT NULL)');
    for (const migration of migrations) {
        db.exec('BEGIN IMMEDIATE');
        try {
            if (!db.prepare('SELECT id FROM schema_migrations WHERE id=?').get(migration.id)) {
                migration.up(db);
                db.prepare('INSERT INTO schema_migrations VALUES(?,?,?)').run(migration.id, migration.name, Date.now());
            }
            db.exec('COMMIT');
        }
        catch (error) {
            db.exec('ROLLBACK');
            throw error;
        }
    }
}
