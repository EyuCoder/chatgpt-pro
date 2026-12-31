import { useEffect, useState } from 'react';
import { db, newId, type StoredFile } from './db';

/** A file ready to be saved with a message. */
export interface NewFile {
  id: string;
  name: string;
  mediaType: string;
  data: ArrayBuffer;
}

const MB = 1024 * 1024;
const MAX_PDF = 20 * MB;
const MAX_TEXT = 1 * MB;
/** Larger pictures cost more without helping, since models shrink them anyway. */
const MAX_SIDE = 2048;

export const isImage = (f: { mediaType: string }) => f.mediaType.startsWith('image/');
export const isPdf = (f: { mediaType: string }) => f.mediaType === 'application/pdf';

/** Checks a file and gets it ready. Throws with a message the user can act on. */
export async function prepareFile(file: File): Promise<NewFile> {
  const base = { id: newId(), name: file.name || 'pasted image' };
  if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') return { ...base, ...(await prepareImage(file)) };

  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > MAX_PDF) throw new Error(`${file.name} is over 20 MB. Split it or save a smaller copy.`);
    return { ...base, mediaType: 'application/pdf', data: await file.arrayBuffer() };
  }

  if (file.size > MAX_TEXT) throw new Error(`${file.name} is over 1 MB, which is too long for most models.`);
  const data = await file.arrayBuffer();
  if (!isText(data)) throw new Error(`${file.name} can't be read. Use a picture, PDF or text file. For Word or Excel, save it as PDF or CSV first.`);
  return { ...base, mediaType: 'text/plain', data };
}

export function isText(data: ArrayBuffer): boolean {
  if (new Uint8Array(data).includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(data);
    return true;
  } catch {
    return false;
  }
}

const SENDABLE = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

async function prepareImage(file: File): Promise<Pick<NewFile, 'mediaType' | 'data'>> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`${file.name || 'This picture'} can't be opened here. Save it as JPEG or PNG and try again.`);
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && SENDABLE.includes(file.type) && file.size < 3.5 * MB) {
    bitmap.close();
    return { mediaType: file.type, data: await file.arrayBuffer() };
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  // JPEG has no transparency, so clear areas would turn black.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  if (!blob) throw new Error(`${file.name} couldn't be resized.`);
  return { mediaType: 'image/jpeg', data: await blob.arrayBuffer() };
}

type Place = Pick<StoredFile, 'chatId' | 'turnId' | 'answerId' | 'role'>;

export async function storeFiles(files: NewFile[], place: Place) {
  await db.files.bulkAdd(files.map((f) => ({ id: f.id, name: f.name, mediaType: f.mediaType, size: f.data.byteLength, ...place })));
  await db.blobs.bulkAdd(files.map((f) => ({ id: f.id, data: f.data })));
}

/** Saves something a model made, unless its answer has been deleted meanwhile. */
export async function storeOutput(file: Omit<NewFile, 'id'>, chatId: string, answerId: string) {
  await db.transaction('rw', db.answers, db.files, db.blobs, async () => {
    if (await db.answers.get(answerId)) await storeFiles([{ ...file, id: newId() }], { chatId, answerId, role: 'output' });
  });
}

export async function deleteFiles(ids: string[]) {
  await db.files.bulkDelete(ids);
  await db.blobs.bulkDelete(ids);
}

export async function readFile(id: string): Promise<ArrayBuffer | undefined> {
  return (await db.blobs.get(id))?.data;
}

/** A temporary address for showing or downloading a saved file. */
export function useFileURL(file: { id: string; mediaType: string; data?: ArrayBuffer }) {
  const [url, setUrl] = useState<string>();
  const { id, mediaType, data } = file;
  useEffect(() => {
    let made: string | undefined;
    let gone = false;
    void Promise.resolve(data ?? readFile(id)).then((bytes) => {
      if (gone || !bytes) return;
      made = URL.createObjectURL(new Blob([bytes], { type: mediaType }));
      setUrl(made);
    });
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, mediaType, data]);
  return url;
}
