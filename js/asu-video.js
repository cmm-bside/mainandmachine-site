/* Progressive enhancement: the poster is a working YouTube link without JS.
   No third-party connection is made until the visitor activates the player. */
(() => {
  'use strict';
  document.querySelectorAll('[data-asu-video]').forEach((container) => {
    const link = container.querySelector('.asu-video__poster');
    const status = container.querySelector('[role="status"]');
    if (!link || !status) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = link.className;
    button.setAttribute('aria-label', link.getAttribute('aria-label'));
    button.append(...link.childNodes);
    link.replaceWith(button);
    button.addEventListener('click', () => {
      status.textContent = 'Loading video…';
      const frame = document.createElement('iframe');
      frame.title = 'ASU News: How AI works for small business';
      frame.src = 'https://www.youtube-nocookie.com/embed/BG-DRSJN3KM?autoplay=1&rel=0&playsinline=1';
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen = true;
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      const timeout = window.setTimeout(() => {
        status.textContent = 'Having trouble? Use the Watch on YouTube link below.';
      }, 12000);
      frame.addEventListener('load', () => {
        window.clearTimeout(timeout);
        status.textContent = '';
      }, { once: true });
      button.replaceWith(frame);
      frame.focus();
    }, { once: true });
  });
})();
