// Pure helpers for the donate function. No Stripe calls here, so this file is
// unit-tested with `npm test` without any keys.

export const DEFAULT_CONFIG = Object.freeze({
  currency: 'usd',
  minAmountCents: 100,          // $1
  maxAmountCents: 5_000_000,    // $50,000 per online gift; larger gifts by check or wire
  presetAmounts: [50, 100, 250, 500, 1000],
  designations: [
    'Where Most Needed',
    'A specific project or partner',
  ],
  feePercent: 2.9,
  feeFixedCents: 30,
});

export function configFromEnv(env = process.env) {
  const pct = Number(env.STRIPE_FEE_PERCENT);
  const fixed = Number(env.STRIPE_FEE_FIXED_CENTS);
  return {
    ...DEFAULT_CONFIG,
    feePercent: Number.isFinite(pct) && pct >= 0 && pct < 50 ? pct : DEFAULT_CONFIG.feePercent,
    feeFixedCents: Number.isFinite(fixed) && fixed >= 0 ? Math.round(fixed) : DEFAULT_CONFIG.feeFixedCents,
  };
}

/** Dollars (number or string like "250" / "$1,250.50") to integer cents, or null. */
export function toCents(amount) {
  if (typeof amount === 'number') {
    return Number.isFinite(amount) ? Math.round(amount * 100) : null;
  }
  if (typeof amount !== 'string') return null;
  const cleaned = amount.replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

/**
 * Smallest charge such that, after Stripe keeps pct% + fixed cents, the
 * ministry nets at least `baseCents`.
 */
export function grossUp(baseCents, feePercent, feeFixedCents) {
  const rate = feePercent / 100;
  return Math.ceil((baseCents + feeFixedCents) / (1 - rate));
}

export function formatUsd(cents) {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clean(value, max) {
  if (value === undefined || value === null) return '';
  return String(value).trim().slice(0, max);
}

/**
 * Validate and normalise the JSON body posted by donate.js.
 * Returns { ok: true, gift } or { ok: false, error }.
 */
export function parseDonationRequest(body, config = DEFAULT_CONFIG) {
  if (!body || typeof body !== 'object') return fail('Request body must be JSON.');

  const baseCents = toCents(body.amount);
  if (baseCents === null) return fail('Please enter a valid donation amount.');
  if (baseCents < config.minAmountCents) {
    return fail(`The minimum online gift is ${formatUsd(config.minAmountCents)}.`);
  }
  if (baseCents > config.maxAmountCents) {
    return fail(`For gifts over ${formatUsd(config.maxAmountCents)}, please contact us to give by check or wire.`);
  }

  const frequency = body.frequency === 'monthly' ? 'monthly' : body.frequency === 'one-time' ? 'one-time' : null;
  if (!frequency) return fail('Please choose a one-time or monthly gift.');

  const designation = clean(body.designation, 80);
  if (!config.designations.includes(designation)) return fail('Please choose a giving designation.');
  const designationDetail = clean(body.designationDetail, 200);
  if (designation !== config.designations[0] && !designationDetail) {
    return fail('Please tell us which project or partner you would like to support.');
  }

  const coverFees = body.coverFees === true || body.coverFees === 'yes';
  const totalCents = coverFees ? grossUp(baseCents, config.feePercent, config.feeFixedCents) : baseCents;
  const feeCents = totalCents - baseCents;

  const donor = body.donor && typeof body.donor === 'object' ? body.donor : {};
  const name = clean(donor.name, 120);
  const email = clean(donor.email, 200).toLowerCase();
  if (name.length < 2) return fail('Please enter your name.');
  if (!EMAIL_RE.test(email)) return fail('Please enter a valid email address so we can send your receipt.');
  const phone = clean(donor.phone, 40);
  const a = donor.address && typeof donor.address === 'object' ? donor.address : {};
  const address = {
    line1: clean(a.line1, 200),
    line2: clean(a.line2, 200),
    city: clean(a.city, 100),
    state: clean(a.state, 100),
    postal_code: clean(a.postal_code, 20),
    country: clean(a.country, 2).toUpperCase() || 'US',
  };
  if (!address.line1 || !address.city || !address.postal_code) {
    return fail('Please enter your mailing address so we can send your year-end giving statement.');
  }
  if (!address.line2) delete address.line2;
  if (!address.state) delete address.state;

  return {
    ok: true,
    gift: {
      baseCents, totalCents, feeCents, coverFees, frequency,
      designation, designationDetail,
      donor: { name, email, phone, address },
    },
  };
}

function fail(error) {
  return { ok: false, error };
}

/** Metadata written onto the Stripe customer, payment and subscription. */
export function giftMetadata(gift) {
  return {
    source: 'empowerdreams.org donate page',
    frequency: gift.frequency,
    designation: gift.designation,
    designation_detail: gift.designationDetail || '',
    gift_amount: formatUsd(gift.baseCents),
    cover_fees: gift.coverFees ? 'yes' : 'no',
    fee_amount: formatUsd(gift.feeCents),
    total_charged: formatUsd(gift.totalCents),
  };
}

export function giftDescription(gift) {
  const what = gift.frequency === 'monthly' ? 'Monthly gift' : 'One-time gift';
  const to = gift.designationDetail ? `${gift.designation}: ${gift.designationDetail}` : gift.designation;
  return `${what} to Empower Dreams — ${to}`;
}
