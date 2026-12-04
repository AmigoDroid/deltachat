import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { root } from '../config/env.mjs';
let count = 0;
function check(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (['data', 'node_modules', '.git'].includes(entry.name)) continue;
        const file = join(dir, entry.name);
        if (entry.isDirectory()) check(file);
        else if (entry.isFile() && /\.(mjs|cjs|js)$/.test(entry.name)) {
            const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' });
            if (result.status !== 0) process.exit(result.status || 1);
            count++;
        }
    }
}
check(root);
console.log(`${count} arquivos JavaScript verificados.`);
