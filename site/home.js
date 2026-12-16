/* home.js: the home page's demo recording, when there is one. The live
   parts, with their notes, are on each module's own page (notes.js). */
(() => {
  // The figure stays hidden, and is taken away, unless the video can be read.
  const figure = document.getElementById('demo-recording');
  const video = figure && figure.querySelector('video');
  if (!video) return;
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const show = () => {
    figure.hidden = false;
    if (!still) video.play().catch(() => {});
  };
  if (video.readyState >= 1) show();
  else if (video.networkState === video.NETWORK_NO_SOURCE) figure.remove();
  else video.addEventListener('loadedmetadata', show, { once: true });
  video.addEventListener('error', () => figure.remove(), { once: true });
  const source = video.querySelector('source');
  if (source) source.addEventListener('error', () => figure.remove(), { once: true });
})();
