'use strict';
// Runs the dashboard as a program on one computer. Only this computer can open it.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createServer } = require('../server');

const PORT = Number(process.env.PORT) || 3737;
const URL = `http://localhost:${PORT}`;
const windows = process.platform === 'win32', mac = process.platform === 'darwin';
// Outside the program folder, so a newer version of the program keeps the data.
const dataDir = process.env.DATA_DIR || (windows ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'Navazano')
  : mac ? path.join(os.homedir(), 'Library', 'Application Support', 'Navazano') : path.join(os.homedir(), '.navazano'));

function run(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'ignore', detached: true });
    child.on('error', () => resolve(false));
    child.on('spawn', () => { child.unref(); if (!mac) resolve(true); });
    child.on('exit', (code) => resolve(code === 0));
  });
}

// Opens a window without browser buttons when Edge or Chrome is installed, else a normal browser tab.
async function openWindow() {
  if (process.env.NO_WINDOW) return;
  if (windows) {
    for (const base of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]) {
      for (const exe of ['Microsoft\\Edge\\Application\\msedge.exe', 'Google\\Chrome\\Application\\chrome.exe']) {
        if (base && fs.existsSync(path.join(base, exe)) && await run(path.join(base, exe), ['--app=' + URL])) return;
      }
    }
    await run('explorer.exe', [URL]);
  } else if (mac) {
    if (!(await run('open', ['-na', 'Google Chrome', '--args', '--app=' + URL]))) await run('open', [URL]);
  } else await run('xdg-open', [URL]);
}

async function alreadyRunning() {
  try {
    const page = await (await fetch(URL, { signal: AbortSignal.timeout(2000) })).text();
    return page.includes('<title>navazano.cz</title>');
  } catch { return false; }
}

(async () => {
  if (await alreadyRunning()) return openWindow();
  const { server, newOwner } = await createServer({ dataDir });
  const loginFile = path.join(dataDir, 'OWNER-LOGIN.txt');
  if (newOwner) {
    fs.writeFileSync(loginFile, `navazano.cz\r\n\r\nName: ${newOwner.name}\r\nPassword: ${newOwner.password}\r\n\r\nChange the password in the dashboard, then delete this file.\r\n`, { mode: 0o600 });
  }
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Another program uses port ${PORT}. Close it and try again.` : e.message);
    process.exit(1);
  });
  server.listen(PORT, '127.0.0.1', async () => {
    console.log('\n  NAVAZANO.CZ is running.\n  Keep this window open. Close it to stop the program.\n');
    console.log(`  Address:  ${URL}\n  Data:     ${dataDir}\n`);
    if (newOwner) console.log(`  YOUR LOGIN\n  Name:     ${newOwner.name}\n  Password: ${newOwner.password}\n  (also saved in ${loginFile})\n`);
    await openWindow();
  });
})().catch((e) => { console.error('Could not start:', e.message); process.exit(1); });
