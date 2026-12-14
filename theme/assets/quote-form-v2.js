(function () {
  var FORM_NAME = 'Fortune Forged Build Quote';
  var CONTACT_MODE = 'choose_one';
  var PIXEL = '957616219550824';
  var QUOTE_EVENTS = {
    QuoteStarted: 1,
    QuoteSubmitted: 1,
    VehicleEntered: 1,
    StyleSelected: 1,
    SaveBuildContact: 1,
    QuoteStep1Completed: 1,
    QuoteStep2Completed: 1,
    QuoteStep3Viewed: 1
  };

  function debugOn() {
    try {
      return new URLSearchParams(window.location.search).get('debug') === '1';
    } catch (e) {
      return false;
    }
  }

  var DEBUG = debugOn();

  function log() {
    if (!DEBUG) return;
    var args = ['[ff-form]'].concat([].slice.call(arguments));
    console.log.apply(console, args);
  }

  function version() {
    return document.documentElement.getAttribute('data-ff-form') === 'v1' ? 'v1' : 'v2';
  }

  function readMatch() {
    try {
      return JSON.parse(sessionStorage.getItem('ff_contact_match') || 'null');
    } catch (e) {
      return null;
    }
  }

  function pushLayer(name, payload) {
    window.dataLayer = window.dataLayer || [];
    var entry = Object.assign({ event: name }, payload);
    window.dataLayer.push(entry);
    log('dataLayer', entry);
  }

  function installFbqPatch() {
    if (typeof window.fbq !== 'function' || window.fbq.__ffPatched) return;
    var orig = window.fbq;
    function wrapped() {
      var args = [].slice.call(arguments);
      if ((args[0] === 'track' || args[0] === 'trackCustom') && QUOTE_EVENTS[args[1]]) {
        var data = Object.assign({}, args[2] || {});
        if (!data.form_version) data.form_version = version();
        if (!data.form_name) data.form_name = FORM_NAME;
        if (args[1] === 'QuoteSubmitted') {
          var match = readMatch();
          if (match) {
            if (!data.contact_method && match.contact_method) data.contact_method = match.contact_method;
            if (!data.em && match.em) data.em = match.em;
            if (!data.ph && match.ph) data.ph = match.ph;
          }
        }
        var alreadyLayered = !!data.__ffDl;
        delete data.__ffDl;
        args[2] = data;
        if (!alreadyLayered) pushLayer(args[1], data);
        log('fbq', args[1], data);
        if (window.__ffFormDebug) window.__ffFormDebug.lastEvent = { name: args[1], payload: data };
      }
      return orig.apply(this, args);
    }
    wrapped.__ffPatched = true;
    Object.keys(orig).forEach(function (key) {
      try { wrapped[key] = orig[key]; } catch (e) {}
    });
    window.fbq = wrapped;
  }

  installFbqPatch();
  var patchTries = 0;
  var patchTimer = window.setInterval(function () {
    installFbqPatch();
    patchTries += 1;
    if (patchTries > 40) window.clearInterval(patchTimer);
  }, 250);

  function sendFbq(name, payload) {
    var body = Object.assign({ __ffDl: true }, payload);
    function attempt(tries) {
      installFbqPatch();
      if (typeof window.fbq !== 'function') {
        if (tries < 40) window.setTimeout(function () { attempt(tries + 1); }, 250);
        return;
      }
      try {
        window.fbq('track', name, body);
      } catch (e) {}
    }
    attempt(0);
  }

  function track(name, extra) {
    var ver = version();
    var key = 'ff_evt_' + ver + '_' + name;
    try {
      if (sessionStorage.getItem(key) === '1') return;
      sessionStorage.setItem(key, '1');
    } catch (e) {}
    var payload = Object.assign({
      form_name: FORM_NAME,
      form_version: ver,
      content_name: 'Custom Forged Wheel Quote'
    }, extra || {});
    pushLayer(name, payload);
    if (window.__ffFormDebug) window.__ffFormDebug.lastEvent = { name: name, payload: payload };
    log(name, payload);
    sendFbq(name, payload);
    try {
      if (window.Shopify && window.Shopify.analytics && typeof window.Shopify.analytics.publish === 'function') {
        window.Shopify.analytics.publish(name, { form_name: FORM_NAME, form_version: ver });
      }
    } catch (e) {}
  }

  function sha256(text) {
    if (!text || !window.crypto || !crypto.subtle || !window.TextEncoder) return Promise.resolve('');
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    }).catch(function () { return ''; });
  }

  function normEmail(value) {
    return (value || '').trim().toLowerCase();
  }

  function digits(value) {
    return (value || '').replace(/\D/g, '');
  }

  function normPhone(value) {
    var d = digits(value);
    if (d.length === 10) d = '1' + d;
    if (d.length === 11 && d.charAt(0) === '1') return d;
    return '';
  }

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail(value));
  }

  function validPhone(value) {
    return digits(value).length === 10;
  }

  function formatPhone(value) {
    var d = digits(value).slice(0, 10);
    if (d.length < 4) return d;
    if (d.length < 7) return '(' + d.slice(0, 3) + ') ' + d.slice(3);
    return '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6);
  }

  function storeMatch(method, email, phone) {
    var em = normEmail(email);
    var ph = normPhone(phone);
    return Promise.all([em ? sha256(em) : Promise.resolve(''), ph ? sha256(ph) : Promise.resolve('')]).then(function (hashes) {
      var match = {
        form_version: version(),
        contact_method: method || '',
        em: hashes[0],
        ph: hashes[1]
      };
      try { sessionStorage.setItem('ff_contact_match', JSON.stringify(match)); } catch (e) {}
      if ((hashes[0] || hashes[1]) && typeof window.fbq === 'function') {
        try {
          window.fbq('init', PIXEL, {
            em: hashes[0] || undefined,
            ph: hashes[1] || undefined
          });
        } catch (e) {}
      }
      return match;
    });
  }

  function captureUtm() {
    var keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
    var stored = {};
    try { stored = JSON.parse(sessionStorage.getItem('ff_utm') || '{}') || {}; } catch (e) {}
    try {
      var params = new URLSearchParams(window.location.search);
      keys.forEach(function (key) {
        var value = params.get(key);
        if (value) stored[key] = value;
      });
      sessionStorage.setItem('ff_utm', JSON.stringify(stored));
    } catch (e) {}
    return stored;
  }

  function leadId() {
    var id = '';
    try { id = sessionStorage.getItem('ff_v2_lead') || ''; } catch (e) {}
    if (!id) {
      id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now());
      try { sessionStorage.setItem('ff_v2_lead', id); } catch (e) {}
    }
    return id;
  }

  document.addEventListener('click', function (event) {
    if (version() !== 'v1') return;
    var btn = event.target.closest ? event.target.closest('[data-ff-build] button') : null;
    if (!btn || btn.disabled) return;
    if (btn.hasAttribute('data-next') && btn.getAttribute('data-next') === '2') {
      track('VehicleEntered', { form_version: 'v1' });
    }
    if (btn.hasAttribute('data-continue-quote')) {
      track('StyleSelected', { form_version: 'v1' });
    }
  });

  document.addEventListener('submit', function (event) {
    var form = event.target;
    if (!form || !form.closest || !form.closest('[data-ff-build]')) return;
    if (version() !== 'v1') return;
    var email = form.querySelector('input[type="email"]');
    var phone = form.querySelector('input[type="tel"]');
    var pref = form.querySelector('[name="contact[callback_preference]"]');
    var method = 'email';
    if (pref && /call/i.test(pref.value)) method = 'phone';
    storeMatch(method, email ? email.value : '', phone ? phone.value : '');
  }, true);

  function money(n) {
    var num = Number(n) || 0;
    return '$' + num.toLocaleString('en-US');
  }

  function wheelSvg(art) {
    var spokes = art === 'mesh' ? 12 : art === 'split' ? 6 : art === 'dish' ? 5 : art === 'bead' ? 8 : 5;
    var lines = '';
    for (var i = 0; i < spokes; i += 1) {
      var angle = (Math.PI * 2 * i) / spokes;
      var x2 = (40 + Math.cos(angle) * 27).toFixed(1);
      var y2 = (40 + Math.sin(angle) * 27).toFixed(1);
      lines += '<line x1="40" y1="40" x2="' + x2 + '" y2="' + y2 + '" stroke="currentColor" stroke-width="2"/>';
    }
    var bead = art === 'bead'
      ? '<circle cx="40" cy="40" r="32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 3"/>'
      : '';
    return '<svg class="ff-v2__wheel" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="36" fill="none" stroke="currentColor" stroke-width="3"/>' + bead + lines + '<circle cx="40" cy="40" r="7" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  }

  function init(root) {
    if (!root || root.dataset.ffV2Ready === '1') return;
    root.dataset.ffV2Ready = '1';

    var prices = {
      Monoblock: root.dataset.priceMonoblock || '2890',
      '2-Piece': root.dataset.priceTwopiece || '3950',
      Beadlock: root.dataset.priceBeadlock || '1999'
    };
    var webhook = root.dataset.webhook || '';
    var fallbackEmail = root.dataset.fallbackEmail || '';
    var state = {
      step: 1,
      year: '',
      make: '',
      model: '',
      vehicleText: '',
      other: false,
      style: '',
      design: '',
      timeline: '',
      reachedStep2: false,
      submitted: false
    };
    var catalog = [];
    var expanded = false;

    var progress = root.querySelector('[data-v2-progress]');
    var panels = root.querySelectorAll('[data-v2-panel]');
    var yearEl = root.querySelector('[data-v2-year]');
    var makeEl = root.querySelector('[data-v2-make]');
    var modelEl = root.querySelector('[data-v2-model]');
    var otherWrap = root.querySelector('[data-v2-other]');
    var otherEl = root.querySelector('[data-v2-other-input]');
    var step1Error = root.querySelector('[data-v2-step1-error]');
    var step2Error = root.querySelector('[data-v2-step2-error]');
    var designsEl = root.querySelector('[data-v2-designs]');
    var moreBtn = root.querySelector('[data-v2-more]');
    var nameEl = root.querySelector('[data-v2-name]');
    var detailsEl = root.querySelector('[data-v2-details]');
    var form = root.querySelector('form');

    function setText(sel, value) {
      var el = root.querySelector(sel);
      if (el) el.textContent = value || '—';
    }

    function vehicleLabel() {
      var typed = otherEl ? otherEl.value.trim() : '';
      if (makeEl && makeEl.value === '__other__') return typed;
      if (modelEl && modelEl.value === '__other__') {
        return [yearEl ? yearEl.value : '', makeEl ? makeEl.value : '', typed].filter(Boolean).join(' ');
      }
      return [yearEl ? yearEl.value : '', makeEl ? makeEl.value : '', modelEl ? modelEl.value : ''].filter(Boolean).join(' ');
    }

    function priceLabel() {
      if (!state.style || !prices[state.style]) return '—';
      if (state.style === 'Beadlock') return 'From ' + money(prices.Beadlock) + ' / pair';
      return 'Full sets starting at ' + money(prices[state.style]);
    }

    function paintSummary() {
      setText('[data-sum-vehicle]', vehicleLabel());
      setText('[data-sum-style]', state.style);
      setText('[data-sum-design]', state.design);
      setText('[data-sum-price]', priceLabel());
    }

    function showError(el, message) {
      if (!el) return;
      if (!message) {
        el.hidden = true;
        el.textContent = '';
        return;
      }
      el.hidden = false;
      el.textContent = message;
    }

    function step1Ready() {
      if (state.other) return !!(otherEl && otherEl.value.trim());
      return !!(state.make && state.model && state.model !== '__other__');
    }

    function syncOther() {
      var makeOther = makeEl && makeEl.value === '__other__';
      var modelOther = modelEl && modelEl.value === '__other__';
      state.other = !!(makeOther || modelOther);
      if (otherWrap) otherWrap.hidden = !state.other;
      if (modelEl) modelEl.disabled = !!makeOther;
      state.make = makeOther ? '' : (makeEl ? makeEl.value : '');
      state.model = state.other ? '' : (modelEl ? modelEl.value : '');
      state.year = yearEl ? yearEl.value : '';
      state.vehicleText = otherEl ? otherEl.value : '';
      var next = root.querySelector('[data-v2-next="2"]');
      if (next) next.disabled = !step1Ready();
      paintSummary();
    }

    function fillSelect(select, items, placeholder, includeOther) {
      if (!select) return;
      var current = select.value;
      select.innerHTML = '';
      var blank = document.createElement('option');
      blank.value = '';
      blank.textContent = placeholder;
      select.appendChild(blank);
      items.forEach(function (item) {
        var opt = document.createElement('option');
        opt.value = item;
        opt.textContent = item;
        select.appendChild(opt);
      });
      if (includeOther) {
        var other = document.createElement('option');
        other.value = '__other__';
        other.textContent = 'Other / type it in';
        select.appendChild(other);
      }
      if (current && select.querySelector('option[value="' + current.replace(/"/g, '') + '"]')) select.value = current;
    }

    function modelsFor(make, makes) {
      var found = (makes || []).filter(function (entry) { return entry.name === make; })[0];
      return found ? found.models.slice() : [];
    }

    function loadVehicles(data) {
      var years = (data && data.years) || [];
      var makes = (data && data.makes) || [];
      fillSelect(yearEl, years.map(String), 'Year', false);
      fillSelect(makeEl, makes.map(function (entry) { return entry.name; }), 'Make', true);
      fillSelect(modelEl, [], 'Model', true);
      if (makeEl) {
        makeEl.addEventListener('change', function () {
          fillSelect(modelEl, modelsFor(makeEl.value, makes), 'Model', true);
          syncOther();
        });
      }
      [yearEl, modelEl, otherEl].forEach(function (el) {
        if (!el) return;
        el.addEventListener('input', syncOther);
        el.addEventListener('change', syncOther);
      });
      syncOther();
    }

    var blockDesigns = designsEl && designsEl.querySelector('[data-design-type]');

    function renderDesigns() {
      if (!designsEl) return;
      if (!blockDesigns) {
        designsEl.innerHTML = '';
        catalog.filter(function (item) { return item.type === state.style; }).forEach(function (item) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ff-v2__design';
          btn.dataset.design = item.name;
          btn.dataset.designType = item.type;
          btn.innerHTML = wheelSvg(item.art) + '<span class="ff-v2__design-name"></span>';
          btn.querySelector('.ff-v2__design-name').textContent = item.name;
          designsEl.appendChild(btn);
        });
      }
      var matches = [];
      designsEl.querySelectorAll('[data-design]').forEach(function (btn) {
        var name = btn.getAttribute('data-design');
        var type = btn.getAttribute('data-design-type');
        var on = name === state.design;
        btn.classList.toggle('is-selected', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (!state.style || type !== state.style) {
          btn.hidden = true;
          return;
        }
        matches.push(btn);
      });
      var limit = window.matchMedia('(min-width: 750px)').matches ? 6 : 4;
      matches.forEach(function (btn, index) {
        btn.hidden = !expanded && index >= limit;
      });
      designsEl.classList.toggle('is-expanded', expanded);
      if (moreBtn) {
        moreBtn.hidden = expanded || matches.length <= limit;
        moreBtn.textContent = 'Show more designs';
      }
      syncStep2();
    }

    function markSpecials() {
      root.querySelectorAll('[data-v2-special]').forEach(function (btn) {
        var on = btn.getAttribute('data-v2-special') === state.design;
        btn.classList.toggle('is-selected', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    function syncStep2() {
      var next = root.querySelector('[data-v2-next="3"]');
      var save = contactState(root.querySelector('[data-v2-save]'));
      if (next) next.disabled = !(state.style && state.design && save.ok);
      paintSummary();
      syncPostedEmail();
    }

    // Shopify requires contact[email] as type=email. Phone-only quotes have no customer
    // email, so we post a clearly-synthetic address — never the shop inbox — so Reply-To
    // and the notification "Email:" line are not mistaken for a real lead email.
    function phoneOnlyPostEmail(phone) {
      var d = digits(phone).slice(-10);
      if (d.length === 10) return 'phone-only+' + d + '@no-reply.fortuneforgedwheels.com';
      return 'phone-only@no-reply.fortuneforgedwheels.com';
    }

    function isSyntheticPostEmail(value) {
      var email = normEmail(value);
      if (!email) return true;
      if (email.indexOf('@no-reply.fortuneforgedwheels.com') !== -1) return true;
      if (fallbackEmail && email === normEmail(fallbackEmail)) return true;
      return false;
    }

    function emailForPost() {
      var quote = contactState(saveBox);
      var userEmail = validEmail(quote.email) ? normEmail(quote.email) : '';
      var emailValue = '';
      if (quote.method === 'email') {
        emailValue = userEmail;
      } else if (userEmail) {
        emailValue = userEmail;
      } else {
        emailValue = phoneOnlyPostEmail(quote.phone);
      }
      return { quote: quote, emailValue: emailValue, userEmail: userEmail };
    }

    function syncPostedEmail() {
      if (!form) return '';
      var field = form.querySelector('[data-v2-posted-email]');
      var packed = emailForPost();
      if (!field || !validEmail(packed.emailValue)) return packed.emailValue;
      field.value = packed.emailValue;
      return field.value;
    }

    function setStep(n) {
      state.step = n;
      if (n >= 2) state.reachedStep2 = true;
      panels.forEach(function (panel) {
        panel.hidden = Number(panel.getAttribute('data-v2-panel')) !== n;
      });
      root.querySelectorAll('[data-v2-step]').forEach(function (el) {
        var step = Number(el.getAttribute('data-v2-step'));
        el.classList.toggle('is-active', step === n);
      });
      if (progress) progress.textContent = 'Step ' + n + ' of 3 — about 60 seconds';
      var title = root.querySelector('[data-v2-panel="' + n + '"] .ff-v2__panel-title');
      if (title) {
        try { title.focus(); } catch (e) {}
      }
    }

    function contactState(box) {
      if (!box) return { method: 'email', email: '', phone: '', ok: false };
      var methodBtn = box.querySelector('[data-method].is-selected');
      var method = methodBtn ? methodBtn.getAttribute('data-method') : 'email';
      var email = (box.querySelector('[data-email]') || {}).value || '';
      var phone = (box.querySelector('[data-phone]') || {}).value || '';
      var chosen = method === 'phone' ? phone : email;
      var ok = method === 'phone' ? validPhone(chosen) : validEmail(chosen);
      return { method: method, email: email.trim(), phone: phone.trim(), ok: ok };
    }

    function wireContact(box, opts) {
      if (!box) return;
      var emailField = box.querySelector('[data-field="email"]');
      var phoneField = box.querySelector('[data-field="phone"]');
      var secondBtn = box.querySelector('[data-add-second]');
      function show(method) {
        box.querySelectorAll('[data-method]').forEach(function (btn) {
          var on = btn.getAttribute('data-method') === method;
          btn.classList.toggle('is-selected', on);
          btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (emailField) emailField.hidden = method !== 'email' && !box.dataset.second;
        if (phoneField) phoneField.hidden = method !== 'phone' && !box.dataset.second;
        if (method === 'email' && emailField) emailField.hidden = false;
        if (method === 'phone' && phoneField) phoneField.hidden = false;
      }
      show('email');
      box.querySelectorAll('[data-method]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          show(btn.getAttribute('data-method'));
          if (opts.onChange) opts.onChange();
        });
      });
      var phoneInput = box.querySelector('[data-phone]');
      if (phoneInput) {
        phoneInput.addEventListener('input', function () {
          var next = formatPhone(phoneInput.value);
          if (phoneInput.value !== next) phoneInput.value = next;
          if (opts.onChange) opts.onChange();
        });
      }
      var emailInput = box.querySelector('[data-email]');
      if (emailInput) emailInput.addEventListener('input', function () { if (opts.onChange) opts.onChange(); });
      if (secondBtn) {
        secondBtn.addEventListener('click', function () {
          box.dataset.second = '1';
          if (emailField) emailField.hidden = false;
          if (phoneField) phoneField.hidden = false;
          secondBtn.hidden = true;
        });
      }
    }

    function showFieldError(box, message) {
      if (!box) return;
      var method = (box.querySelector('[data-method].is-selected') || {}).getAttribute
        ? box.querySelector('[data-method].is-selected').getAttribute('data-method')
        : 'email';
      var err = box.querySelector('[data-error="' + method + '"]');
      showError(err, message);
      var other = method === 'email' ? 'phone' : 'email';
      showError(box.querySelector('[data-error="' + other + '"]'), '');
    }

    var saveBox = root.querySelector('[data-v2-save]');
    var quoteBox = root.querySelector('[data-v2-contact]');
    var saveTracked = false;

    function currentContact() {
      var save = contactState(saveBox);
      var quote = contactState(quoteBox);
      if (quote.ok) return quote;
      if (save.ok) return save;
      return quote.email || quote.phone ? quote : save;
    }

    function webhookBody(status) {
      var contact = currentContact();
      return {
        lead_id: leadId(),
        vehicle: vehicleLabel(),
        wheel_type: state.style,
        design: state.design,
        contact_method: contact.method,
        email: contact.method === 'email' || (saveBox && saveBox.dataset.second) || (quoteBox && quoteBox.dataset.second) ? contact.email : (contact.method === 'email' ? contact.email : ''),
        phone: contact.method === 'phone' ? contact.phone : (contact.phone || ''),
        name: nameEl ? nameEl.value.trim() : '',
        timeline: state.timeline,
        details: detailsEl ? detailsEl.value.trim() : '',
        timestamp: new Date().toISOString(),
        utm: captureUtm(),
        form_version: 'v2',
        status: status,
        contact_mode: CONTACT_MODE
      };
    }

    function cleanContact(body) {
      var save = contactState(saveBox);
      var quote = contactState(quoteBox);
      var source = quote.ok || quote.email || quote.phone ? quote : save;
      body.contact_method = source.method;
      body.email = source.method === 'email' ? source.email : (source.email && validEmail(source.email) ? source.email : '');
      body.phone = source.method === 'phone' ? source.phone : (source.phone && validPhone(source.phone) ? source.phone : '');
      if (saveBox && saveBox.dataset.second) {
        if (validEmail(save.email)) body.email = save.email;
        if (validPhone(save.phone)) body.phone = save.phone;
      }
      if (quoteBox && quoteBox.dataset.second) {
        if (validEmail(quote.email)) body.email = quote.email;
        if (validPhone(quote.phone)) body.phone = quote.phone;
      }
      return body;
    }

    function postWebhook(status, useBeacon) {
      if (!webhook) {
        log('webhook skipped, WEBHOOK_URL empty', status);
        return;
      }
      var body = cleanContact(webhookBody(status));
      var json = JSON.stringify(body);
      if (window.__ffFormDebug) window.__ffFormDebug.lastWebhook = body;
      log('webhook', body);
      if (useBeacon && navigator.sendBeacon) {
        try {
          navigator.sendBeacon(webhook, new Blob([json], { type: 'application/json' }));
          return;
        } catch (e) {}
      }
      try {
        fetch(webhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: json,
          keepalive: true,
          mode: 'cors'
        }).catch(function () {});
      } catch (e) {}
    }

    wireContact(saveBox, {
      onChange: function () {
        syncStep2();
        var save = contactState(saveBox);
        if (!save.ok) return;
        if (!saveTracked) {
          saveTracked = true;
          track('SaveBuildContact', { form_version: 'v2', contact_method: save.method });
        }
        storeMatch(save.method, save.email, save.phone);
        postWebhook('abandoned', false);
      }
    });
    wireContact(quoteBox, {
      onChange: function () {
        var quote = contactState(quoteBox);
        if (quote.ok) storeMatch(quote.method, quote.email, quote.phone);
      }
    });

    root.querySelectorAll('[data-style]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.style = btn.getAttribute('data-style');
        if (state.design !== 'Request a custom design') {
          var stillInCatalog = catalog.some(function (item) { return item.type === state.style && item.name === state.design; });
          var stillInBlocks = !!(designsEl && designsEl.querySelector('[data-design-type="' + state.style + '"][data-design="' + state.design.replace(/"/g, '') + '"]'));
          if (!stillInCatalog && !stillInBlocks) state.design = '';
        }
        root.querySelectorAll('[data-style]').forEach(function (el) {
          var on = el === btn;
          el.classList.toggle('is-selected', on);
          el.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        expanded = false;
        renderDesigns();
        markSpecials();
      });
    });

    root.querySelectorAll('[data-v2-special]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.design = btn.getAttribute('data-v2-special');
        markSpecials();
        renderDesigns();
      });
    });

    if (designsEl) {
      designsEl.addEventListener('click', function (event) {
        var btn = event.target.closest ? event.target.closest('[data-design]') : null;
        if (!btn || !designsEl.contains(btn)) return;
        state.design = btn.getAttribute('data-design') || '';
        renderDesigns();
        markSpecials();
        syncStep2();
      });
    }

    if (moreBtn) {
      moreBtn.addEventListener('click', function () {
        expanded = true;
        renderDesigns();
        if (designsEl) designsEl.classList.add('is-expanded');
        moreBtn.hidden = true;
      });
    }

    root.querySelectorAll('[data-timeline]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.timeline = btn.getAttribute('data-timeline');
        root.querySelectorAll('[data-timeline]').forEach(function (el) {
          var on = el.getAttribute('data-timeline') === state.timeline;
          el.classList.toggle('is-selected', on);
          el.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
    });

    root.querySelectorAll('[data-v2-next]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var next = Number(btn.getAttribute('data-v2-next'));
        if (next === 2) {
          syncOther();
          if (!step1Ready()) {
            showError(step1Error, 'Choose a make and model, or type your vehicle.');
            return;
          }
          showError(step1Error, '');
          state.vehicleText = otherEl ? otherEl.value.trim() : '';
          track('QuoteStarted', { form_version: 'v2', value: 1, currency: 'USD' });
          track('VehicleEntered', { form_version: 'v2', vehicle: vehicleLabel() });
          setStep(2);
          return;
        }
        if (next === 3) {
          if (!(state.style && state.design)) {
            showError(step2Error, 'Choose a wheel type and a design to continue.');
            return;
          }
          var save = contactState(saveBox);
          if (!save.ok) {
            showFieldError(saveBox, save.method === 'phone'
              ? 'Enter a 10-digit mobile number.'
              : 'Enter a valid email address.');
            showError(step2Error, 'Add where we should reach out.');
            return;
          }
          showFieldError(saveBox, '');
          showError(step2Error, '');
          track('StyleSelected', {
            form_version: 'v2',
            wheel_type: state.style,
            design: state.design
          });
          setStep(3);
        }
      });
    });

    root.querySelectorAll('[data-v2-back]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setStep(Number(btn.getAttribute('data-v2-back')));
      });
    });

    function validateQuote() {
      var save = contactState(saveBox);
      if (!save.ok) {
        showFieldError(saveBox, save.method === 'phone'
          ? 'Enter a 10-digit mobile number.'
          : 'Enter a valid email address.');
        setStep(2);
        return false;
      }
      showFieldError(saveBox, '');
      return true;
    }

    if (form) {
      form.addEventListener('submit', function (event) {
        var packed = emailForPost();
        var quote = packed.quote;
        var emailValue = packed.emailValue;
        if (!validateQuote() || !validEmail(emailValue)) {
          event.preventDefault();
          return;
        }
        syncPostedEmail();
        var phoneValue = quote.method === 'phone' ? quote.phone : (validPhone(quote.phone) ? quote.phone : '');
        var hiddenPhone = form.querySelector('[data-v2-hidden-phone]');
        var hiddenVehicle = form.querySelector('[data-v2-hidden-vehicle]');
        var hiddenStyle = form.querySelector('[data-v2-hidden-style]');
        var hiddenDesign = form.querySelector('[data-v2-hidden-design]');
        var hiddenTimeline = form.querySelector('[data-v2-hidden-timeline]');
        var hiddenMethod = form.querySelector('[data-v2-hidden-method]');
        var hiddenBody = form.querySelector('[data-v2-hidden-body]');
        if (hiddenPhone) hiddenPhone.value = phoneValue;
        if (hiddenVehicle) hiddenVehicle.value = vehicleLabel();
        if (hiddenStyle) hiddenStyle.value = state.style;
        if (hiddenDesign) hiddenDesign.value = state.design;
        if (hiddenTimeline) hiddenTimeline.value = state.timeline;
        if (hiddenMethod) hiddenMethod.value = quote.method;
        if (hiddenBody) {
          var customerEmail = packed.userEmail || '';
          var lines = [
            'Form version: v2',
            'Vehicle: ' + vehicleLabel(),
            'Wheel type: ' + state.style,
            'Design: ' + state.design,
            'Timeline: ' + (state.timeline || 'Not specified'),
            'Preferred contact: ' + quote.method,
            'Email: ' + (customerEmail || '(not provided — phone preferred)'),
            'Phone: ' + (phoneValue || ''),
            'Details: ' + ((detailsEl && detailsEl.value.trim()) || '')
          ];
          hiddenBody.value = lines.join('\n');
        }
        state.submitted = true;
        storeMatch(quote.method, quote.email, phoneValue);
        postWebhook('submitted', true);
      }, true);
    }

    var leaveSentAt = 0;
    function onLeave() {
      if (state.submitted || !state.reachedStep2) return;
      if (Date.now() - leaveSentAt < 1500) return;
      var save = contactState(saveBox);
      var quote = contactState(quoteBox);
      if (!save.ok && !quote.ok) return;
      leaveSentAt = Date.now();
      postWebhook('abandoned', true);
    }
    window.addEventListener('pagehide', onLeave);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') onLeave();
    });

    function absUrl(url) {
      if (!url) return url;
      if (url.indexOf('//') === 0) return window.location.protocol + url;
      return url;
    }

    fetch(absUrl(root.dataset.vehiclesUrl), { credentials: 'same-origin' })
      .then(function (res) { return res.json(); })
      .then(loadVehicles)
      .catch(function () {
        fillSelect(makeEl, [], 'Make', true);
        if (makeEl) makeEl.value = '__other__';
        syncOther();
      });

    if (blockDesigns) {
      renderDesigns();
    } else {
      fetch(absUrl(root.dataset.designsUrl), { credentials: 'same-origin' })
        .then(function (res) { return res.json(); })
        .then(function (data) {
          catalog = (data && data.designs) || [];
          renderDesigns();
        })
        .catch(function () {
          catalog = [];
          renderDesigns();
        });
    }

    if (root.querySelector('[data-ff-quote-success]')) {
      state.submitted = true;
      setStep(3);
    } else if (root.querySelector('[data-v2-form-error]')) {
      var postedEmail = form && form.querySelector('[data-v2-posted-email]');
      var visibleEmail = saveBox && saveBox.querySelector('[data-email]');
      if (postedEmail && visibleEmail && validEmail(postedEmail.value) && !isSyntheticPostEmail(postedEmail.value) && !visibleEmail.value) {
        visibleEmail.value = postedEmail.value;
      }
      setStep(3);
    } else {
      setStep(1);
    }
    paintSummary();
    captureUtm();
    log('v2 ready', { contact_mode: CONTACT_MODE, webhook: webhook ? 'set' : 'empty' });
  }

  if (DEBUG) {
    window.__ffFormDebug = { version: version, lastEvent: null, lastWebhook: null };
  }

  document.querySelectorAll('[data-ff-v2]').forEach(init);
})();
