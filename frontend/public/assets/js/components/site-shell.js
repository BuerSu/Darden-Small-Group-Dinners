/* Shared navigation, footer, and UI notifications. Works without fetch or a build step. */
(() => {
  'use strict';
  const page = document.body.dataset.page;
  const groups = [
    { id: 'host', label: 'Host', links: [
      ['dashboard', '../Hosts/host-dashboard.html', 'Dashboard'],
      ['create', '../Hosts/Creating-a-dinner-event.html', 'Create a dinner']
    ] },
    { id: 'guest', label: 'Guest', links: [
      ['guest-dashboard', '../Guests/guest-dashboard.html', 'Dashboard'],
      ['browse', '../Guests/Browsing-dinner-events.html', 'Browse dinners']
    ] }
  ];
  const header = document.querySelector('[data-site-header]');
  header.innerHTML = `
    <div class="header-inner">
      <a class="brand" href="../Guests/Browsing-dinner-events.html" aria-label="Darden Small Group Dinners home">
        <span class="brand-mark" aria-hidden="true">D</span>
        <span><span class="brand-name">Darden Small Group Dinners</span><span class="brand-subtitle">Good conversation. Meaningful connections.</span></span>
      </a>
      <button type="button" class="menu-toggle" aria-expanded="false" aria-controls="site-navigation">Menu <span aria-hidden="true">☰</span></button>
      <nav id="site-navigation" class="site-nav" aria-label="Main navigation">
        ${groups.map(group => `
          <details class="nav-group" data-role="${group.id}">
            <summary class="nav-group-toggle">${group.label}<span class="nav-chevron" aria-hidden="true">⌄</span></summary>
            <div class="nav-submenu" aria-label="${group.label} navigation">
              ${group.links.map(([key, href, label]) => `<a href="${href}" data-nav-page="${key}">${label}</a>`).join('')}
            </div>
          </details>`).join('')}
      </nav>
    </div>`;
  document.querySelector('[data-site-footer]').innerHTML = `
    <div class="footer-inner"><span><strong>Darden Small Group Dinners</strong><span class="footer-tagline">Connect beyond your usual circle.</span></span><span class="footer-note">Darden School of Business</span></div>`;
  const toggle = header.querySelector('.menu-toggle');
  const nav = header.querySelector('nav');
  const menus = [...nav.querySelectorAll('.nav-group')];
  function closeGroups(except) { menus.forEach(menu => { if (menu !== except) menu.open = false; }); }
  function closeMenu() {
    toggle.setAttribute('aria-expanded', 'false');
    nav.classList.remove('is-open');
    closeGroups();
  }
  function setNavigationContext(role) {
    const currentPage = page === 'details' ? (role === 'guest' ? 'guest-dashboard' : 'dashboard')
      : page === 'register' ? 'browse' : page === 'guest-status' ? 'guest-dashboard' : page;
    const currentRole = role || (['browse', 'register', 'guest-dashboard', 'guest-status'].includes(page) ? 'guest' : 'host');
    menus.forEach(menu => {
      menu.querySelector('summary').classList.toggle('is-active', menu.dataset.role === currentRole);
      menu.querySelectorAll('a').forEach(link => {
        const active = link.dataset.navPage === currentPage;
        link.classList.toggle('is-active', active);
        if (active) link.setAttribute('aria-current', page === currentPage ? 'page' : 'location');
        else link.removeAttribute('aria-current');
      });
    });
  }
  setNavigationContext();
  // Native disclosure controls retain Enter/Space activation and ordinary link navigation.
  menus.forEach(menu => {
    menu.querySelector('summary').addEventListener('click', () => { if (!menu.open) closeGroups(menu); });
    menu.addEventListener('focusout', event => { if (!menu.contains(event.relatedTarget)) menu.open = false; });
  });
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    if (!open) closeGroups();
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
  });
  header.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const open = menus.find(menu => menu.open);
    if (open) {
      event.preventDefault();
      open.open = false;
      open.querySelector('summary').focus();
    } else if (toggle.getAttribute('aria-expanded') === 'true') {
      closeMenu(); toggle.focus();
    }
  });
  document.addEventListener('click', event => {
    if (!header.contains(event.target)) closeMenu();
    else if (!nav.contains(event.target)) closeGroups();
  });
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
  window.AppUI = { toast, setNavigationContext };
})();
