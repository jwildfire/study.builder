// Checksums, as the browser works them out.

/**
 * A SHA-256, in hex.
 * @param {string|BufferSource} content A text, taken as UTF-8, or bytes.
 * @returns {Promise<string>} The checksum.
 */
export async function sha256(content) {
  const { subtle } = globalThis.crypto ?? {};
  if (!subtle) {
    throw new Error('This page cannot work out checksums: browsers allow that on https only.');
  }
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  const sum = new Uint8Array(await subtle.digest('SHA-256', bytes));
  return [...sum].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
