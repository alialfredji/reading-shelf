import { migrate, pool } from './db.mjs';
await migrate();
console.log('migrations applied');
await pool.end();
