function scalar(s, i) {
  const cp = s.codePointAt(i);
  return cp >= 0xd800 && cp <= 0xdfff ? 0xfffd : cp;
}
function encodeScalar(cp, out, at) {
  if (cp < 0x80) {
    out[at] = cp;
    return 1;
  }
  if (cp < 0x800) {
    out[at] = 0xc0 | (cp >> 6);
    out[at + 1] = 0x80 | (cp & 63);
    return 2;
  }
  if (cp < 0x10000) {
    out[at] = 0xe0 | (cp >> 12);
    out[at + 1] = 0x80 | ((cp >> 6) & 63);
    out[at + 2] = 0x80 | (cp & 63);
    return 3;
  }
  out[at] = 0xf0 | (cp >> 18);
  out[at + 1] = 0x80 | ((cp >> 12) & 63);
  out[at + 2] = 0x80 | ((cp >> 6) & 63);
  out[at + 3] = 0x80 | (cp & 63);
  return 4;
}
export class LocalTextEncoder {
  get encoding() {
    return 'utf-8';
  }
  encode(input = '') {
    const s = String(input);
    let size = 0;
    for (let i = 0; i < s.length;) {
      const cp = scalar(s, i), n = cp > 0xffff ? 2 : 1;
      size += cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
      i += n;
    }
    const out = new Uint8Array(size);
    this.encodeInto(s, out);
    return out;
  }
  encodeInto(input, dest) {
    if (!(dest instanceof Uint8Array)) throw new TypeError('Expected Uint8Array');
    const s = String(input);
    let read = 0, written = 0;
    while (read < s.length) {
      const cp = scalar(s, read), n = cp > 0xffff ? 2 : 1,
            size = cp < 128 ? 1 :
          cp < 2048         ? 2 :
          cp < 65536        ? 3 :
                              4;
      if (written + size > dest.length) break;
      written += encodeScalar(cp, dest, written);
      read += n;
    }
    return {read, written};
  }
}
export class LocalTextDecoder {
  constructor(label = 'utf-8', options = {}) {
    const normalized = String(label).trim().toLowerCase();
    if (!['utf-8', 'utf8', 'unicode-1-1-utf-8'].includes(normalized))
      throw new RangeError('Unsupported encoding');
    this.fatal = !!options.fatal;
    this.ignoreBOM = !!options.ignoreBOM;
  }
  get encoding() {
    return 'utf-8';
  }
  decode(input, options = {}) {
    if (options.stream) throw new TypeError('Streaming is unsupported');
    let bytes;
    if (input === undefined)
      bytes = new Uint8Array();
    else if (input instanceof ArrayBuffer)
      bytes = new Uint8Array(input);
    else if (ArrayBuffer.isView(input))
      bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    else
      throw new TypeError('Expected buffer');
    let out = '', first = true;
    const put = cp => {
      if (first) {
        first = false;
        if (cp === 0xfeff && !this.ignoreBOM) return;
      }
      out += String.fromCodePoint(cp);
    };
    const bad = () => {
      if (this.fatal) throw new TypeError('Invalid UTF-8');
      put(0xfffd);
    };
    for (let i = 0; i < bytes.length;) {
      const a = bytes[i];
      if (a < 0x80) {
        put(a);
        i++;
        continue;
      }
      let length, min, cp;
      if (a >= 0xc2 && a <= 0xdf) {
        length = 2;
        min = 0x80;
        cp = a & 31;
      } else if (a >= 0xe0 && a <= 0xef) {
        length = 3;
        min = 0x800;
        cp = a & 15;
      } else if (a >= 0xf0 && a <= 0xf4) {
        length = 4;
        min = 0x10000;
        cp = a & 7;
      } else {
        bad();
        i++;
        continue;
      }
      let n = 1;
      for (; n < length && i + n < bytes.length; n++) {
        const b = bytes[i + n];
        if ((b & 0xc0) !== 0x80 ||
            (n === 1 &&
             ((a === 0xe0 && b < 0xa0) || (a === 0xed && b > 0x9f) || (a === 0xf0 && b < 0x90) ||
              (a === 0xf4 && b > 0x8f))))
          break;
        cp = (cp << 6) | (b & 63);
      }
      if (n < length) {
        bad();
        i += n;
        continue;
      }
      if (cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
        bad();
        i += n;
        continue;
      }
      put(cp);
      i += n;
    }
    return out;
  }
}
