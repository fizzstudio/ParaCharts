// SHA-384 IN JAVASCRIPT (sha384.ts): checked against the standard's test
// vectors (FIPS 180-2, appendix D; NIST's example values) and against the
// built-in crypto.subtle, over every length around the block and padding
// boundaries, where hand-written hashes usually go wrong
import { describe, it, expect } from 'vitest';
import { sha384Bytes } from '../../../../lib/speech/hosted/sha384';

const hex = (bytes: Uint8Array) => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
const text = (s: string) => new TextEncoder().encode(s);
const subtle = async (bytes: Uint8Array) =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-384', bytes)));

describe('SHA-384 in JavaScript', () => {
  it('matches the standard\'s test vectors', () => {
    expect(hex(sha384Bytes(text(''))))
      .toBe('38b060a751ac96384cd9327eb1b1e36a21fdb71114be07434c0cc7bf63f6e1da274edebfe76f65fbd51ad2f14898b95b');
    expect(hex(sha384Bytes(text('abc'))))
      .toBe('cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7');
    expect(hex(sha384Bytes(text('abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmno'
      + 'ijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu'))))
      .toBe('09330c33f71147e83d192fc782cd1b4753111b173b3b05d22fa08086e3b0f712fcc7c71a557e2db966c3e9fa91746039');
    expect(hex(sha384Bytes(new Uint8Array(1_000_000).fill(0x61))))
      .toBe('9d0e1809716474cb086e834e310a4a1ced149e9c00f248527972cec5704c2a5b07b8b3dc38ecc4ebae97ddd87f3d8985');
  });

  it('matches crypto.subtle at every length from 0 to 300 bytes', async () => {
    for (let n = 0; n <= 300; n++) {
      const bytes = new Uint8Array(n);
      crypto.getRandomValues(bytes);
      expect(hex(sha384Bytes(bytes)), `length ${n}`).toBe(await subtle(bytes));
    }
  });

  it('matches crypto.subtle on a few megabytes', async () => {
    const bytes = new Uint8Array(3_000_017);
    for (let i = 0; i < bytes.length; i += 65_536) crypto.getRandomValues(bytes.subarray(i, i + 65_536));
    expect(hex(sha384Bytes(bytes))).toBe(await subtle(bytes));
  });
});
