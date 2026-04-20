/* ========================================
   MOBILE MENU SYSTEM
   Adds hamburger menu to your existing site
   No changes to existing functionality
   ======================================== */

(function() {
  'use strict';
  
  // Only run on mobile
  function isMobile() {
    return window.innerWidth < 768;
  }
  
  // Wait for DOM to be ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
  
  function init() {
    // Find sidebar (adjust selectors to match your HTML)
    const sidebar = document.querySelector('aside, .sidebar, #sidebar, .control-panel, nav');
    
    if (!sidebar) {
      console.warn('MathVerse Mobile: Sidebar not found. Add the correct selector to mobile-responsive.js');
      return;
    }
    
    // Find header (adjust to match your HTML)
    const header = document.querySelector('header, .header, #header, .top-bar, .navbar');
    
    if (!header) {
      console.warn('MathVerse Mobile: Header not found.');
      return;
    }
    
    // === CREATE HAMBURGER BUTTON ===
    const menuBtn = document.createElement('button');
    menuBtn.id = 'mobileMenuBtn';
    menuBtn.innerHTML = '☰';
    menuBtn.setAttribute('aria-label', 'Open menu');
    menuBtn.style.display = 'none'; // CSS will show it on mobile
    
    // Insert hamburger at the start of header
    header.insertBefore(menuBtn, header.firstChild);
    
    // === CREATE OVERLAY ===
    const overlay = document.createElement('div');
    overlay.id = 'mobileOverlay';
    document.body.appendChild(overlay);
    
    // === CREATE CLOSE BUTTON INSIDE SIDEBAR ===
    const closeBar = document.createElement('div');
    closeBar.className = 'mobile-close-drawer';
    closeBar.style.display = 'none'; // CSS will show it on mobile
    closeBar.innerHTML = `
      <span>Menu</span>
      <button id="mobileCloseBtn" aria-label="Close menu">✕</button>
    `;
    
    // Insert at top of sidebar
    sidebar.insertBefore(closeBar, sidebar.firstChild);
    
    const closeBtn = document.getElementById('mobileCloseBtn');
    
    // === CREATE THEME SECTION IN SIDEBAR ===
    const themeSection = document.createElement('div');
    themeSection.className = 'section mobile-only-themes';
    themeSection.innerHTML = `
      <div class="section-label">Themes</div>
      <div class="theme-buttons">
        <button data-theme="default">Default</button>
        <button data-theme="neon">Neon</button>
        <button data-theme="pastel">Pastel</button>
        <button data-theme="classic">Classic</button>
      </div>
    `;
    
    // Insert before Examples section if possible, otherwise append
    let inserted = false;
    const sections = sidebar.querySelectorAll('.section, .eq-card, #examples-grid');
    for (let i = 0; i < sections.length; i++) {
      const el = sections[i];
      if (el.textContent.toUpperCase().includes('EXAMPLES') || el.id === 'examples-grid') {
        const target = el.classList.contains('section') ? el : el.parentElement;
        if (target && target.parentNode) {
          target.parentNode.insertBefore(themeSection, target);
          inserted = true;
          break;
        }
      }
    }
    if (!inserted) {
      sidebar.appendChild(themeSection);
    }
    
    // Connect theme buttons to existing theme logic
    themeSection.querySelectorAll('[data-theme]').forEach(btn => {
      btn.onclick = () => {
        if (typeof window.setTheme === 'function') {
          window.setTheme(btn.dataset.theme);
        } else {
          document.documentElement.setAttribute('data-theme', btn.dataset.theme);
        }
      };
    });

    // === OPEN MENU ===
    function openMenu() {
      if (!isMobile()) return;
      sidebar.classList.add('mobile-open');
      overlay.classList.add('active');
      document.body.classList.add('mobile-menu-open');
    }
    
    // === CLOSE MENU ===
    function closeMenu() {
      sidebar.classList.remove('mobile-open');
      overlay.classList.remove('active');
      document.body.classList.remove('mobile-menu-open');
    }
    
    // === EVENT LISTENERS ===
    menuBtn.addEventListener('click', openMenu);
    closeBtn.addEventListener('click', closeMenu);
    overlay.addEventListener('click', closeMenu);
    
    // Close menu when clicking links inside (optional)
    sidebar.querySelectorAll('a, button.example-btn, .example-pill').forEach(el => {
      el.addEventListener('click', (e) => {
        // Don't close if it's an accordion or dropdown toggle
        if (!e.target.closest('[data-keep-open]')) {
          setTimeout(closeMenu, 200);
        }
      });
    });
    
    // === CLOSE ON ESC KEY ===
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isMobile()) {
        closeMenu();
      }
    });
    
    // === CLOSE MENU ON RESIZE TO DESKTOP ===
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!isMobile()) {
          closeMenu();
        }
      }, 100);
    });
    
    // === SWIPE TO CLOSE (OPTIONAL) ===
    let touchStartX = 0;
    let touchEndX = 0;
    
    sidebar.addEventListener('touchstart', (e) => {
      touchStartX = e.changedTouches[0].screenX;
    }, { passive: true });
    
    sidebar.addEventListener('touchend', (e) => {
      touchEndX = e.changedTouches[0].screenX;
      handleSwipe();
    }, { passive: true });
    
    function handleSwipe() {
      if (!isMobile()) return;
      // Swipe left to close
      if (touchStartX - touchEndX > 80) {
        closeMenu();
      }
    }
    
    console.log('✅ MathVerse mobile menu initialized');
  }
  
})();
