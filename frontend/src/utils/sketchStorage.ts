import type { SelfDifficulty } from '../types';

export interface SketchRecord {
  id: string;
  profile_code: string;
  attempt_id?: string | null;
  question_id?: string | null;
  question_title: string;
  category: string;
  exam_tag: string;
  time_spent_seconds: number;
  self_difficulty: SelfDifficulty;
  notes: string;
  created_at: string;
  mime_type: string;
  width: number;
  height: number;
  size_bytes: number;
  full_blob: Blob;
  thumb_blob: Blob;
}

export interface SerializedSketchBackupItem {
  id: string;
  profile_code: string;
  attempt_id?: string | null;
  question_id?: string | null;
  question_title: string;
  category: string;
  exam_tag: string;
  time_spent_seconds: number;
  self_difficulty: SelfDifficulty;
  notes: string;
  created_at: string;
  mime_type: string;
  width: number;
  height: number;
  size_bytes: number;
  full_data_url: string;
  thumb_data_url: string;
}

const DB_NAME = 'dat_sketchbook_v1';
const DB_VERSION = 1;
const STORE_NAME = 'sketches';

function openSketchDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('by_profile', 'profile_code', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open sketchbook database.'));
  });
}

function loadImageElement(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode uploaded image.'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas encoding failed.'));
      },
      mime,
      quality
    );
  });
}

function drawResizedCanvas(img: HTMLImageElement, maxEdge: number): { canvas: HTMLCanvasElement; w: number; h: number } {
  const srcW = img.naturalWidth || img.width || 1200;
  const srcH = img.naturalHeight || img.height || 900;
  const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { canvas, w, h };
}

export async function compressSketchImage(file: File): Promise<{
  fullBlob: Blob;
  thumbBlob: Blob;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}> {
  const img = await loadImageElement(file);
  const { canvas: fullCanvas, w, h } = drawResizedCanvas(img, 1200);
  const { canvas: thumbCanvas } = drawResizedCanvas(img, 360);

  let mime = 'image/webp';
  let fullBlob: Blob;
  try {
    fullBlob = await canvasToBlob(fullCanvas, mime, 0.78);
    if (!fullBlob.type.includes('webp')) {
      mime = 'image/jpeg';
      fullBlob = await canvasToBlob(fullCanvas, mime, 0.8);
    }
  } catch {
    mime = 'image/jpeg';
    fullBlob = await canvasToBlob(fullCanvas, mime, 0.8);
  }

  // Keep compressed sketch well under ~120 KB if particularly detailed
  if (fullBlob.size > 125_000) {
    fullBlob = await canvasToBlob(fullCanvas, mime, 0.64);
  }

  const thumbBlob = await canvasToBlob(thumbCanvas, mime, 0.72);
  return {
    fullBlob,
    thumbBlob,
    mimeType: fullBlob.type || mime,
    width: w,
    height: h,
    sizeBytes: fullBlob.size,
  };
}

