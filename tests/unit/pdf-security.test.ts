import { describe, it, expect } from 'vitest';
import {
  compress,
  encrypt,
  isEncrypted,
  unlock,
  validatePassword,
} from '../../src/lib/pdf/pdfSecurityService';
import { PdfPasswordError, PdfParseError } from '../../src/lib/pdf/types';
import {
  createSimplePdf,
  createFakePdfBytes,
  createLargePdf,
  pageCountOf,
} from '../utils/pdfFixtures';

/** Parse the /P permission integer out of the (plaintext) /Encrypt dict. */
function permissionBits(bytes: Uint8Array): number {
  let latin = '';
  const CHUNK = 8192;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    latin += String.fromCharCode(...slice);
  }
  const match = latin.match(/\/P\s+(-?\d+)/);
  expect(match, '/P entry present in the encryption dictionary').not.toBeNull();
  return Number.parseInt(match![1]!, 10);
}

/**
 * The spec's password/encryption combinatorial matrix, executed against the
 * real qpdf WASM engine: wrong → correct password recovery, encryption with
 * permissions, unicode/empty password edge cases, and compression presets.
 */
describe('isEncrypted', () => {
  it('reports plain documents as unencrypted', async () => {
    expect(await isEncrypted(await createSimplePdf(2))).toBe(false);
  });

  it('reports AES-256 documents as encrypted', async () => {
    const plain = await createSimplePdf(2);
    const encrypted = await encrypt(plain, { userPassword: 'pw', ownerPassword: 'owner' });
    expect(await isEncrypted(encrypted)).toBe(true);
  });

  it('validates passwords: wrong → false, right → true, plain → false', async () => {
    const plain = await createSimplePdf(2);
    const encrypted = await encrypt(plain, { userPassword: 'pw', ownerPassword: 'owner' });
    expect(await validatePassword(encrypted, 'not-the-password')).toBe(false);
    expect(await validatePassword(encrypted, 'pw')).toBe(true);
    expect(await validatePassword(plain, 'pw')).toBe(false); // nothing to open
  });

  it('rejects junk bytes with a typed parse error', async () => {
    await expect(isEncrypted(createFakePdfBytes())).rejects.toBeInstanceOf(PdfParseError);
    await expect(isEncrypted(new Uint8Array(0))).rejects.toThrow(/empty/i);
  });
});

describe('unlock (remove password)', () => {
  it('recovers a permanently unlocked copy with the correct password', async () => {
    const plain = await createSimplePdf(3);
    const encrypted = await encrypt(plain, { userPassword: 'open-sesame', ownerPassword: 'owner' });

    const unlocked = await unlock(encrypted, 'open-sesame');
    expect(await pageCountOf(unlocked)).toBe(3);
    // And the unlocked copy no longer requires a password:
    expect(await isEncrypted(unlocked)).toBe(false);
  });

  it('rejects a wrong password without crashing (graceful inline error)', async () => {
    const plain = await createSimplePdf(2);
    const encrypted = await encrypt(plain, { userPassword: 'right', ownerPassword: 'owner' });
    await expect(unlock(encrypted, 'wrong')).rejects.toBeInstanceOf(PdfPasswordError);
    await expect(unlock(encrypted, 'wrong')).rejects.toThrow(/password/i);
    // And a retry with the right one still works (no state corruption):
    await expect(unlock(encrypted, 'right')).resolves.toBeTruthy();
  });

  it('accepts unicode and special-character passwords', async () => {
    const plain = await createSimplePdf(2);
    const password = 'p@şsωörd✓ Passw0rd!';
    const encrypted = await encrypt(plain, { userPassword: password, ownerPassword: 'owner' });
    const unlocked = await unlock(encrypted, password);
    expect(await pageCountOf(unlocked)).toBe(2);
  });

  it('handles empty-string user passwords in the engine (owner-protected docs)', async () => {
    // Owner-password-only documents (viewable without a password) still decrypt.
    const plain = await createSimplePdf(2);
    const encrypted = await encrypt(plain, { userPassword: '', ownerPassword: 'owner' });
    const unlocked = await unlock(encrypted, '');
    expect(await pageCountOf(unlocked)).toBe(2);
  });
});

