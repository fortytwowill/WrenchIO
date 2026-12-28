/** Which uploaded images may go into a PDF. pdfkit decodes a PNG in this process, into memory and in one go. */
import { promisify } from "node:util";
import { inflate } from "node:zlib";

const inflated = promisify(inflate);

const MAX_IMAGE_BYTES = 20_000_000;
/** Of one document. */
const MAX_TOTAL_BYTES = 100_000_000;
/** Pixel data of one PNG: 25 megapixels of 8-bit RGBA. */
const MAX_DECODED_BYTES = 100_000_000;
/** Of one document. */
const MAX_TOTAL_DECODED_BYTES = 200_000_000;
/** pdfkit makes a mask of a byte per pixel for transparency, also when 8 pixels are packed in one byte. */
const MAX_PIXELS = 25_000_000;
/** Of one document. */
const MAX_TOTAL_PIXELS = 50_000_000;

const PNG_SIGNATURE = "89504e470d0a1a0a";
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** The pixels and decoded size of a PNG by its header, and its compressed pixel data; null when it is malformed. */
function readPng(bytes: Buffer): { pixels: number; decoded: number; data: Buffer } | null {
  let pixels = 0;
  let decoded = 0;
  const data: Buffer[] = [];
  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString("latin1", at + 4, at + 8);
    const body = bytes.subarray(at + 8, at + 8 + length);
    // The header comes first and once: pdfkit would believe the last one.
    if ((type === "IHDR") !== (at === 8)) return null;
    if (type === "IHDR") {
      if (length !== 13 || body.length !== 13) return null;
      const width = body.readUInt32BE(0);
      const height = body.readUInt32BE(4);
      pixels = width * height;
      const rowBits = width * body[8]! * (CHANNELS[body[9]!] ?? NaN);
      decoded = height * (Math.ceil(rowBits / 8) + 1);
      if (!(decoded > 0)) return null;
    } else if (type === "IDAT") data.push(body);
    else if (type === "IEND") return { pixels, decoded, data: Buffer.concat(data) };
    at += length + 12;
  }
  return null;
}

export type EmbedImage = (source: ArrayBuffer | Buffer) => Promise<string | null>;

/**
 * For one document: turns the bytes of a PNG or JPEG into the data URL to embed. Null for any other
 * format, and for an image that is too large, malformed or over what the document may still hold.
 */
export function pdfImages(): EmbedImage {
  let bytesLeft = MAX_TOTAL_BYTES;
  let decodedLeft = MAX_TOTAL_DECODED_BYTES;
  let pixelsLeft = MAX_TOTAL_PIXELS;
  return async (source) => {
    const bytes = Buffer.isBuffer(source) ? source : Buffer.from(source);
    if (bytes.length > Math.min(MAX_IMAGE_BYTES, bytesLeft)) return null;
    // A JPEG is copied into the PDF as it is.
    const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
    if (!jpeg) {
      const png = bytes.toString("hex", 0, 8) === PNG_SIGNATURE ? readPng(bytes) : null;
      if (!png || png.decoded > Math.min(MAX_DECODED_BYTES, decodedLeft)) return null;
      if (png.pixels > Math.min(MAX_PIXELS, pixelsLeft)) return null;
      // Interlacing adds less than this to the pixel data; anything beyond is not what the header promised.
      const maxOutputLength = png.decoded * 2 + 1024;
      if (!(await inflated(png.data, { maxOutputLength }).then(() => true, () => false))) return null;
      decodedLeft -= png.decoded;
      pixelsLeft -= png.pixels;
    }
    bytesLeft -= bytes.length;
    return `data:image/${jpeg ? "jpeg" : "png"};base64,${bytes.toString("base64")}`;
  };
}
