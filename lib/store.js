'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Tiny JSON document store with atomic, debounced writes.
class Store {
  constructor(file) {
    this.file = file;
    this.db = { users: {}, sessions: {}, data: {} };
    try { Object.assign(this.db, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { /* first run */ }
    this.timer = null;
    const flush = () => { try { this.flush(); } catch { /* ignore */ } };
    process.on('exit', flush);
    for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flush(); process.exit(0); });
  }
  save() { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 300); }
  flush() {
    clearTimeout(this.timer);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.db), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
}
const uid = () => crypto.randomBytes(6).toString('hex');
module.exports = { Store, uid };