describe('encrypt (AES-256 + permissions)', () => {
  it('produces a password-protected document that reloads only with the password', async () => {
    const plain = await createSimplePdf(4);
    const encrypted = await encrypt(plain, {
      userPassword: 'userpw',
      ownerPassword: 'ownerpw',
    });
    expect(encrypted.length).toBeGreaterThan(0);
    expect(await isEncrypted(encrypted)).toBe(true);

    // pdf-lib (no password) must refuse:
    await expect(pageCountOf(encrypted)).rejects.toThrow();
    // qpdf with the user password must accept:
    const unlocked = await unlock(encrypted, 'userpw');
    expect(await pageCountOf(unlocked)).toBe(4);
  });

  it('applies permission flags (no printing, no copying, no modifying)', async () => {
    const plain = await createSimplePdf(2);
    const encrypted = await encrypt(plain, {
      userPassword: 'u',
      ownerPassword: 'o',
      permissions: { printing: false, copying: false, modifying: false },
    });
    const unlocked = await unlock(encrypted, 'u');
    expect(await pageCountOf(unlocked)).toBe(2);
    // The locked file still opens for viewing with the user password:
    expect(await validatePassword(encrypted, 'u')).toBe(true);

    // Mutation-guard: the /P permission integer lives as PLAINTEXT in the
    // output's /Encrypt dict. qpdf's AES-256 values for these combinations:
    //   all permissions granted        → /P -4
    //   print+copy+modify all disabled → /P -3392
    // (If the flag mapping ever regresses, this fails even though every
    // round-trip test stays green.)
    expect(permissionBits(await encrypt(plain, { userPassword: 'u', ownerPassword: 'o' }))).toBe(-4);
    expect(permissionBits(encrypted)).toBe(-3392);
  });

  it('rejects a document with no passwords at all', async () => {
    const plain = await createSimplePdf(1);
    await expect(
      encrypt(plain, { userPassword: '', ownerPassword: '' }),
    ).rejects.toThrow(/user.*password.*owner|password.*both/i);
  });

  it('falls back to the user password when owner password is omitted', async () => {
    const plain = await createSimplePdf(2);
    const encrypted = await encrypt(plain, { userPassword: 'solo' });
    const unlocked = await unlock(encrypted, 'solo');
    expect(await pageCountOf(unlocked)).toBe(2);
  });

  it('round-trips special characters in passwords', async () => {
    const plain = await createSimplePdf(2);
    const encrypted = await encrypt(plain, {
      userPassword: '!"§$%&/()=?’unicode-私人',
      ownerPassword: '!"§$%&/()=?’unicode-私人',
    });
    const unlocked = await unlock(encrypted, '!"§$%&/()=?’unicode-私人');
    expect(await pageCountOf(unlocked)).toBe(2);
  });
});

describe('compress (presets)', () => {
  it('never grows a file and reports sizes honestly', async () => {
    const original = await createSimplePdf(10);
    const result = await compress(original, 'low');
    expect(result.originalSize).toBe(original.length);
    expect(result.compressedSize).toBe(result.bytes.length);
    // The reported savings must equal the arithmetic on the real sizes —
    // not a hardcoded or fabricated number.
    const expectedPercent = Math.max(
      0,
      Math.round(((original.length - result.bytes.length) / original.length) * 100),
    );
    expect(result.savingsPercent).toBe(expectedPercent);
    expect(await pageCountOf(result.bytes)).toBe(10);
  });

  it('shrinks a large text-heavy document at medium preset', async () => {
    const original = await createLargePdf(120);
    const result = await compress(original, 'medium');
    expect(result.compressedSize).toBeLessThan(result.originalSize);
    expect(result.savingsPercent).toBeGreaterThan(0);
    expect(await pageCountOf(result.bytes)).toBe(120);
  });

  it('high preset produces the smallest of the three presets', async () => {
    const original = await createLargePdf(120);
    const low = await compress(original, 'low');
    const medium = await compress(original, 'medium');
    const high = await compress(original, 'high');
    expect(high.compressedSize).toBeLessThanOrEqual(medium.compressedSize);
    expect(medium.compressedSize).toBeLessThanOrEqual(low.compressedSize);
    expect(await pageCountOf(high.bytes)).toBe(120);
  });

  it('survives already-compressed input without corrupting it', async () => {
    const original = await createLargePdf(60);
    const once = await compress(original, 'medium');
    const twice = await compress(once.bytes, 'medium');
    expect(await pageCountOf(twice.bytes)).toBe(60);
    expect(twice.savingsPercent).toBeGreaterThanOrEqual(0);
  });

  it('fails with a typed error on junk input', async () => {
    await expect(compress(createFakePdfBytes(), 'low')).rejects.toBeInstanceOf(PdfParseError);
  });
});
