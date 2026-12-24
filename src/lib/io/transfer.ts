// Transfer links between OpenKitchen3D web and iOS, with no server in between.
//
//   web:  https://openkitchen3d-cloud.web.app/#/import/v1/<payload>
//   iOS:  openkitchen3d://import/v1/<payload>
//
// <payload> = base64url( raw DEFLATE (RFC 1951) of the UTF-8 OpenPlan3D prepared-RoomPlan JSON ).
// Raw DEFLATE is what Apple's Compression framework calls COMPRESSION_ZLIB and what browsers
// call 'deflate-raw', so both sides use their built-in codecs. The fragment never reaches a server.
import type { Project } from '../model/types';
import { toOpenPlan } from './openplan';

export const TRANSFER_VERSION = 'v1';
export const WEB_ORIGIN = 'https://openkitchen3d-cloud.web.app';
export const IOS_SCHEME = 'openkitchen3d';

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const res = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

/** Longest payload accepted, in characters: the limit OpenPlan3D, OpenLandscape3D and OpenCatio3D share. */
export const MAX_PAYLOAD_CHARS = 262144;
/** Most inflated bytes accepted (the iOS app's cap). Raw DEFLATE reaches about 1000:1, so this bounds a crafted link. */
export const MAX_INFLATED_BYTES = 16 * 1024 * 1024;
const TOO_LARGE = 'This link holds more data than a kitchen ever needs, so it was not opened.';

/** Inflates chunk by chunk and stops as soon as the output passes `limit` bytes. */
async function inflate(bytes: Uint8Array, limit: number): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      throw new Error(TOO_LARGE);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.byteLength; }
  return out;
}

export async function encodePayload(json: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(json));
  return toBase64Url(await pipe(bytes, new CompressionStream('deflate-raw')));
}

export async function decodePayload(payload: string, limit = MAX_INFLATED_BYTES): Promise<unknown> {
  const text = payload.trim();
  if (text.length > MAX_PAYLOAD_CHARS) throw new Error(TOO_LARGE);
  let bytes: Uint8Array;
  try {
    bytes = await inflate(fromBase64Url(text), limit);
  } catch (e) {
    if (e instanceof Error && e.message === TOO_LARGE) throw e;
    throw new Error('This link is incomplete or damaged.');
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** OpenPlan3D JSON without the embedded web project: what iOS reads, and small enough for a link. */
export const transferJson = (p: Project) => toOpenPlan(p, { embedWebProject: false });

export async function webImportUrl(p: Project, origin = WEB_ORIGIN): Promise<string> {
  return `${origin}/#/import/${TRANSFER_VERSION}/${await encodePayload(transferJson(p))}`;
}

export async function iosImportUrl(p: Project): Promise<string> {
  return `${IOS_SCHEME}://import/${TRANSFER_VERSION}/${await encodePayload(transferJson(p))}`;
}
