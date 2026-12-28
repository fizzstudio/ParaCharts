// SHA-384 IN JAVASCRIPT: for checking the voice runtime on a page where the
// browser's own cryptography (crypto.subtle) isn't available. Browsers offer
// it only on secure pages (HTTPS, or localhost); a site still on plain HTTP,
// as some school and company intranets are, can opt in to the downloaded
// voices there (allowInsecureHttp), and the runtime is then checked with
// this instead, so only the genuine runtime ever runs. Used only then:
// crypto.subtle, where it exists, is always preferred (runtime_integrity.ts).
//
// The standard algorithm (FIPS 180-4, SHA-512 truncated to 384 bits, with
// SHA-384's own starting values). JavaScript has no fast 64-bit integers, so
// each 64-bit word is kept as two 32-bit halves: `h` (high) and `l` (low).
// A hash, not encryption: nothing secret is handled, so the usual worries
// about hand-written cryptography (timing, key handling) don't apply. Tested
// against the standard's test vectors and against crypto.subtle
// (sha384.test.ts).

// The 80 round constants, as [high, low] halves of each 64-bit word
const K = new Int32Array([
  0x428a2f98, 0xd728ae22, 0x71374491, 0x23ef65cd, 0xb5c0fbcf, 0xec4d3b2f, 0xe9b5dba5, 0x8189dbbc,
  0x3956c25b, 0xf348b538, 0x59f111f1, 0xb605d019, 0x923f82a4, 0xaf194f9b, 0xab1c5ed5, 0xda6d8118,
  0xd807aa98, 0xa3030242, 0x12835b01, 0x45706fbe, 0x243185be, 0x4ee4b28c, 0x550c7dc3, 0xd5ffb4e2,
  0x72be5d74, 0xf27b896f, 0x80deb1fe, 0x3b1696b1, 0x9bdc06a7, 0x25c71235, 0xc19bf174, 0xcf692694,
  0xe49b69c1, 0x9ef14ad2, 0xefbe4786, 0x384f25e3, 0x0fc19dc6, 0x8b8cd5b5, 0x240ca1cc, 0x77ac9c65,
  0x2de92c6f, 0x592b0275, 0x4a7484aa, 0x6ea6e483, 0x5cb0a9dc, 0xbd41fbd4, 0x76f988da, 0x831153b5,
  0x983e5152, 0xee66dfab, 0xa831c66d, 0x2db43210, 0xb00327c8, 0x98fb213f, 0xbf597fc7, 0xbeef0ee4,
  0xc6e00bf3, 0x3da88fc2, 0xd5a79147, 0x930aa725, 0x06ca6351, 0xe003826f, 0x14292967, 0x0a0e6e70,
  0x27b70a85, 0x46d22ffc, 0x2e1b2138, 0x5c26c926, 0x4d2c6dfc, 0x5ac42aed, 0x53380d13, 0x9d95b3df,
  0x650a7354, 0x8baf63de, 0x766a0abb, 0x3c77b2a8, 0x81c2c92e, 0x47edaee6, 0x92722c85, 0x1482353b,
  0xa2bfe8a1, 0x4cf10364, 0xa81a664b, 0xbc423001, 0xc24b8b70, 0xd0f89791, 0xc76c51a3, 0x0654be30,
  0xd192e819, 0xd6ef5218, 0xd6990624, 0x5565a910, 0xf40e3585, 0x5771202a, 0x106aa070, 0x32bbd1b8,
  0x19a4c116, 0xb8d2d0c8, 0x1e376c08, 0x5141ab53, 0x2748774c, 0xdf8eeb99, 0x34b0bcb5, 0xe19b48a8,
  0x391c0cb3, 0xc5c95a63, 0x4ed8aa4a, 0xe3418acb, 0x5b9cca4f, 0x7763e373, 0x682e6ff3, 0xd6b2b8a3,
  0x748f82ee, 0x5defb2fc, 0x78a5636f, 0x43172f60, 0x84c87814, 0xa1f0ab72, 0x8cc70208, 0x1a6439ec,
  0x90befffa, 0x23631e28, 0xa4506ceb, 0xde82bde9, 0xbef9a3f7, 0xb2c67915, 0xc67178f2, 0xe372532b,
  0xca273ece, 0xea26619c, 0xd186b8c7, 0x21c0c207, 0xeada7dd6, 0xcde0eb1e, 0xf57d4f7f, 0xee6ed178,
  0x06f067aa, 0x72176fba, 0x0a637dc5, 0xa2c898a6, 0x113f9804, 0xbef90dae, 0x1b710b35, 0x131c471b,
  0x28db77f5, 0x23047d84, 0x32caab7b, 0x40c72493, 0x3c9ebe0a, 0x15c9bebc, 0x431d67c4, 0x9c100d4c,
  0x4cc5d4be, 0xcb3e42b6, 0x597f299c, 0xfc657e2a, 0x5fcb6fab, 0x3ad6faec, 0x6c44198c, 0x4a475817,
]);

// SHA-384's starting values, as [high, low] halves
const INITIAL = [
  0xcbbb9d5d, 0xc1059ed8, 0x629a292a, 0x367cd507, 0x9159015a, 0x3070dd17, 0x152fecd8, 0xf70e5939,
  0x67332667, 0xffc00b31, 0x8eb44a87, 0x68581511, 0xdb0c2e0d, 0x64f98fa7, 0x47b5481d, 0xbefa4fa4,
];

const TWO_32 = 0x100000000;

