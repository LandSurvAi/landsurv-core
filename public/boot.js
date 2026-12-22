/* LandSurv.ai boot script.
 *
 * Lives as a same-origin file instead of inline <script> blocks so the
 * Content-Security-Policy can drop 'unsafe-inline' from script-src.
 * Covers: Google Analytics bootstrap, PWA install-prompt capture,
 * reduced-motion early paint, browser zoom suppression, and the sitemap
 * loader shortcut.
 */
(function () {
  'use strict';

  // Google Analytics — only on deployed hosts, never local dev or playback.
  //
  // This used to wait for `window.load`, which on a heavy SPA can be many
  // seconds after first paint (or never, if one resource stalls), so early
  // bounces went unreported. Queue first, configure, then fetch gtag.js:
  // every event the app fires from here on is buffered until it arrives.
  var isLocalDev = window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '::1';
  var isPlayback = /[?&]replay=/.test(window.location.search);

  if (!isLocalDev && !isPlayback && !window.__landsurvGaConfigured) {
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', 'G-467H2YZ5E4', {
      'cookie_domain': 'auto',
      'cookie_flags': 'SameSite=None;Secure',
      'send_page_view': true,
      // Add ?ga_debug=1 to stream this session into GA4 DebugView.
      'debug_mode': /[?&]ga_debug=1/.test(window.location.search),
      'linker': {
        'domains': [
          'landsurv.ai',
          'www.landsurv.ai',
          'documentation.landsurv.ai',
          'staging-documentation.landsurv.ai',
          'gateway.landsurv.ai',
          'civil3d.landsurv.ai'
        ]
      }
    });
    window.__landsurvGaConfigured = true;

    var gaScript = document.createElement('script');
    gaScript.async = true;
    gaScript.src = 'https://www.googletagmanager.com/gtag/js?id=G-467H2YZ5E4';
    gaScript.setAttribute('data-landsurv-ga', '');
    // The app's analytics health check reads these flags to distinguish a
    // blocked tag (common with ad blockers) from a slow one.
    gaScript.onload = function () { window.__landsurvGaLoaded = true; };
    gaScript.onerror = function () { window.__landsurvGaLoadError = true; };
    document.head.appendChild(gaScript);
  }

  // Capture PWA beforeinstallprompt early, before any React component mounts.
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    window.deferredInstallPrompt = e;
  });

  // Apply reduced-motion preference as early as possible so initial paint
  // matches the user's choice. Animations stay ON by default: only the
  // explicit Settings toggle (localStorage 'landsurv_reduced_motion') turns
  // them off. OS-level prefers-reduced-motion is intentionally ignored.
  try {
    if (localStorage.getItem('landsurv_reduced_motion') === 'true') {
      document.documentElement.setAttribute('data-reduced-motion', 'true');
    }
  } catch (e) { /* storage unavailable */ }

  // Browser page zoom is intentionally left enabled: pinch-zoom on the drawing
  // canvas is handled locally by elements that set touch-action: none.

  // Hide the boot intro on sitemap/XML paths so crawlers aren't blocked.
  function hideLoaderForSitemap() {
    if (window.location.pathname === '/sitemap' || window.location.pathname === '/sitemap.xml') {
      var loader = document.getElementById('plumb-intro');
      if (loader) loader.style.display = 'none';
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', hideLoaderForSitemap);
  } else {
    hideLoaderForSitemap();
  }
})();
