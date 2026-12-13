/**
 * Reliable client print utilities for modals, receipts, QR posters, and full pages.
 */

export function printElement(element, title = 'Happy Days') {
  if (typeof window === 'undefined' || !element) return;

  let portal = document.getElementById('print-portal');
  if (!portal) {
    portal = document.createElement('div');
    portal.id = 'print-portal';
    document.body.appendChild(portal);
  }

  portal.innerHTML = '';
  const clone = element.cloneNode(true);
  portal.appendChild(clone);

  const prevTitle = document.title;
  document.title = title;
  document.body.classList.add('has-print-portal');

  const cleanup = () => {
    document.body.classList.remove('has-print-portal');
    if (portal) portal.innerHTML = '';
    document.title = prevTitle;
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);
  setTimeout(() => {
    window.print();
    // Fallback cleanup for browsers that don't fire afterprint reliably
    setTimeout(cleanup, 1500);
  }, 50);
}

export function printCurrentPage(title = 'Happy Days') {
  if (typeof window === 'undefined') return;
  const prevTitle = document.title;
  document.title = title;
  const restore = () => {
    document.title = prevTitle;
    window.removeEventListener('afterprint', restore);
  };
  window.addEventListener('afterprint', restore);
  window.print();
  setTimeout(restore, 1500);
}
