import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(__dirname, 'backups');
const RETENTION_COUNT = Math.max(1, Number(process.env.BACKUP_RETENTION_COUNT) || 7);

export function runDatabaseBackup() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const targetPath = path.join(BACKUP_DIR, `dkmarket-${stamp}.db`);
  const escaped = targetPath.replace(/'/g, "''");

  db.exec(`VACUUM INTO '${escaped}';`);

  const files = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith('dkmarket-') && f.endsWith('.db'))
    .sort()
    .reverse();

  const removed = [];
  for (const oldFile of files.slice(RETENTION_COUNT)) {
    fs.unlinkSync(path.join(BACKUP_DIR, oldFile));
    removed.push(oldFile);
  }

  return {
    backupPath: targetPath,
    sizeBytes: fs.statSync(targetPath).size,
    retainedCount: Math.min(files.length, RETENTION_COUNT),
    removed,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = runDatabaseBackup();
  console.log('DK Market DB backup completed:', result);
}
