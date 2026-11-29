/* Shared navigation, footer, and UI notifications. Works without fetch or a build step. */
(() => {
  'use strict';
  const page = document.body.dataset.page;
  const links = [
    ['my-dinners', 'my-dinners.html', 'My dinners'],
    ['dashboard', 'host-dashboard.html', 'Host dashboard'],
    ['create', 'Creating-a-dinner-event.html', 'Create a dinner'],
    ['simulator', 'dinner-event-details-simulator.html', 'Simulator']
  ];
  const header = document.querySelector('[data-site-header]');
  header.innerHTML = `
    <div class="header-inner">
      <a class="brand" href="host-dashboard.html" aria-label="Darden Small Group Dinners home">
        <span class="brand-mark" aria-hidden="true">D</span>
        <span><span class="brand-name">Darden Small Group Dinners</span><span class="brand-subtitle">Good conversation. Meaningful connections.</span></span>
      </a>
      <button type="button" class="menu-toggle" aria-expanded="false" aria-controls="site-navigation">Menu <span aria-hidden="true">☰</span></button>
      <nav id="site-navigation" class="site-nav" aria-label="Main navigation">
        ${links.map(([key,href,label]) => {
          const active = page === key || (page === 'details' && key === 'dashboard') || (page === 'registration-details' && key === 'my-dinners');
          return `<a href="${href}"${active ? ` class="is-active" aria-current="${['details','registration-details'].includes(page) ? 'location' : 'page'}"` : ''}>${label}</a>`;
        }).join('')}
      </nav>
    </div>`;
  document.querySelector('[data-site-footer]').innerHTML = `
    <div class="footer-inner"><span><strong>Darden Small Group Dinners</strong><span class="footer-tagline">Connect beyond your usual circle.</span></span><span class="footer-note">Darden School of Business</span></div>`;
  const toggle = header.querySelector('.menu-toggle');
  const nav = header.querySelector('nav');
  function closeMenu() { toggle.setAttribute('aria-expanded', 'false'); nav.classList.remove('is-open'); }
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
  });
  header.addEventListener('keydown', event => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      closeMenu(); toggle.focus();
    }
  });
  document.addEventListener('click', event => { if (!header.contains(event.target)) closeMenu(); });
  nav.addEventListener('click', event => { if (event.target.closest('a')) closeMenu(); });
  header.addEventListener('focusout', event => { if (!header.contains(event.relatedTarget)) closeMenu(); });
  window.addEventListener('pageshow', closeMenu);

  const toasts = document.createElement('div');
  toasts.id = 'toastContainer'; toasts.className = 'toast-container';
  toasts.setAttribute('aria-live', 'polite'); toasts.setAttribute('aria-relevant', 'additions');
  document.body.append(toasts);
  function toast(message, type = 'info') {
    const item = document.createElement('div');
    item.className = `toast toast-${['info', 'success', 'error'].includes(type) ? type : 'info'}`;
    const text = document.createElement('span'); text.textContent = message;
    const dismiss = document.createElement('button');
    dismiss.type = 'button'; dismiss.textContent = '×'; dismiss.setAttribute('aria-label', 'Dismiss notification');
    let timeout;
    const remove = () => { window.clearTimeout(timeout); item.remove(); };
    dismiss.addEventListener('click', remove); item.append(text, dismiss); toasts.append(item);
    timeout = window.setTimeout(remove, 5000);
  }
  window.AppUI = { toast };
})();
