/* Donate page: our own form, Stripe's embedded card fields.
 *
 * Step 1 collects the gift (frequency, designation, amount, fee cover) and the
 * donor. Posting it to the giving API (netlify/functions/donate.mjs) creates the
 * Stripe payment or subscription and returns a client secret. Step 2 mounts
 * Stripe's Payment Element with that secret, styled to match the site, and
 * confirms the payment. Stripe then redirects to donate-thank-you.html.
 */
(function () {
  'use strict';

  var form = document.getElementById('donateForm');
  if (!form) return;

  // empowerdreams.org passes gifts through /api/give to the Netlify project that
  // holds the Stripe keys (see netlify.toml). Everywhere else (local testing,
  // netlify.app previews) uses its own function, so a test page can never reach
  // the live keys. donate-thank-you.html has the same line.
  var GIVING_API = /(^|\.)empowerdreams\.org$/.test(window.location.hostname) ? '/api/give' : '/api/donate';

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    unavailable: $('dfUnavailable'),
    stepGift: $('dfStepGift'),
    stepPay: $('dfStepPay'),
    designation: $('dfDesignation'),
    designationDetail: $('dfDesignationDetail'),
    amounts: $('dfAmounts'),
    amount: $('dfAmount'),
    coverFees: $('dfCoverFees'),
    feeNote: $('dfFeeNote'),
    name: $('dfName'), email: $('dfEmail'), phone: $('dfPhone'),
    line1: $('dfLine1'), line2: $('dfLine2'), city: $('dfCity'), state: $('dfState'),
    postal: $('dfPostal'), country: $('dfCountry'),
    error: $('dfError'), payError: $('dfPayError'),
    continueBtn: $('dfContinue'), giveBtn: $('dfGive'), editBtn: $('dfEdit'),
    summary: $('dfSummary'), paymentElement: $('dfPaymentElement'),
    recurringNote: $('dfRecurringNote')
  };

  var state = { config: null, stripe: null, elements: null, paymentElement: null, pending: null, step: 'gift' };

  var COUNTRIES = [
    ['US', 'United States'], ['CA', 'Canada'], ['GB', 'United Kingdom'], ['AU', 'Australia'],
    ['NZ', 'New Zealand'], ['IE', 'Ireland'], ['DE', 'Germany'], ['FR', 'France'], ['NL', 'Netherlands'],
    ['CH', 'Switzerland'], ['SE', 'Sweden'], ['NO', 'Norway'], ['MX', 'Mexico'], ['BR', 'Brazil'],
    ['IN', 'India'], ['SG', 'Singapore'], ['HK', 'Hong Kong'], ['JP', 'Japan'], ['KR', 'South Korea'],
    ['PH', 'Philippines'], ['VN', 'Vietnam'], ['TH', 'Thailand'], ['KE', 'Kenya'], ['UG', 'Uganda'],
    ['SS', 'South Sudan'], ['SD', 'Sudan'], ['ET', 'Ethiopia'], ['NG', 'Nigeria'], ['ZA', 'South Africa'],
    ['AE', 'United Arab Emirates'], ['IL', 'Israel']
  ];

  function usd(cents) {
    return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  }

  function toCents(value) {
    var cleaned = String(value || '').replace(/[$,\s]/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
    return Math.round(Number(cleaned) * 100);
  }

  function grossUp(base) {
    var c = state.config;
    return Math.ceil((base + c.feeFixedCents) / (1 - c.feePercent / 100));
  }

  function frequency() {
    var checked = form.querySelector('input[name="frequency"]:checked');
    return checked ? checked.value : 'one-time';
  }

  function showError(el, message) {
    el.textContent = message;
    el.hidden = !message;
    if (message) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function setBusy(button, busy, label) {
    button.disabled = busy;
    if (busy) {
      button.dataset.label = button.textContent;
      button.textContent = label || 'Please wait…';
    } else if (button.dataset.label) {
      button.textContent = button.dataset.label;
    }
  }

  /* ---------- Step 1 wiring ---------- */

  function populate(config) {
    config.designations.forEach(function (d, i) {
      var opt = document.createElement('option');
      opt.value = d; opt.textContent = d;
      if (i === 0) opt.selected = true;
      els.designation.appendChild(opt);
    });

    config.presetAmounts.forEach(function (dollars) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'df-amount';
      b.dataset.cents = String(dollars * 100);
      b.textContent = '$' + dollars.toLocaleString('en-US');
      b.addEventListener('click', function () {
        selectPreset(b);
        els.amount.value = dollars.toLocaleString('en-US');
        updateFeeNote();
      });
      els.amounts.appendChild(b);
    });

    COUNTRIES.forEach(function (c) {
      var opt = document.createElement('option');
      opt.value = c[0]; opt.textContent = c[1];
      if (c[0] === 'US') opt.selected = true;
      els.country.appendChild(opt);
    });
  }

  function selectPreset(button) {
    Array.prototype.forEach.call(els.amounts.children, function (b) {
      b.classList.toggle('selected', b === button);
    });
  }

  function updateFeeNote() {
    var base = toCents(els.amount.value);
    if (base === null || base <= 0) {
      els.feeNote.textContent = '';
      return;
    }
    var fee = grossUp(base) - base;
    els.feeNote.textContent = '(adds ' + usd(fee) + ')';
  }

  els.amount.addEventListener('input', function () {
    var cents = toCents(els.amount.value);
    var match = null;
    Array.prototype.forEach.call(els.amounts.children, function (b) {
      if (Number(b.dataset.cents) === cents) match = b;
    });
    selectPreset(match);
    updateFeeNote();
  });

  els.designation.addEventListener('change', function () {
    var isSpecific = els.designation.selectedIndex > 0;
    els.designationDetail.hidden = !isSpecific;
    if (isSpecific) els.designationDetail.focus();
  });

  function collectGift() {
    return {
      amount: els.amount.value,
      frequency: frequency(),
      designation: els.designation.value,
      designationDetail: els.designationDetail.hidden ? '' : els.designationDetail.value,
      coverFees: els.coverFees.checked,
      donor: {
        name: els.name.value,
        email: els.email.value,
        phone: els.phone.value,
        address: {
          line1: els.line1.value,
          line2: els.line2.value,
          city: els.city.value,
          state: els.state.value,
          postal_code: els.postal.value,
          country: els.country.value
        }
      }
    };
  }

  function firstProblem(gift) {
    var requiredFields = [
      [els.amount, toCents(gift.amount) === null || toCents(gift.amount) < state.config.minAmountCents, 'Please enter a donation amount of at least ' + usd(state.config.minAmountCents) + '.'],
      [els.designationDetail, !els.designationDetail.hidden && !gift.designationDetail.trim(), 'Please tell us which project or partner you would like to support.'],
      [els.name, gift.donor.name.trim().length < 2, 'Please enter your name.'],
      [els.email, !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(gift.donor.email.trim()), 'Please enter a valid email address for your receipt.'],
      [els.line1, !gift.donor.address.line1.trim(), 'Please enter your street address.'],
      [els.city, !gift.donor.address.city.trim(), 'Please enter your city.'],
      [els.postal, !gift.donor.address.postal_code.trim(), 'Please enter your ZIP or postal code.']
    ];
    var problem = null;
    requiredFields.forEach(function (f) {
      f[0].setAttribute('aria-invalid', f[1] ? 'true' : 'false');
      if (f[1] && !problem) problem = f;
    });
    if (problem) {
      problem[0].focus();
      return problem[2];
    }
    return null;
  }

  async function continueToPayment() {
    showError(els.error, '');
    var gift = collectGift();
    var problem = firstProblem(gift);
    if (problem) { showError(els.error, problem); return; }

    setBusy(els.continueBtn, true, 'Preparing secure payment…');
    try {
      var res = await fetch(GIVING_API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(gift)
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.clientSecret) {
        throw new Error(data.error || 'We could not start your gift just now. Please try again.');
      }
      state.pending = { gift: gift, result: data };
      await mountPayment(data);
      showStep('pay');
    } catch (err) {
      showError(els.error, err.message || String(err));
    } finally {
      setBusy(els.continueBtn, false);
    }
  }

  /* ---------- Step 2: Stripe Payment Element ---------- */

  var appearance = {
    theme: 'stripe',
    variables: {
      colorPrimary: '#e8891c',
      colorText: '#1a1a2e',
      colorTextSecondary: '#6b7280',
      colorDanger: '#b91c1c',
      fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
      fontSizeBase: '15px',
      borderRadius: '10px',
      spacingUnit: '4px'
    },
    rules: {
      '.Input': { border: '2px solid #e5e7eb', boxShadow: 'none', padding: '12px 14px' },
      '.Input:focus': { borderColor: '#e8891c', boxShadow: '0 0 0 3px rgba(232, 137, 28, 0.15)' },
      '.Label': { fontWeight: '600', fontSize: '13.5px', color: '#1a1a2e' },
      '.Tab': { border: '2px solid #e5e7eb', boxShadow: 'none' },
      '.Tab--selected': { borderColor: '#e8891c', boxShadow: 'none' }
    }
  };

  async function mountPayment(data) {
    var hasPhone = !!(state.pending && state.pending.gift.donor.phone.trim());
    if (state.paymentElement) {
      state.paymentElement.destroy();
      state.paymentElement = null;
    }
    state.elements = state.stripe.elements({
      clientSecret: data.clientSecret,
      appearance: appearance,
      fonts: [{ cssSrc: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap' }]
    });
    state.paymentElement = state.elements.create('payment', {
      layout: 'tabs',
      // We already collected these on step 1 and pass them at confirmation.
      // Phone is optional on our form; when it is blank Stripe may ask for it
      // itself if a payment method needs one.
      fields: { billingDetails: { name: 'never', email: 'never', phone: hasPhone ? 'never' : 'auto', address: 'never' } },
      terms: { card: 'never' }
    });
    state.paymentElement.mount(els.paymentElement);

    var monthly = data.frequency === 'monthly';
    var to = data.designationDetail ? data.designation + ': ' + data.designationDetail : data.designation;
    els.summary.innerHTML = '';
    var strong = document.createElement('strong');
    strong.textContent = usd(data.totalCents) + (monthly ? ' every month' : ' one-time gift');
    var span = document.createElement('span');
    span.textContent = 'To ' + to + (data.feeCents > 0 ? ' · includes ' + usd(data.feeCents) + ' to cover processing fees' : '');
    els.summary.appendChild(strong);
    els.summary.appendChild(span);
    els.giveBtn.textContent = 'Give ' + usd(data.totalCents) + (monthly ? ' monthly' : '');
    els.recurringNote.hidden = !monthly;
    showError(els.payError, '');
  }

  async function confirmGift() {
    if (!state.pending) return;
    showError(els.payError, '');
    setBusy(els.giveBtn, true, 'Processing your gift…');
    var donor = state.pending.gift.donor;
    var address = {
      line1: donor.address.line1, city: donor.address.city,
      postal_code: donor.address.postal_code, country: donor.address.country
    };
    if (donor.address.line2) address.line2 = donor.address.line2;
    if (donor.address.state) address.state = donor.address.state;
    var billing = { name: donor.name, email: donor.email, address: address };
    if (donor.phone) billing.phone = donor.phone;

    var returnUrl = window.location.origin + window.location.pathname.replace(/[^/]*$/, '')
      + 'donate-thank-you.html?mode=' + encodeURIComponent(state.pending.result.mode);

    var result;
    try {
      result = await state.stripe.confirmPayment({
        elements: state.elements,
        confirmParams: {
          return_url: returnUrl,
          receipt_email: donor.email,
          payment_method_data: { billing_details: billing }
        }
      });
    } catch (err) {
      console.error('donate: confirmPayment threw', err);
      result = { error: { message: 'Something went wrong while starting the payment. Please try again, or contact us if it keeps happening.' } };
    }
    // On success Stripe has already redirected to the thank-you page.
    if (result && result.error) {
      showError(els.payError, result.error.message || 'Your payment could not be completed. Please check your card details and try again.');
      setBusy(els.giveBtn, false);
    }
  }

  function showStep(step) {
    state.step = step;
    els.stepGift.hidden = step !== 'gift';
    els.stepPay.hidden = step !== 'pay';
    var card = form.closest('.donate-form-card') || form;
    if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (state.step === 'gift') continueToPayment();
    else confirmGift();
  });

  els.editBtn.addEventListener('click', function () {
    showStep('gift');
    els.continueBtn.focus();
  });

  /* ---------- Boot ---------- */

  async function init() {
    try {
      var res = await fetch(GIVING_API, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error('config ' + res.status);
      var config = await res.json();
      if (!window.Stripe) throw new Error('Stripe.js did not load');
      state.config = config;
      state.stripe = window.Stripe(config.publishableKey);
      populate(config);
      form.hidden = false;
    } catch (err) {
      console.error('donate: giving unavailable', err);
      els.unavailable.hidden = false;
    }
  }

  init();
})();
