/* ================================================================
   mobile-responsive-IMPROVED.js
   MathVerse – Mobile Drawer Menu System
   Strategy: insert hamburger button AFTER app.js finishes init,
   using a fixed-position button so it's ALWAYS visible and can
   never be removed by app re-renders.
   ================================================================ */

(function () {
  'use strict';

  /* ── Run only once ───────────────────────────────────────────── */
  if (document.getElementById('mobileMenuBtn')) return;

  /* ── Wait for full page load (after app.js DOMContentLoaded) ── */
  window.addEventListener('load', function () {
    // Extra small delay to let app.js finish its init() call
    setTimeout(init, 50);
  });

  function init() {
    /* Don't run again if already created */
    if (document.getElementById('mobileMenuBtn')) return;

    var sidebar = document.getElementById('sidebar');
    if (!sidebar) {
      console.warn('[MathVerse Mobile] #sidebar not found');
      return;
    }

    /* ────────────────────────────────────────────────────────────
       1. HAMBURGER BUTTON
       Uses FIXED positioning so it's always visible regardless
       of sidebar being off-screen. CSS media query shows/hides it.
    ──────────────────────────────────────────────────────────── */
    var menuBtn = document.createElement('button');
    menuBtn.id = 'mobileMenuBtn';
    menuBtn.innerHTML = '&#9776;'; /* ☰ */
    menuBtn.setAttribute('aria-label', 'Open controls menu');
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.setAttribute('aria-controls', 'sidebar');
    menuBtn.title = 'Open equation controls';

    /* Append to body – CSS positions it fixed top-left on mobile */
    document.body.appendChild(menuBtn);

    /* ────────────────────────────────────────────────────────────
       2. OVERLAY
    ──────────────────────────────────────────────────────────── */
    var overlay = document.createElement('div');
    overlay.id = 'mobileOverlay';
    overlay.setAttribute('aria-hidden', 'true');
    document.body.appendChild(overlay);

    /* ────────────────────────────────────────────────────────────
       3. CLOSE BAR inside sidebar
    ──────────────────────────────────────────────────────────── */
    if (!document.querySelector('.mobile-close-bar')) {
      var closeBar = document.createElement('div');
      closeBar.className = 'mobile-close-bar';
      closeBar.innerHTML =
        '<span class="mcb-title">Controls</span>' +
        '<button class="mcb-close" id="mobileCloseBtn" aria-label="Close">&#10005;</button>';
      sidebar.insertBefore(closeBar, sidebar.firstChild);
    }

    var closeBtn = document.getElementById('mobileCloseBtn');

    /* ────────────────────────────────────────────────────────────
       3.5 THEMES IN DASHBOARD
    ──────────────────────────────────────────────────────────── */
    if (!document.querySelector('.mobile-only-themes')) {
      var themeSection = document.createElement('div');
      themeSection.className = 'section mobile-only-themes';
      themeSection.innerHTML = 
        '<div class="section-label">Themes</div>' +
        '<div class="theme-buttons">' +
          '<button class="theme-pill active" data-theme="default">Default</button>' +
          '<button class="theme-pill" data-theme="neon">Neon</button>' +
          '<button class="theme-pill" data-theme="pastel">Pastel</button>' +
          '<button class="theme-pill" data-theme="classic">Classic</button>' +
        '</div>';
      
      var examplesSection = document.getElementById('examples-section');
      if (examplesSection && examplesSection.parentElement) {
        examplesSection.parentElement.insertBefore(themeSection, examplesSection);
      } else {
        sidebar.appendChild(themeSection);
      }

      themeSection.querySelectorAll('[data-theme]').forEach(function(btn) {
        btn.onclick = function() {
          if (typeof window.setTheme === 'function') {
            window.setTheme(btn.dataset.theme);
          } else {
            document.documentElement.setAttribute('data-theme', btn.dataset.theme);
          }
        };
      });
    }

    var closeBtn = document.getElementById('mobileCloseBtn');

    /* ────────────────────────────────────────────────────────────
       4. STATE
    ──────────────────────────────────────────────────────────── */
    var isOpen = false;

    function isMobile() {
      return window.innerWidth <= 768;
    }

    function openDrawer() {
      if (!isMobile()) return;
      isOpen = true;
      sidebar.classList.add('mobile-open');
      overlay.classList.add('active');
      document.body.classList.add('menu-open');
      menuBtn.setAttribute('aria-expanded', 'true');
      menuBtn.innerHTML = '&#10005;'; /* ✕ */
      sidebar.removeAttribute('aria-hidden');
    }

    function closeDrawer() {
      isOpen = false;
      sidebar.classList.remove('mobile-open');
      overlay.classList.remove('active');
      document.body.classList.remove('menu-open');
      menuBtn.setAttribute('aria-expanded', 'false');
      menuBtn.innerHTML = '&#9776;'; /* ☰ */
      sidebar.setAttribute('aria-hidden', 'true');
    }

    function toggle() { isOpen ? closeDrawer() : openDrawer(); }

    /* ────────────────────────────────────────────────────────────
       5. EVENTS
    ──────────────────────────────────────────────────────────── */
    menuBtn.addEventListener('click', toggle);
    if (closeBtn) closeBtn.addEventListener('click', closeDrawer);
    overlay.addEventListener('click', closeDrawer);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen) closeDrawer();
    });

    var resizeTimer;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (!isMobile() && isOpen) closeDrawer();
      }, 120);
    });

    /* Auto-close on action inside sidebar */
    sidebar.addEventListener('click', function (e) {
      if (!isOpen) return;
      var t = e.target;
      if (
        t.id === 'add-btn' ||
        t.classList.contains('tab-btn') ||
        t.classList.contains('example-btn') ||
        t.classList.contains('example-pill')
      ) {
        setTimeout(closeDrawer, 160);
      }
    });

    /* Swipe left to close */
    var tsx = 0, tsy = 0;
    sidebar.addEventListener('touchstart', function (e) {
      tsx = e.changedTouches[0].clientX;
      tsy = e.changedTouches[0].clientY;
    }, { passive: true });
    sidebar.addEventListener('touchend', function (e) {
      if (!isOpen) return;
      var dx = tsx - e.changedTouches[0].clientX;
      var dy = Math.abs(tsy - e.changedTouches[0].clientY);
      if (dx > 70 && dy < 50) closeDrawer();
    }, { passive: true });

    /* ────────────────────────────────────────────────────────────
       6. INITIAL STATE
    ──────────────────────────────────────────────────────────── */
    if (isMobile()) {
      sidebar.setAttribute('aria-hidden', 'true');
    }

    console.log('[MathVerse Mobile] Ready. Hamburger ID:', menuBtn.id, '| Parent:', menuBtn.parentElement.tagName);
  }

})();
