import { db } from '../database/connection.mjs';
console.table(db.prepare('SELECT id,name,applied FROM schema_migrations ORDER BY id').all());
db.close();
