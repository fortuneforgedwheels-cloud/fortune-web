(function () {
  if (window.__ffFinishPicker) return;
  window.__ffFinishPicker = true;

  var COLOR_TITLES = {
    COLOR: true,
    'FACE COLOR': true,
    'RING COLOR': true,
    FINISH: true,
    'WHEEL FINISH': true,
  };

  var CHROME_NAMES = {
    chrome: true,
    'black chrome': true,
    'chrome gold': true,
    'triple chrome': true,
    '24k gold chrome': true,
  };

  function catalog() {
    return window.FF_FINISH_CATALOG || { groups: [], finishes: [] };
  }

  function swatchUrl(slug) {
    var map = window.FF_FINISH_SWATCHES || {};
    return map[slug] || '';
  }

  function normalize(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase();
  }

  function keyOf(text) {
    return String(text || '')
      .replace(/\s*\(\+\$?\d+.*?\)\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function isChromeName(name) {
    return !!CHROME_NAMES[keyOf(name)];
  }

  function money(amount) {
    var n = Number(amount);
    if (!n) return '';
    return '+$' + (Math.round(n) === n ? String(n) : n.toFixed(2));
  }

  function findFinish(name) {
    var wanted = keyOf(name);
    var list = catalog().finishes || [];
    for (var i = 0; i < list.length; i++) {
      if (keyOf(list[i].name) === wanted) return list[i];
    }
    return null;
  }

  function priceMapFromValues(values) {
    var map = {};
    var chromePrice = 0;
    var polishedPrice = 0;
    (values || []).forEach(function (value) {
      if (!value) return;
      var name = typeof value === 'string' ? value : value.key;
      var price = typeof value === 'object' ? Number(value.price || 0) : 0;
      if (!name) return;
      map[keyOf(name)] = price;
      if (keyOf(name) === 'chrome' && price) chromePrice = price;
      if (keyOf(name) === 'polished' && price) polishedPrice = price;
    });
    return { map: map, chromePrice: chromePrice, polishedPrice: polishedPrice };
  }

  function priceFor(name, pricing) {
    if (!pricing) return 0;
    var key = keyOf(name);
    if (pricing.map[key]) return pricing.map[key];
    if (isChromeName(name) && pricing.chromePrice) return pricing.chromePrice;
    if (key === 'polished' && pricing.polishedPrice) return pricing.polishedPrice;
    return 0;
  }

  function optionValues() {
    return (catalog().finishes || []).map(function (item) {
      return { key: item.name, price: '0' };
    });
  }

  function patchVirtualOptions(data) {
    if (!data || !Array.isArray(data.virtual_options)) return false;
    var changed = false;
    data.virtual_options.forEach(function (vo) {
      if (!vo || !COLOR_TITLES[normalize(vo.title)]) return;
      var pricing = priceMapFromValues(vo.values);
      var next = (catalog().finishes || []).map(function (item) {
        return { key: item.name, price: String(priceFor(item.name, pricing) || 0) };
      });
      var same =
        Array.isArray(vo.values) &&
        vo.values.length === next.length &&
        vo.values.every(function (value, index) {
          return value && value.key === next[index].key && String(value.price || '0') === next[index].price;
        });
      if (same) return;
      vo.values = next;
      changed = true;
    });
    return changed;
  }

  function installBcpoPatch() {
    // Leave the product option lists exactly as the store already defines them.
  }

  function ensureOption(select, value) {
    if (!select || select.tagName !== 'SELECT' || !value) return;
    var exists = Array.prototype.some.call(select.options, function (opt) {
      return opt.value === value || String(opt.textContent || '').trim() === value;
    });
    if (exists) return;
    var opt = document.createElement('option');
    opt.value = value;
    opt.textContent = value;
    select.appendChild(opt);
  }

  function findBcpoSelect(title) {
    var wanted = normalize(title);
    var labels = document.querySelectorAll('.bcpo-title, .bcpo-front-dd-label, .bcpo-label, .selector-wrapper label');
    for (var i = 0; i < labels.length; i++) {
      var label = normalize(labels[i].textContent).split(':')[0].trim();
      if (label !== wanted) continue;
      var wrap = wrapperForLabel(labels[i]);
      var field = wrap && wrap.querySelector('select');
      if (field) return field;
    }
    return null;
  }

  function syncNativeFinish(title, value) {
    var native = findBcpoSelect(title);
    if (!native || !value) return;
    ensureOption(native, value);
    if (native.value !== value) {
      native.value = value;
      native.dispatchEvent(new Event('input', { bubbles: true }));
      native.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function setExpanded(root, open) {
    var head = root.querySelector('.ff-fp__head');
    var panel = root.querySelector('.ff-fp__panel');
    if (!head || !panel) return;
    head.setAttribute('aria-expanded', open ? 'true' : 'false');
    panel.hidden = !open;
  }

  function renderGroup(root, group, selected, pricing) {
    var grid = root.querySelector('.ff-fp__grid');
    if (!grid) return;
    grid.innerHTML = '';
    (catalog().finishes || []).forEach(function (item) {
      if (item.group !== group) return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ff-fp__swatch' + (keyOf(item.name) === keyOf(selected) ? ' is-on' : '');
      btn.setAttribute('data-finish', item.name);
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', keyOf(item.name) === keyOf(selected) ? 'true' : 'false');
      var img = document.createElement('img');
      img.src = swatchUrl(item.slug);
      img.alt = '';
      img.width = 72;
      img.height = 72;
      img.loading = 'lazy';
      var name = document.createElement('span');
      name.className = 'ff-fp__name';
      name.textContent = item.name;
      var price = priceFor(item.name, pricing);
      if (price) {
        var priceEl = document.createElement('span');
        priceEl.className = 'ff-fp__price';
        priceEl.textContent = money(price);
        name.appendChild(priceEl);
      }
      btn.appendChild(img);
      btn.appendChild(name);
      grid.appendChild(btn);
    });
    root.querySelectorAll('.ff-fp__tab').forEach(function (tab) {
      var on = tab.getAttribute('data-group') === group;
      tab.classList.toggle('is-on', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    root.setAttribute('data-group', group);
  }

  function applySelection(root, name, silent) {
    var finish = findFinish(name);
    var chosen = root.querySelector('[data-ff-fp-name]');
    var dot = root.querySelector('.ff-fp__dot');
    if (!finish) {
      root.classList.remove('is-set');
      if (chosen) chosen.textContent = 'Choose';
      if (dot) dot.style.backgroundImage = '';
      return;
    }
    root.classList.add('is-set');
    if (chosen) chosen.textContent = finish.name;
    if (dot) {
      var url = swatchUrl(finish.slug);
      dot.style.backgroundImage = url ? 'url("' + url + '")' : '';
      dot.style.backgroundColor = finish.color || '';
    }
    renderGroup(root, finish.group, finish.name, root._ffPricing);
    var field = root._ffField;
    if (field) writeField(field, finish.name);
    if (!silent && typeof root._ffOnChange === 'function') root._ffOnChange(finish.name);
  }

  function writeField(field, value) {
    if (!field) return;
    if (field.tagName === 'SELECT') {
      var exists = Array.prototype.some.call(field.options, function (opt) {
        return opt.value === value || opt.text === value;
      });
      if (!exists) {
        var opt = document.createElement('option');
        opt.value = value;
        opt.textContent = value;
        field.appendChild(opt);
      }
      if (field.value !== value) {
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }
    if (field.value !== value) {
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function mount(host, options) {
    if (!host || host.getAttribute('data-ff-fp-ready') === '1') return host && host._ffPicker;
    options = options || {};
    var root = document.createElement('div');
    root.className = 'ff-fp';
    root.setAttribute('data-ff-finish-picker', '');
    var label = options.label || 'Wheel finish';
    root.innerHTML =
      '<button type="button" class="ff-fp__head" aria-expanded="true">' +
      '<span class="ff-fp__label"></span>' +
      '<span class="ff-fp__val"><span class="ff-fp__chosen" data-ff-fp-name>Choose</span>' +
      '<i class="ff-fp__dot" aria-hidden="true"></i>' +
      '<svg class="ff-fp__chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>' +
      '</span></button>' +
      '<div class="ff-fp__panel">' +
      '<div class="ff-fp__tabs" role="tablist"></div>' +
      '<div class="ff-fp__grid" role="listbox"></div>' +
      '<p class="ff-fp__note">Swatches are approximate. We\'ll send real samples on request.</p>' +
      '<button type="button" class="ff-fp__done">Done</button>' +
      '</div>';
    root.querySelector('.ff-fp__label').textContent = label;
    var tabs = root.querySelector('.ff-fp__tabs');
    (catalog().groups || []).forEach(function (group, index) {
      var tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'ff-fp__tab' + (index === 0 ? ' is-on' : '');
      tab.setAttribute('data-group', group);
      tab.setAttribute('role', 'tab');
      tab.textContent = group;
      tabs.appendChild(tab);
    });
    root._ffField = options.field || null;
    root._ffOnChange = options.onChange || null;
    root._ffPricing = options.pricing || null;
    host.appendChild(root);
    host.setAttribute('data-ff-fp-ready', '1');
    host._ffPicker = root;

    root.addEventListener('click', function (event) {
      var head = event.target.closest('.ff-fp__head');
      if (head) {
        setExpanded(root, head.getAttribute('aria-expanded') !== 'true');
        return;
      }
      var tab = event.target.closest('.ff-fp__tab');
      if (tab) {
        renderGroup(root, tab.getAttribute('data-group'), root.classList.contains('is-set') ? root.querySelector('[data-ff-fp-name]').textContent : '', root._ffPricing);
        return;
      }
      var swatch = event.target.closest('.ff-fp__swatch');
      if (swatch) {
        applySelection(root, swatch.getAttribute('data-finish'));
        return;
      }
      if (event.target.closest('.ff-fp__done')) setExpanded(root, false);
    });

    renderGroup(root, (catalog().groups || [])[0] || 'Brushed', options.value || '', root._ffPricing);
    if (options.value) applySelection(root, options.value, true);
    if (options.open === false) setExpanded(root, false);
    return root;
  }

  function wrapperForLabel(labelEl) {
    return (
      labelEl.closest('.selector-wrapper') ||
      labelEl.closest('[class*="bcpo"]') ||
      labelEl.parentElement
    );
  }

  function pricingForTitle(title) {
    var data = window.bcpo_data || (window.bcpo && window.bcpo.data);
    if (!data || !Array.isArray(data.virtual_options)) return null;
    for (var i = 0; i < data.virtual_options.length; i++) {
      var vo = data.virtual_options[i];
      if (normalize(vo && vo.title) === normalize(title)) return priceMapFromValues(vo.values);
    }
    return null;
  }

  function ensureSelectOptions(select, pricing) {
    if (!select || select.tagName !== 'SELECT') return;
    var current = select.value;
    var placeholder = select.options[0] && !select.options[0].value ? select.options[0].textContent : '';
    select.innerHTML = '';
    if (placeholder || select.required) {
      var ph = document.createElement('option');
      ph.value = '';
      ph.textContent = placeholder || 'Choose';
      select.appendChild(ph);
    }
    (catalog().finishes || []).forEach(function (item) {
      var opt = document.createElement('option');
      opt.value = item.name;
      opt.textContent = item.name;
      select.appendChild(opt);
    });
    if (current && findFinish(current)) select.value = findFinish(current).name;
  }

  function mountFinishSelect(select, label, nativeTitle) {
    if (!select || select.getAttribute('data-ff-fp-bound') === '1') return;
    if (select.options.length < 2) return;
    select.setAttribute('data-ff-fp-bound', '1');
    var pricing = pricingForTitle(nativeTitle || 'COLOR') || pricingForTitle('FACE COLOR');
    select.classList.add('ff-fp-host-hidden');
    var host = document.createElement('div');
    host.className = 'ff-fp-mount';
    var field = select.closest('.ff-pdp-config__field');
    if (field) field.classList.add('ff-pdp-config__field--finish');
    select.insertAdjacentElement('afterend', host);
    var picker = mount(host, {
      label: label,
      field: select,
      pricing: pricing,
      value: select.value,
      open: true,
      onChange: function (value) {
        ensureOption(select, value);
        if (nativeTitle) syncNativeFinish(nativeTitle, value);
      },
    });
    select._ffPicker = picker;
  }

  function mountConfiguratorFinishes() {
    document.querySelectorAll('[data-ff-pdp-config]').forEach(function (root) {
      var flow = root.querySelector('[data-ff-flow]');
      if (flow && flow.hidden) return;
      mountFinishSelect(root.querySelector('[data-ff-finish]'), 'Finish', 'COLOR');
      mountFinishSelect(root.querySelector('[data-ff-face-finish]'), 'Face finish', 'FACE COLOR');
      var lip = root.querySelector('[data-ff-lip-finish]');
      if (lip) {
        var lipTitle = findBcpoSelect('LIP/BARREL COLOR') ? 'LIP/BARREL COLOR' : 'LIP COLOR';
        mountFinishSelect(lip, 'Lip finish', lipTitle);
      }
    });
  }

  function beadlockColorTitle(select) {
    var wrap = select.closest('.selector-wrapper') || select.closest('[class*="bcpo"]') || select.parentElement;
    var label = wrap && wrap.querySelector('.bcpo-title, .bcpo-front-dd-label, .bcpo-label, label');
    var title = normalize(label ? label.textContent : '').split(':')[0].trim();
    if (title === 'FACE COLOR' || title === 'RING COLOR') return title;
    return '';
  }

  function mountBeadlockFinishes() {
    if (!document.querySelector('[data-ff-826m-path], .ff-826m-path')) return;
    document.querySelectorAll('select[data-ff-826m-color-select="FACE COLOR"], select[data-ff-826m-color-select="RING COLOR"]').forEach(function (select) {
      var title = select.getAttribute('data-ff-826m-color-select');
      var acc = select.nextElementSibling;
      if (!acc || !acc.classList || !acc.classList.contains('ff-option-acc')) return;
      var panel = acc.querySelector('.ff-option-acc__panel');
      if (!panel) return;
      if (acc.getAttribute('data-ff-fp-ready') === '1' && panel.querySelector('[data-ff-finish-picker]')) {
        var existingTiles = panel.querySelector('.ff-option-tiles');
        if (existingTiles) {
          existingTiles.hidden = true;
          existingTiles.style.display = 'none';
        }
        return;
      }
      acc.setAttribute('data-ff-fp-ready', '1');
      var tiles = panel.querySelector('.ff-option-tiles');
      if (tiles) {
        tiles.hidden = true;
        tiles.style.display = 'none';
      }
      var host = document.createElement('div');
      host.className = 'ff-fp-mount';
      panel.appendChild(host);
      select._ffPicker = mount(host, {
        label: title === 'FACE COLOR' ? 'Face finish' : 'Ring finish',
        field: select,
        pricing: pricingForTitle(title),
        value: select.value,
        open: true,
        onChange: function (value) {
          ensureOption(select, value);
          syncNativeFinish(title, value);
          var valueEl = acc.querySelector('.ff-option-acc__value');
          if (valueEl) valueEl.textContent = value;
          acc.classList.add('has-value');
        },
      });
    });
  }

  function mountQuote() {
    document.querySelectorAll('input[name="contact[finish]"]').forEach(function (input) {
      if (input.getAttribute('data-ff-fp-bound') === '1') return;
      input.setAttribute('data-ff-fp-bound', '1');
      input.classList.add('ff-fp-host-hidden');
      var field = input.closest('.ff-quote__field') || input.parentElement;
      if (field) {
        field.classList.add('ff-quote__field--finish', 'ff-quote__field--full');
        var quoteLabel = field.querySelector('label');
        if (quoteLabel) {
          quoteLabel.hidden = true;
          quoteLabel.style.display = 'none';
        }
      }
      var host = document.createElement('div');
      host.className = 'ff-fp-mount';
      input.insertAdjacentElement('afterend', host);
      mount(host, {
        label: 'Wheel finish',
        field: input,
        value: input.value,
        open: true,
      });
    });
  }

  function refreshBoundSelects() {
    document.querySelectorAll('select[data-ff-fp-bound="1"]').forEach(function (select) {
      var picker = select._ffPicker;
      var selected = picker && picker.classList.contains('is-set')
        ? picker.querySelector('[data-ff-fp-name]').textContent
        : '';
      if (selected && findFinish(selected)) {
        ensureOption(select, findFinish(selected).name);
        if (select.value !== findFinish(selected).name) writeField(select, findFinish(selected).name);
      }
    });
  }

  function boot() {
    if (booting) return;
    booting = true;
    observer.disconnect();
    try {
      mountQuote();
      mountConfiguratorFinishes();
      mountBeadlockFinishes();
      refreshBoundSelects();
    } finally {
      booting = false;
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  window.FFFinishPicker = {
    mount: mount,
    boot: boot,
    isChromeName: isChromeName,
    findFinish: findFinish,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  var scheduled = false;
  var booting = false;
  var observer = new MutationObserver(function () {
    if (scheduled || booting) return;
    scheduled = true;
    window.setTimeout(function () {
      scheduled = false;
      boot();
    }, 80);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
