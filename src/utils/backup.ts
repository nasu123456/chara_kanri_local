import JSZip from 'jszip';
import { db, ensureInitialData } from '../db';
import type { StoredImage } from '../types/schema';

export const BACKUP_FORMAT = 'chara-world-manager-backup';
export const BACKUP_VERSION = 1;

export type RestoreMode = 'replace' | 'merge';

export interface SerializedImageMeta {
  id: string;
  mimeType: string;
  blobPath: string;
  thumbPath: string | null;
  thumbMimeType: string;
  [key: string]: unknown;
}

export interface BackupPayload {
  format: string;
  version: number;
  exportedAt: string;
  counts: Record<string, number>;
  tables: Record<string, unknown[]>;
  images: SerializedImageMeta[];
}

export interface BackupPreview {
  fileName: string;
  fileSizeBytes: number;
  exportedAt: string;
  version: number;
  counts: Record<string, number>;
  unknownTables: string[];
  totalRecords: number;
}

type ProgressCallback = (percent: number, message: string) => void;

function extFromMime(mimeType: string): string {
  const m = mimeType.toLowerCase();
  if (m.includes('webp')) return 'webp';
  if (m.includes('png')) return 'png';
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  if (m.includes('gif')) return 'gif';
  return 'bin';
}

function buildBackupFileName(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const mo = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const h = pad(date.getHours());
  const mi = pad(date.getMinutes());
  return `chara-world-backup-${y}-${mo}-${d}-${h}${mi}.zip`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parsePayload(rawText: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('data.json の解析に失敗しました（JSON形式が不正です）。');
  }

  if (!isPlainObject(parsed)) {
    throw new Error('バックアップ形式が不正です。');
  }
  if (parsed.format !== BACKUP_FORMAT) {
    throw new Error('このZIPはこのアプリのバックアップファイルではありません。');
  }
  if (!isPlainObject(parsed.tables)) {
    throw new Error('バックアップ内のテーブルデータが見つかりません。');
  }
  if (!Array.isArray(parsed.images)) {
    throw new Error('バックアップ内の画像メタデータが見つかりません。');
  }

  const tables: Record<string, unknown[]> = {};
  for (const [name, rows] of Object.entries(parsed.tables)) {
    if (!Array.isArray(rows)) {
      throw new Error(`テーブル「${name}」のデータ形式が不正です。`);
    }
    tables[name] = rows;
  }

  const counts: Record<string, number> = {};
  if (isPlainObject(parsed.counts)) {
    for (const [k, v] of Object.entries(parsed.counts)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        counts[k] = v;
      }
    }
  }
  for (const [name, rows] of Object.entries(tables)) {
    if (name !== 'images') counts[name] = rows.length;
  }
  counts.images = parsed.images.length;

  return {
    format: BACKUP_FORMAT,
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    exportedAt:
      typeof parsed.exportedAt === 'string'
        ? parsed.exportedAt
        : new Date().toISOString(),
    counts,
    tables,
    images: parsed.images as SerializedImageMeta[],
  };
}

export async function exportBackupZip(
  onProgress?: ProgressCallback
): Promise<{ blob: Blob; fileName: string; counts: Record<string, number> }> {
  onProgress?.(5, 'データベースを読み込んでいます...');

  const tableNames = db.tables.map((t) => t.name);
  const tablesData: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  let imageRows: StoredImage[] = [];

  await db.transaction('r', db.tables, async () => {
    for (const table of db.tables) {
      if (table.name === 'images') {
        imageRows = (await table.toArray()) as StoredImage[];
        counts.images = imageRows.length;
      } else {
        const rows = await table.toArray();
        tablesData[table.name] = rows;
        counts[table.name] = rows.length;
      }
    }
  });

  onProgress?.(15, 'ZIPファイルを組み立てています...');

  const zip = new JSZip();
  const imageMetas: SerializedImageMeta[] = [];

  for (const row of imageRows) {
    if (!(row.blob instanceof Blob)) {
      throw new Error(`画像ID「${row.id}」のデータが破損しています。`);
    }

    const mimeType = row.mimeType || row.blob.type || 'image/webp';
    const blobPath = `images/${row.id}.${extFromMime(mimeType)}`;
    zip.file(blobPath, row.blob, { compression: 'STORE' });

    let thumbPath: string | null = null;
    let thumbMimeType = mimeType;
    if (row.thumbnailBlob instanceof Blob) {
      thumbMimeType = row.thumbnailBlob.type || mimeType;
      thumbPath = `thumbs/${row.id}.${extFromMime(thumbMimeType)}`;
      zip.file(thumbPath, row.thumbnailBlob, { compression: 'STORE' });
    }

    const metaCopy: Record<string, unknown> = {
      ...(row as unknown as Record<string, unknown>),
    };
    delete metaCopy.blob;
    delete metaCopy.thumbnailBlob;
    metaCopy.mimeType = mimeType;
    metaCopy.blobPath = blobPath;
    metaCopy.thumbPath = thumbPath;
    metaCopy.thumbMimeType = thumbMimeType;
    imageMetas.push(metaCopy as SerializedImageMeta);
  }

  const now = new Date();
  const payload: BackupPayload = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    counts,
    tables: tablesData,
    images: imageMetas,
  };

  zip.file('data.json', JSON.stringify(payload, null, 2), {
    compression: 'DEFLATE',
  });

  // 互換確認用メモ
  zip.file(
    'README.txt',
    [
      '創作キャラ管理アプリ バックアップファイル',
      `出力日時: ${now.toLocaleString('ja-JP')}`,
      `テーブル一覧: ${tableNames.join(', ')}`,
      `画像枚数: ${imageMetas.length} 枚`,
      '',
      'このZIPをそのままアプリの「設定 → バックアップから復元」で読み込んでください。',
    ].join('\n'),
    { compression: 'DEFLATE' }
  );

  const blob = await zip.generateAsync({ type: 'blob' }, (meta) => {
    const pct = 15 + Math.round(meta.percent * 0.82);
    onProgress?.(pct, `ZIPを生成中... (${Math.round(meta.percent)}%)`);
  });

  onProgress?.(100, '出力が完了しました。');
  return {
    blob,
    fileName: buildBackupFileName(now),
    counts,
  };
}

