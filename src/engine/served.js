// The files a page's own site serves: where they are, and getting them. Every
// address is on the page's own scheme, host and port, and no redirect is
// followed. An import and a worker fetch by themselves and would follow one, so
// what they are to fetch is asked for here first, by the same request.

/** How long a file may take to come. The largest is DuckDB's engine, 34 MB where the site does not compress it: a line of 2.5 Mbit/s brings that. */
export const FETCH_LIMIT = 120000;

const notLoaded = (address, why) =>
  Object.assign(new Error(`${address} ${why}.`), { isNotLoaded: true });

/** Wait for a file, but not forever, nor once the reader has stopped it: `get(signal)` is then told to stop too. */
async function inTime(address, signal, get) {
  if (signal?.aborted) throw stopped();
  const own = new AbortController();
  let stop;
  let late;
  const over = new Promise((_, refuse) => {
    stop = () => refuse(stopped());
    const why = `did not come within ${FETCH_LIMIT / 60000} minutes`;
    const tell = () => refuse(Object.assign(notLoaded(address, why), { isLate: true }));
    late = setTimeout(tell, FETCH_LIMIT);
  });
  signal?.addEventListener('abort', stop);
  try {
    return await Promise.race([over, get(own.signal)]);
  } finally {
    clearTimeout(late);
    signal?.removeEventListener('abort', stop);
    own.abort();
  }
}

/**
 * The full address of a file under a base, on the page's own site.
 * @param {string} base Where the files are served, ending in a slash.
 * @param {string} file The file's path under it.
 * @returns {string} The address. Throws for any other site.
 */
export function addressOf(base, file) {
  // Not `self.origin`, which is "null" in a sandboxed frame: its address still has a host.
  const page = new URL(globalThis.location.href);
  const address = new URL(file, new URL(base, page));
  // A page opened with a name and a password has them in its script's address, and no fetch takes them.
  Object.assign(address, { username: '', password: '' });
  if (!/^https?:$/.test(page.protocol) || address.origin !== page.origin) {
    throw new Error(`${address.href} is not on this page’s own site, so it is not used.`);
  }
  return address.href;
}

/**
 * Fetch a file of this site and read it.
 * @param {string} address What `addressOf` returned.
 * @param {(response: Response) => Promise} read What to take of the answer.
 * @param {?AbortSignal} [signal] Stops it.
 * @returns {Promise} What `read` gave. Throws a sentence when there is no such file or it does not come in time, with `isNotLoaded` on the error, and `isLate` for the second.
 */
export const fetchServed = (address, read, signal = null) =>
  inTime(address, signal, async (own) => {
    try {
      const options = { signal: own, redirect: 'error', credentials: 'omit' };
      const response = await fetch(address, options);
      if (response.ok) return await read(response);
    } catch {
      // Told below, like an answer that is not the file.
    }
    throw notLoaded(address, 'did not load');
  });

/** Fetch a file that something else is to fetch next, most often from the browser's cache then. */
export const askServed = (address, signal) =>
  fetchServed(address, (response) => response.arrayBuffer(), signal);

/**
 * Load a module of this site. A browser keeps an import, failed or on its way,
 * for as long as the page is open: asking again may not load it.
 * @param {string[]} addresses Its address, then those of the modules it imports.
 * @param {?AbortSignal} [signal] Stops it.
 * @returns {Promise<Object>} The module. Throws as `fetchServed` does, with `isModule` on the error where the import failed.
 */
export async function loadServed(addresses, signal = null) {
  await Promise.all(addresses.map((address) => askServed(address, signal)));
  const [address, ...imported] = addresses;
  const why = `${imported.length ? 'or a module it imports ' : ''}did not load`;
  const load = () =>
    import(/* @vite-ignore */ address).catch((cause) => {
      throw Object.assign(notLoaded(address, why), { cause });
    });
  return inTime(address, signal, load).catch((error) => {
    throw Object.assign(error, { isModule: Boolean(error.isNotLoaded) });
  });
}

/** The error of something the reader stopped. */
export const stopped = () => Object.assign(new Error('Stopped.'), { name: 'AbortError' });
