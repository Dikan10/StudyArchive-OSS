// Letters and digits that cannot be mistaken for one another (no 0 or o, no 1, l or i), so a password that is read out or
// typed in from a note is not misread.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

/**
 * A random password for a new account: 20 characters in four groups of five, about 99 bits of chance. It comes from the
 * browser's secure random source and stays on the page until the administrator submits the form.
 */
export function generatePassword(groups = 4, size = 5): string {
  const wanted = groups * size;
  // A byte at or above this would make the first characters of the alphabet a little more likely than the rest, so it is skipped.
  const limit = 256 - (256 % ALPHABET.length);
  let out = '';
  while (out.length < wanted) {
    for (const byte of crypto.getRandomValues(new Uint8Array(wanted))) {
      if (byte < limit && out.length < wanted) out += ALPHABET[byte % ALPHABET.length];
    }
  }
  return out.match(new RegExp(`.{${size}}`, 'g'))!.join('-');
}
