// The images a human pastes on the board: kept outside git under .selfwind/attachments/<id>/, checked before they are written.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve, extname } from 'node:path';
import { readRepos, sameRepo } from './repos.ts';

export const IMAGE_TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGES = 5;

export interface Image { type: string; bytes: Buffer }

const ID = /^[a-z0-9][a-z0-9.-]*$/;
const PREFIX = /^(goal|idea|reply-\d+)$/;
const NAME = /^(goal|idea|reply-\d+)-[1-5]\.(png|jpg|webp)$/;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const MAX_CHARS = 4 * Math.ceil(MAX_IMAGE_BYTES / 3);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const TEXT = 'text/plain; charset=utf-8';
const TYPE_OF_EXT: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);

export function attachmentsDir(root: string, id: string): string {
  if (!ID.test(id)) throw new Error(`invalid plan id: ${id}`);
  return resolve(root, '.selfwind', 'attachments', id);
}

function matches(type: string, b: Buffer): boolean {
  if (b.length === 0) return false;
  if (type === 'image/png') return b.length >= 8 && b.subarray(0, 8).equals(PNG);
  if (type === 'image/jpeg') return b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  return b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP';
}

// Checks the images field of a request; the first reason is thrown and never names the data.
export function readImages(value: unknown): Image[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_IMAGES) throw new Error(`images must be a list of at most ${MAX_IMAGES} images`);
  return value.map((item: unknown, i: number): Image => {
    const n = i + 1;
    if (!isRec(item) || Object.keys(item).sort().join(',') !== 'data,type' || typeof item.data !== 'string') {
      throw new Error(`image ${n} must hold exactly type and data`);
    }
    if (typeof item.type !== 'string' || !Object.hasOwn(IMAGE_TYPES, item.type)) throw new Error(`image ${n} is not png, jpeg or webp`);
    const data = item.data;
    if (data.length > MAX_CHARS) throw new Error(`image ${n} is larger than 5 MB`);
    if (!BASE64.test(data) || data.length % 4 !== 0) throw new Error(`image ${n} is not base64`);
    const bytes = Buffer.from(data, 'base64');
    if (bytes.length > MAX_IMAGE_BYTES) throw new Error(`image ${n} is larger than 5 MB`);
    if (!matches(item.type, bytes)) throw new Error(`image ${n} does not match its type`);
    return { type: item.type, bytes };
  });
}

// The folder of an id, made with its own .gitignore (a `*`) so git never sees an image.
function folderOf(root: string, id: string): string {
  const dir = attachmentsDir(root, id);
  const base = join(root, '.selfwind', 'attachments');
  mkdirSync(base, { recursive: true });
  const ignore = join(base, '.gitignore');
  if (!existsSync(ignore)) writeFileSync(ignore, '*\n');
  mkdirSync(dir, { recursive: true });
  return dir;
}

// Writes each item as <prefix>-<n>.<ext> with wx; on a failure it removes what this call wrote.
function writeAll(dir: string, prefix: string, items: Array<{ ext: string; bytes: Buffer }>): string[] {
  const written: string[] = [];
  try {
    items.forEach((item, i) => {
      const file = join(dir, `${prefix}-${i + 1}.${item.ext}`);
      writeFileSync(file, item.bytes, { flag: 'wx' });
      written.push(file);
    });
  } catch (e) {
    for (const f of written) rmSync(f, { force: true });
    throw e;
  }
  return written;
}

export function saveImages(root: string, id: string, prefix: string, images: Image[]): string[] {
  if (!PREFIX.test(prefix)) throw new Error(`invalid image prefix: ${prefix}`);
  const dir = folderOf(root, id);
  return writeAll(dir, prefix, images.map((img) => ({ ext: IMAGE_TYPES[img.type] as string, bytes: img.bytes })));
}

// Copies image files from given paths (for example a goal's images into its plan folder).
export function copyImages(root: string, id: string, prefix: string, from: string[]): string[] {
  if (!PREFIX.test(prefix)) throw new Error(`invalid image prefix: ${prefix}`);
  const items = from.map((src) => ({ ext: extname(src).slice(1), bytes: readFileSync(src) }));
  return writeAll(folderOf(root, id), prefix, items);
}

// The names of the image files of an id, sorted.
export function listImages(root: string, id: string): string[] {
  const dir = attachmentsDir(root, id);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => NAME.test(n)).sort();
}

// The text of a reply or goal with one Image line per path under it.
export function withImages(text: string, paths: string[]): string {
  const t = text.trim();
  const lines = paths.map((p) => `Image: ${p}`);
  if (lines.length === 0) return t;
  if (t === '') return lines.join('\n');
  return [t, '', ...lines].join('\n');
}

// GET /attachment: the bytes and type of one listed image of a plan.
export async function boardAttachment(
  home: string, repo: string | null, id: string | null, name: string | null,
): Promise<{ status: number; type: string; body: Buffer | string }> {
  const fail = (status: number, reason: string) => ({ status, type: TEXT, body: reason });
  if (repo === null || id === null || name === null) return fail(400, 'the request names repo, id and name');
  if (!ID.test(id)) return fail(400, `invalid plan id: ${id}`);
  if (!NAME.test(name)) return fail(400, 'not an image name');
  let repos;
  try {
    repos = readRepos(home);
  } catch (e) {
    return fail(404, `cannot read the repo list: ${(e as Error).message}`);
  }
  const listed = repos.find((r) => sameRepo(r.path, repo));
  if (listed === undefined) return fail(404, `not on the repo list: ${repo}`);
  const file = join(attachmentsDir(listed.path, id), name);
  if (!existsSync(file)) return fail(404, 'no such image');
  return { status: 200, type: TYPE_OF_EXT[extname(name).slice(1)] as string, body: readFileSync(file) };
}