export async function saveSketchToIndexedDB(
  file: File,
  meta: {
    profile_code: string;
    attempt_id?: string | null;
    question_id?: string | null;
    question_title: string;
    category: string;
    exam_tag?: string;
    time_spent_seconds?: number;
    self_difficulty?: SelfDifficulty;
    notes?: string;
  }
): Promise<SketchRecord> {
  const compressed = await compressSketchImage(file);
  const record: SketchRecord = {
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `sk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    profile_code: meta.profile_code,
    attempt_id: meta.attempt_id || null,
    question_id: meta.question_id || null,
    question_title: meta.question_title,
    category: meta.category,
    exam_tag: meta.exam_tag || '',
    time_spent_seconds: Math.max(0, Math.round(meta.time_spent_seconds || 0)),
    self_difficulty: meta.self_difficulty || 'Medium',
    notes: meta.notes || '',
    created_at: new Date().toISOString(),
    mime_type: compressed.mimeType,
    width: compressed.width,
    height: compressed.height,
    size_bytes: compressed.sizeBytes,
    full_blob: compressed.fullBlob,
    thumb_blob: compressed.thumbBlob,
  };

  const db = await openSketchDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to write sketch.'));
  });
  return record;
}

export async function listSketchesForProfile(profileCode: string): Promise<SketchRecord[]> {
  const db = await openSketchDb();
  const rows = await new Promise<SketchRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const idx = tx.objectStore(STORE_NAME).index('by_profile');
    const req = idx.getAll(IDBKeyRange.only(profileCode));
    req.onsuccess = () => resolve((req.result as SketchRecord[]) || []);
    req.onerror = () => reject(req.error || new Error('Failed to read sketches.'));
  });
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function deleteSketchById(id: string): Promise<void> {
  const db = await openSketchDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete sketch.'));
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read blob.'));
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const m = String(dataUrl || '').match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) {
    throw new Error('Invalid or unsupported image data URL in backup.');
  }
  const mime = `image/${m[1].toLowerCase() === 'jpg' ? 'jpeg' : m[1].toLowerCase()}`;
  const b64 = m[2].replace(/\s+/g, '');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function exportSketchbookBackup(profileCode: string): Promise<number> {
  const items = await listSketchesForProfile(profileCode);
  const serialized: SerializedSketchBackupItem[] = [];
  for (const it of items) {
    serialized.push({
      id: it.id,
      profile_code: it.profile_code,
      attempt_id: it.attempt_id,
      question_id: it.question_id,
      question_title: it.question_title,
      category: it.category,
      exam_tag: it.exam_tag,
      time_spent_seconds: it.time_spent_seconds,
      self_difficulty: it.self_difficulty,
      notes: it.notes,
      created_at: it.created_at,
      mime_type: it.mime_type,
      width: it.width,
      height: it.height,
      size_bytes: it.size_bytes,
      full_data_url: await blobToDataUrl(it.full_blob),
      thumb_data_url: await blobToDataUrl(it.thumb_blob),
    });
  }
  const bundle = {
    version: 1,
    profile_code: profileCode,
    exported_at: new Date().toISOString(),
    sketches: serialized,
  };
  const blob = new Blob([JSON.stringify(bundle)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sketchbook_${profileCode.toLowerCase()}_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  return serialized.length;
}

export async function importSketchbookBackup(file: File, profileCode: string): Promise<number> {
  const text = await file.text();
  const parsed = JSON.parse(text) as { sketches?: SerializedSketchBackupItem[] };
  const list = Array.isArray(parsed?.sketches) ? parsed.sketches : [];
  if (list.length === 0) return 0;

  const db = await openSketchDb();
  let count = 0;
  for (const raw of list) {
    if (!raw?.full_data_url || !raw?.id) continue;
    const fullBlob = await dataUrlToBlob(raw.full_data_url);
    const thumbBlob = raw.thumb_data_url ? await dataUrlToBlob(raw.thumb_data_url) : fullBlob;
    const record: SketchRecord = {
      id: raw.id,
      profile_code: profileCode,
      attempt_id: raw.attempt_id || null,
      question_id: raw.question_id || null,
      question_title: raw.question_title || 'Imported Sketch',
      category: raw.category || 'Drawing',
      exam_tag: raw.exam_tag || '',
      time_spent_seconds: Number(raw.time_spent_seconds || 0),
      self_difficulty: raw.self_difficulty || 'Medium',
      notes: raw.notes || '',
      created_at: raw.created_at || new Date().toISOString(),
      mime_type: raw.mime_type || fullBlob.type || 'image/webp',
      width: Number(raw.width || 1200),
      height: Number(raw.height || 900),
      size_bytes: fullBlob.size,
      full_blob: fullBlob,
      thumb_blob: thumbBlob,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to import sketch.'));
    });
    count += 1;
  }
  return count;
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
