'use strict';
// Forgot the owner password? Run this on the server. It sets a new one and prints it.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword, generatePassword } = require('./lib/auth');

try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* .env is optional */ }
(async () => {
  const db = new DatabaseSync(path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'navazano.db'));
  db.exec('PRAGMA busy_timeout = 5000');
  const owner = db.prepare("SELECT id, name FROM users WHERE role = 'owner'").get();
  const password = generatePassword();
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(password), owner.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(owner.id);
  db.close();
  console.log(`New owner login\n  Name:     ${owner.name}\n  Password: ${password}`);
})();
