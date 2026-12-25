/**
 * Product-form safety net: a `required` option that is not on screen can never be
 * filled in by the customer, but native / BCPO validation still blocks add-to-cart
 * on it ("Please select an item in the list").
 *
 * While a required add-to-cart field's row is not rendered (hidden by the spec-path
 * or configurator scripts), `required` is suspended. It is restored as soon as the
 * row is shown again. Values are never touched, so the variant id and line-item
 * properties that get submitted are exactly what they were before.
 *
 * Opt a field out with data-ff-keep-required (used for hidden proxies that mirror a
 * visible, required control).
 */
(function () {
  'use strict';

  if (window.FFHiddenRequired) return;

  var SUSPENDED = 'data-ff-required-suspended';
  var KEEP = 'data-ff-keep-required';
  var FIELDS = ['select', 'input', 'textarea']
    .map(function (tag) {
      return tag + '[required], ' + tag + '[' + SUSPENDED + ']';
    })
    .join(', ');
  var ATC = '[data-btn-addtocart], button[name="add"], .product-form__submit, [data-add-to-cart]';
  var SKIP_TYPES = /^(hidden|submit|button|reset|image)$/i;

  function isCartForm(form) {
    return !!form && /\/cart\/add/.test(form.getAttribute('action') || '');
  }

  function inCartForm(field) {
    if (isCartForm(field.form)) return true;
    var formId = field.getAttribute('form');
    return !!formId && isCartForm(document.getElementById(formId));
  }

  function isRendered(node) {
    if (!node || node.closest('[hidden]')) return false;
    if (!node.getClientRects().length) return false;
    return window.getComputedStyle(node).visibility !== 'hidden';
  }

  function isRowRendered(field) {
    if (isRendered(field)) return true;

    var labels = field.labels;
    if (labels) {
      for (var i = 0; i < labels.length; i++) {
        if (isRendered(labels[i])) return true;
      }
    }

    // ff-option-tiles hides the native <select> and renders an accordion next to it.
    var sibling = field.nextElementSibling;
    return !!(sibling && sibling.classList.contains('ff-option-acc') && isRendered(sibling));
  }

  function sync() {
    var fields = Array.prototype.filter.call(document.querySelectorAll(FIELDS), function (field) {
      return !SKIP_TYPES.test(field.type) && !field.hasAttribute(KEEP) && inCartForm(field);
    });

    var radioGroupVisible = {};
    fields.forEach(function (field) {
      if (field.type !== 'radio' || !field.name) return;
      var key = (field.form ? field.form.getAttribute('id') || '' : '') + '|' + field.name;
      if (!radioGroupVisible[key]) radioGroupVisible[key] = isRowRendered(field);
    });

    fields.forEach(function (field) {
      var visible;
      if (field.type === 'radio' && field.name) {
        var key = (field.form ? field.form.getAttribute('id') || '' : '') + '|' + field.name;
        visible = radioGroupVisible[key];
      } else {
        visible = isRowRendered(field);
      }

      if (!visible && field.required) {
        field.setAttribute(SUSPENDED, '1');
        field.required = false;
        field.setCustomValidity('');
      } else if (visible && field.hasAttribute(SUSPENDED)) {
        field.removeAttribute(SUSPENDED);
        field.required = true;
      }
    });
  }

  var timer = null;
  function scheduleSync() {
    if (timer) return;
    timer = window.setTimeout(function () {
      timer = null;
      try {
        sync();
      } catch (e) {}
    }, 80);
  }

  function onAddToCartEvent(event) {
    var target = event.target;
    if (event.type === 'click' && !(target && target.closest && target.closest(ATC))) return;
    try {
      sync();
    } catch (e) {}
  }

  window.addEventListener('click', onAddToCartEvent, true);
  window.addEventListener('submit', onAddToCartEvent, true);

  function start() {
    scheduleSync();
    if (typeof MutationObserver === 'function' && document.body) {
      new MutationObserver(scheduleSync).observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['hidden', 'style', 'class', 'aria-hidden'],
      });
    }
    window.setTimeout(scheduleSync, 1500);
    window.setTimeout(scheduleSync, 4000);
  }

  window.FFHiddenRequired = { sync: sync };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
  document.addEventListener('shopify:section:load', scheduleSync);
})();