/** The SHA-384 of `message`: 48 bytes */
export function sha384Bytes(message: Uint8Array): Uint8Array {
  // Padding: a 1 bit, zeros, then the length in bits as a 128-bit number,
  // to a whole number of 128-byte blocks
  const length = message.length;
  const total = Math.ceil((length + 17) / 128) * 128;
  const padded = new Uint8Array(total);
  padded.set(message);
  padded[length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(total - 8, Math.floor(length / 0x20000000));  // length * 8, high 32 bits
  view.setUint32(total - 4, (length * 8) >>> 0);                // low 32 bits

  const H = Int32Array.from(INITIAL);
  const W = new Int32Array(160);
  for (let block = 0; block < total; block += 128) {
    for (let i = 0; i < 32; i++) W[i] = view.getInt32(block + i * 4);
    for (let t = 16; t < 80; t++) {
      // σ1(W[t-2]) = rotr 19 ^ rotr 61 ^ shr 6
      let h = W[(t - 2) * 2], l = W[(t - 2) * 2 + 1];
      const s1h = ((h >>> 19) | (l << 13)) ^ ((l >>> 29) | (h << 3)) ^ (h >>> 6);
      const s1l = ((l >>> 19) | (h << 13)) ^ ((h >>> 29) | (l << 3)) ^ ((l >>> 6) | (h << 26));
      // σ0(W[t-15]) = rotr 1 ^ rotr 8 ^ shr 7
      h = W[(t - 15) * 2]; l = W[(t - 15) * 2 + 1];
      const s0h = ((h >>> 1) | (l << 31)) ^ ((h >>> 8) | (l << 24)) ^ (h >>> 7);
      const s0l = ((l >>> 1) | (h << 31)) ^ ((l >>> 8) | (h << 24)) ^ ((l >>> 7) | (h << 25));
      // W[t] = σ1 + W[t-7] + σ0 + W[t-16], mod 2^64
      const lo = (s1l >>> 0) + (W[(t - 7) * 2 + 1] >>> 0) + (s0l >>> 0) + (W[(t - 16) * 2 + 1] >>> 0);
      W[t * 2] = s1h + W[(t - 7) * 2] + s0h + W[(t - 16) * 2] + Math.floor(lo / TWO_32);
      W[t * 2 + 1] = lo;
    }

    let ah = H[0], al = H[1], bh = H[2], bl = H[3], ch = H[4], cl = H[5], dh = H[6], dl = H[7];
    let eh = H[8], el = H[9], fh = H[10], fl = H[11], gh = H[12], gl = H[13], hh = H[14], hl = H[15];
    for (let t = 0; t < 80; t++) {
      // Σ1(e) = rotr 14 ^ rotr 18 ^ rotr 41
      const S1h = ((eh >>> 14) | (el << 18)) ^ ((eh >>> 18) | (el << 14)) ^ ((el >>> 9) | (eh << 23));
      const S1l = ((el >>> 14) | (eh << 18)) ^ ((el >>> 18) | (eh << 14)) ^ ((eh >>> 9) | (el << 23));
      // Ch(e, f, g)
      const chh = (eh & fh) ^ (~eh & gh);
      const chl = (el & fl) ^ (~el & gl);
      // T1 = h + Σ1 + Ch + K[t] + W[t]
      const t1l = (hl >>> 0) + (S1l >>> 0) + (chl >>> 0) + (K[t * 2 + 1] >>> 0) + (W[t * 2 + 1] >>> 0);
      const t1h = (hh + S1h + chh + K[t * 2] + W[t * 2] + Math.floor(t1l / TWO_32)) | 0;
      // Σ0(a) = rotr 28 ^ rotr 34 ^ rotr 39
      const S0h = ((ah >>> 28) | (al << 4)) ^ ((al >>> 2) | (ah << 30)) ^ ((al >>> 7) | (ah << 25));
      const S0l = ((al >>> 28) | (ah << 4)) ^ ((ah >>> 2) | (al << 30)) ^ ((ah >>> 7) | (al << 25));
      // Maj(a, b, c)
      const mjh = (ah & bh) ^ (ah & ch) ^ (bh & ch);
      const mjl = (al & bl) ^ (al & cl) ^ (bl & cl);
      // T2 = Σ0 + Maj
      const t2l = (S0l >>> 0) + (mjl >>> 0);
      const t2h = (S0h + mjh + Math.floor(t2l / TWO_32)) | 0;

      hh = gh; hl = gl; gh = fh; gl = fl; fh = eh; fl = el;
      // e = d + T1
      let lo = (dl >>> 0) + (t1l >>> 0);
      eh = (dh + t1h + Math.floor(lo / TWO_32)) | 0; el = lo | 0;
      dh = ch; dl = cl; ch = bh; cl = bl; bh = ah; bl = al;
      // a = T1 + T2
      lo = (t1l >>> 0) + (t2l >>> 0);
      ah = (t1h + t2h + Math.floor(lo / TWO_32)) | 0; al = lo | 0;
    }

    // Add this block's result to the running hash
    const add = (i: number, xh: number, xl: number) => {
      const lo = (H[i + 1] >>> 0) + (xl >>> 0);
      H[i] = H[i] + xh + Math.floor(lo / TWO_32);
      H[i + 1] = lo;
    };
    add(0, ah, al); add(2, bh, bl); add(4, ch, cl); add(6, dh, dl);
    add(8, eh, el); add(10, fh, fl); add(12, gh, gl); add(14, hh, hl);
  }

  // The first 6 of the 8 words: 384 bits
  const out = new Uint8Array(48);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 12; i++) outView.setInt32(i * 4, H[i]);
  return out;
}
