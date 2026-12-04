/*
  Cookie consent (EU opt-in) on top of Shopify's Customer Privacy API.
  Analytics and marketing tracking (Shopify analytics, app web pixels such as
  TikTok or Meta) only runs after the visitor says yes here. The choice is
  passed to Shopify via setTrackingConsent, which web pixels honour, and kept
  in localStorage so the banner does not come back on every page.

  For any tracker added to the theme by hand, gate it like this:
    window.cookieConsent.whenAllowed('marketing', function () { ...load pixel... });
*/
(function () {
  'use strict';
  var KEY = 'cc_consent_v1';
  var root = document.getElementById('cc-banner');
  if (!root) return;

  var waiting = { analytics: [], marketing: [] };
  var state = read();

  function read() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && typeof v.analytics === 'boolean' ? v : null; }
    catch (e) { return null; }
  }
  function write(v) {
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {}
  }
  function privacy() {
    return window.Shopify && window.Shopify.customerPrivacy;
  }
  function flush() {
    if (!state) return;
    ['analytics', 'marketing'].forEach(function (k) {
      if (state[k]) { var q = waiting[k]; waiting[k] = []; q.forEach(function (fn) { try { fn(); } catch (e) {} }); }
    });
  }
  function sendToShopify(v, done) {
    var cp = privacy();
    if (!cp || typeof cp.setTrackingConsent !== 'function') { if (done) done(); return; }
    try {
      cp.setTrackingConsent({
        analytics: v.analytics,
        marketing: v.marketing,
        preferences: v.analytics && v.marketing,
        sale_of_data: v.marketing
      }, function () { if (done) done(); });
    } catch (e) { if (done) done(); }
  }

  var details = root.querySelector('[data-cc-details]');
  var tA = root.querySelector('[data-cc-toggle="analytics"]');
  var tM = root.querySelector('[data-cc-toggle="marketing"]');

  function show(withDetails) {
    if (tA) tA.checked = !!(state && state.analytics);
    if (tM) tM.checked = !!(state && state.marketing);
    if (details) details.hidden = !withDetails;
    root.hidden = false;
    root.classList.toggle('is-open-details', !!withDetails);
  }
  function hide() { root.hidden = true; }

  function decide(v, fromUser) {
    v = { analytics: !!v.analytics, marketing: !!v.marketing, ts: Date.now() };
    state = v;
    write(v);
    hide();
    sendToShopify(v);
    flush();
    if (fromUser) document.dispatchEvent(new CustomEvent('cookie-consent:change', { detail: v }));
  }

  root.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cc-action]');
    if (!b) return;
    var a = b.getAttribute('data-cc-action');
    if (a === 'accept') decide({ analytics: true, marketing: true }, true);
    else if (a === 'reject') decide({ analytics: false, marketing: false }, true);
    else if (a === 'save') decide({ analytics: tA && tA.checked, marketing: tM && tM.checked }, true);
    else if (a === 'settings') {
      var open = details && details.hidden;
      if (details) details.hidden = !open;
      root.classList.toggle('is-open-details', !!open);
      b.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open && tA) tA.focus();
    }
  });

  // "Cookie settings" link in the footer (or anywhere) reopens the banner
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-cookie-settings]');
    if (!t) return;
    e.preventDefault();
    show(true);
    var first = root.querySelector('[data-cc-toggle="analytics"]') || root.querySelector('button');
    if (first) first.focus();
  });

  window.cookieConsent = {
    get: function () { return state; },
    open: function () { show(true); },
    whenAllowed: function (kind, fn) {
      if (state && state[kind]) { try { fn(); } catch (e) {} }
      else if (waiting[kind]) waiting[kind].push(fn);
    }
  };

  if (root.hasAttribute('data-cc-design-mode')) return;

  function decideBanner() {
    var cp = privacy();
    if (state) {
      // Choice stored: make sure Shopify still has it (its cookie may have expired)
      var cur = cp && typeof cp.currentVisitorConsent === 'function' ? cp.currentVisitorConsent() : null;
      var want = function (b) { return b ? 'yes' : 'no'; };
      if (cur && (cur.analytics !== want(state.analytics) || cur.marketing !== want(state.marketing))) sendToShopify(state);
      flush();
      return;
    }
    var need = true;
    if (cp) {
      try {
        if (typeof cp.shouldShowBanner === 'function' && cp.shouldShowBanner()) need = true;
        else {
          var c = typeof cp.currentVisitorConsent === 'function' ? cp.currentVisitorConsent() : null;
          // Empty values mean nobody has decided yet; an explicit yes/no (e.g. given at checkout) counts as a decision
          if (c && (c.analytics === 'yes' || c.analytics === 'no') && (c.marketing === 'yes' || c.marketing === 'no')) {
            state = { analytics: c.analytics === 'yes', marketing: c.marketing === 'yes', ts: Date.now() };
            write(state);
            flush();
            need = false;
          }
        }
      } catch (e) { need = true; }
    }
    if (need) show(false);
  }

  if (window.Shopify && typeof window.Shopify.loadFeatures === 'function') {
    var settled = false;
    var go = function () { if (!settled) { settled = true; decideBanner(); } };
    try {
      window.Shopify.loadFeatures([{ name: 'consent-tracking-api', version: '0.1' }], function (err) { go(); });
    } catch (e) { go(); }
    setTimeout(go, 4000);
  } else {
    decideBanner();
  }
})();
