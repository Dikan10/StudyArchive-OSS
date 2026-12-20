/**
 * A short, safe web address from a display name: "Law & Jurisprudence" becomes "law-and-jurisprudence".
 * Accents are dropped. Returns an empty string when the name has no letters or numbers.
 */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}
