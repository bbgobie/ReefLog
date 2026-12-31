import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DAY_MS = 24 * 60 * 60 * 1000;
const BACKUP_NAME = /^reeflog-\d{8}T\d{9}Z(?:-\d+)?\.sqlite$/;
const CORE_TABLES = new Set(['settings', 'parameters', 'readings']);

const TABLES = [
  'settings',
  'parameters',
  'maintenance_tasks',
  'dosing_products',
  'dosing_channels',
  'readings',
  'maintenance_logs',
  'dosing_logs',
  'livestock',
  'livestock_notes',
  'photos',
];
const DELETE_ORDER = [
  'photos',
  'livestock_notes',
  'readings',
  'maintenance_logs',
  'dosing_logs',
  'parameters',
  'maintenance_tasks',
  'dosing_channels',
  'dosing_products',
  'livestock',
  'settings',
];

function readConfig(settings) {
  return {
    backup_interval_days: Number(settings.backup_interval_days || 1),
    backup_retention_days: Number(settings.backup_retention_days || 14),
  };
}

function quoteSqlString(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

export function createBackupManager(store, { backupDirectory } = {}) {
  const temporaryDirectory = store.dbPath === ':memory:' && !backupDirectory
    ? fs.mkdtempSync(path.join(os.tmpdir(), 'reeflog-backups-'))
    : null;
  const resolvedBackupDirectory = path.resolve(
    backupDirectory || temporaryDirectory || path.join(path.dirname(store.dbPath), 'backups')
  );
  fs.mkdirSync(resolvedBackupDirectory, { recursive: true });

  const settings = store.getSettings();
  const missingSettings = {};
  if (settings.backup_interval_days === undefined) missingSettings.backup_interval_days = 1;
  if (settings.backup_retention_days === undefined) missingSettings.backup_retention_days = 14;
  if (Object.keys(missingSettings).length) store.updateSettings(missingSettings);

  function getBackupPath(filename) {
    if (!BACKUP_NAME.test(filename)) return null;
    const backupPath = path.join(resolvedBackupDirectory, filename);
    try {
      return fs.lstatSync(backupPath).isFile() ? backupPath : null;
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  }

  function listBackups() {
    return fs.readdirSync(resolvedBackupDirectory)
      .filter((filename) => BACKUP_NAME.test(filename))
      .map((filename) => {
        const stat = fs.lstatSync(path.join(resolvedBackupDirectory, filename));
        return stat.isFile()
          ? {
              filename,
              created_at: stat.mtime.toISOString(),
              size_bytes: stat.size,
            }
          : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  function removeExpiredBackups(now = Date.now()) {
    const retentionMs = readConfig(store.getSettings()).backup_retention_days * DAY_MS;
    let removed = 0;
    for (const backup of listBackups()) {
      const backupPath = path.join(resolvedBackupDirectory, backup.filename);
      if (now - new Date(backup.created_at).getTime() > retentionMs) {
        fs.unlinkSync(backupPath);
        removed += 1;
      }
    }
    return removed;
  }

  function createBackup() {
    const now = new Date();
    const stamp = now.toISOString().replace(/[-:]/g, '').replace('.', '');
    const baseName = `reeflog-${stamp}.sqlite`;
    let filename = baseName;
    let suffix = 1;
    while (fs.existsSync(path.join(resolvedBackupDirectory, filename))) {
      filename = baseName.replace('.sqlite', `-${suffix}.sqlite`);
      suffix += 1;
    }

    const backupPath = path.join(resolvedBackupDirectory, filename);
    try {
      store.db.exec(`VACUUM INTO ${quoteSqlString(backupPath)}`);
    } catch (err) {
      fs.rmSync(backupPath, { force: true });
      throw err;
    }
    const stat = fs.statSync(backupPath);
    removeExpiredBackups(now.getTime());
    return {
      filename,
      created_at: stat.mtime.toISOString(),
      size_bytes: stat.size,
    };
  }

  function restoreBackup(filename) {
    const backupPath = getBackupPath(filename);
    if (!backupPath) return false;

    const db = store.db;
    db.prepare('ATTACH DATABASE ? AS restore_source').run(backupPath);
    let inTransaction = false;
    try {
      const integrity = db.prepare('PRAGMA restore_source.integrity_check').all();
      if (integrity.length !== 1 || integrity[0].integrity_check !== 'ok') {
        throw new Error('Backup failed SQLite integrity check');
      }
      if (db.prepare('PRAGMA restore_source.foreign_key_check').all().length) {
        throw new Error('Backup contains invalid foreign key references');
      }

      const sourceTables = new Set(
        db
          .prepare("SELECT name FROM restore_source.sqlite_master WHERE type = 'table'")
          .all()
          .map((row) => row.name)
      );

      const copyPlan = [];
      for (const table of TABLES) {
        const targetInfo = db.prepare(`PRAGMA main.table_info(${table})`).all();
        if (!targetInfo.length) {
          throw new Error(`Target schema missing table: ${table}`);
        }
        if (!sourceTables.has(table)) {
          if (CORE_TABLES.has(table)) {
            throw new Error(`Backup schema is incompatible for table: ${table}`);
          }
          continue;
        }
        const sourceNames = new Set(
          db.prepare(`PRAGMA restore_source.table_info(${table})`).all().map((row) => row.name)
        );
        const commonColumns = targetInfo
          .filter((col) => sourceNames.has(col.name))
          .map((col) => col.name);
        if (!commonColumns.length) {
          throw new Error(`Backup schema is incompatible for table: ${table}`);
        }
        const missingRequired = targetInfo.filter(
          (col) => !sourceNames.has(col.name) && col.notnull === 1 && col.dflt_value === null
        );
        if (missingRequired.length) {
          throw new Error(`Backup schema is incompatible for table: ${table}`);
        }
        copyPlan.push({ table, commonColumns });
      }

      db.exec('BEGIN IMMEDIATE');
      inTransaction = true;
      for (const table of DELETE_ORDER) {
        db.exec(`DELETE FROM main.${table}`);
      }
      for (const { table, commonColumns } of copyPlan) {
        const columnList = commonColumns.map((column) => `"${column}"`).join(', ');
        db.exec(
          `INSERT INTO main.${table} (${columnList}) SELECT ${columnList} FROM restore_source.${table}`
        );
      }
      db.exec('DELETE FROM main.sqlite_sequence');
      if (sourceTables.has('sqlite_sequence')) {
        db.exec(
          'INSERT INTO main.sqlite_sequence (name, seq) SELECT name, seq FROM restore_source.sqlite_sequence'
        );
      }
      if (db.prepare('PRAGMA main.foreign_key_check').all().length) {
        throw new Error('Restored data contains invalid foreign key references');
      }
      db.exec('COMMIT');
      inTransaction = false;
      return true;
    } catch (err) {
      if (inTransaction) db.exec('ROLLBACK');
      throw err;
    } finally {
      db.exec('DETACH DATABASE restore_source');
    }
  }

  function getStatus() {
    const backups = listBackups();
    return {
      settings: readConfig(store.getSettings()),
      backups,
      last_backup_at: backups[0]?.created_at || null,
    };
  }

  function runScheduledBackup() {
    const config = readConfig(store.getSettings());
    const latest = listBackups()[0];
    if (!latest || Date.now() - new Date(latest.created_at).getTime() >= config.backup_interval_days * DAY_MS) {
      createBackup();
    } else {
      removeExpiredBackups();
    }
  }

  const timer = setInterval(() => {
    try {
      runScheduledBackup();
    } catch (err) {
      console.error('Scheduled ReefLog backup failed:', err);
    }
  }, 60 * 1000);
  timer.unref();
  try {
    runScheduledBackup();
  } catch (err) {
    console.error('Initial ReefLog backup failed:', err);
  }

  return {
    getStatus,
    listBackups,
    getBackupPath,
    createBackup,
    restoreBackup,
    close() {
      clearInterval(timer);
      if (temporaryDirectory) fs.rmSync(temporaryDirectory, { recursive: true, force: true });
    },
  };
}