export async function inspectBackupZip(file: File): Promise<BackupPreview> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error('ZIPファイルとして開けませんでした。ファイルが破損していないか確認してください。');
  }

  const dataEntry = zip.file('data.json');
  if (!dataEntry) {
    throw new Error('ZIP内に data.json が見つかりません。');
  }

  const rawText = await dataEntry.async('text');
  const payload = parsePayload(rawText);

  const knownTableNames = new Set(db.tables.map((t) => t.name));
  const unknownTables = Object.keys(payload.tables).filter(
    (name) => name !== 'images' && !knownTableNames.has(name)
  );

  let totalRecords = payload.images.length;
  for (const [name, rows] of Object.entries(payload.tables)) {
    if (name !== 'images') totalRecords += rows.length;
  }

  return {
    fileName: file.name,
    fileSizeBytes: file.size,
    exportedAt: payload.exportedAt,
    version: payload.version,
    counts: payload.counts,
    unknownTables,
    totalRecords,
  };
}

export async function restoreBackupZip(
  file: File,
  mode: RestoreMode,
  onProgress?: ProgressCallback
): Promise<Record<string, number>> {
  onProgress?.(5, 'バックアップを読み込んでいます...');

  const zip = await JSZip.loadAsync(file);
  const dataEntry = zip.file('data.json');
  if (!dataEntry) {
    throw new Error('ZIP内に data.json が見つかりません。');
  }

  const rawText = await dataEntry.async('text');
  const payload = parsePayload(rawText);

  // IndexedDBトランザクション外で全画像Blobを事前展開する（TransactionInactiveError防止）
  const restoredImages: StoredImage[] = [];
  const totalImgs = payload.images.length;
  for (let i = 0; i < totalImgs; i += 1) {
    const meta = payload.images[i];
    if (!meta || typeof meta.blobPath !== 'string') {
      throw new Error('画像メタデータのパス情報が不正です。');
    }

    const blobEntry = zip.file(meta.blobPath);
    if (!blobEntry) {
      throw new Error(`画像ファイルが見つかりません: ${meta.blobPath}`);
    }
    const mainBuf = await blobEntry.async('arraybuffer');
    const mainMime =
      typeof meta.mimeType === 'string' && meta.mimeType
        ? meta.mimeType
        : 'image/webp';
    const blob = new Blob([mainBuf], { type: mainMime });

    let thumbnailBlob: Blob = blob;
    if (typeof meta.thumbPath === 'string' && meta.thumbPath) {
      const thumbEntry = zip.file(meta.thumbPath);
      if (thumbEntry) {
        const thumbBuf = await thumbEntry.async('arraybuffer');
        const thumbMime =
          typeof meta.thumbMimeType === 'string' && meta.thumbMimeType
            ? meta.thumbMimeType
            : mainMime;
        thumbnailBlob = new Blob([thumbBuf], { type: thumbMime });
      }
    }

    const recordObj: Record<string, unknown> = { ...meta };
    delete recordObj.blobPath;
    delete recordObj.thumbPath;
    delete recordObj.thumbMimeType;
    recordObj.blob = blob;
    recordObj.thumbnailBlob = thumbnailBlob;
    restoredImages.push(recordObj as unknown as StoredImage);

    if (totalImgs > 0) {
      const pct = 10 + Math.round(((i + 1) / totalImgs) * 65);
      onProgress?.(pct, `画像を展開中... (${i + 1} / ${totalImgs})`);
    }
  }

  onProgress?.(80, 'データベースに書き込んでいます...');

  const tableMap = new Map(db.tables.map((t) => [t.name, t]));
  const writtenCounts: Record<string, number> = {};

  await db.transaction('rw', db.tables, async () => {
    if (mode === 'replace') {
      for (const table of db.tables) {
        await table.clear();
      }
    }

    for (const [name, rows] of Object.entries(payload.tables)) {
      if (name === 'images') continue;
      const table = tableMap.get(name);
      if (!table) continue;
      if (rows.length > 0) {
        await table.bulkPut(rows);
      }
      writtenCounts[name] = rows.length;
    }

    const imagesTable = tableMap.get('images');
    if (imagesTable) {
      if (restoredImages.length > 0) {
        await imagesTable.bulkPut(restoredImages);
      }
      writtenCounts.images = restoredImages.length;
    }
  });

  onProgress?.(100, '復元が完了しました。');
  return writtenCounts;
}

export async function resetAllDatabaseData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) {
      await table.clear();
    }
  });
  await ensureInitialData();
}
