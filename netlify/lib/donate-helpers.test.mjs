import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toCents, grossUp, parseDonationRequest, DEFAULT_CONFIG, giftDescription, configFromEnv } from './donate-helpers.mjs';

const donor = {
  name: 'Test Donor', email: 'donor@example.com', phone: '',
  address: { line1: '1 Main St', city: 'Boise', state: 'ID', postal_code: '83702', country: 'us' },
};

test('toCents accepts the ways people type dollars', () => {
  assert.equal(toCents('100'), 10000);
  assert.equal(toCents('$1,250.50'), 125050);
  assert.equal(toCents(25), 2500);
  assert.equal(toCents('12.345'), null);
  assert.equal(toCents('abc'), null);
  assert.equal(toCents(''), null);
});

test('grossUp leaves the ministry the intended amount after fees', () => {
  const total = grossUp(10000, 2.9, 30);        // $100 gift
  const fee = Math.round(total * 0.029) + 30;
  assert.ok(total - fee >= 10000, `net ${total - fee} should be >= 10000`);
  assert.equal(total, 10330);                    // $103.30
  assert.equal(grossUp(10000, 0, 0), 10000);
});

test('one-time gift without fee cover charges exactly the gift', () => {
  const r = parseDonationRequest({ amount: '250', frequency: 'one-time', designation: 'Where Most Needed', coverFees: false, donor });
  assert.equal(r.ok, true);
  assert.equal(r.gift.totalCents, 25000);
  assert.equal(r.gift.feeCents, 0);
  assert.equal(r.gift.donor.address.country, 'US');
  assert.equal(giftDescription(r.gift), 'One-time gift to Empower Dreams — Where Most Needed');
});

test('monthly frequency is carried through, which is the bug Jotform had', () => {
  const r = parseDonationRequest({ amount: 50, frequency: 'monthly', designation: 'Where Most Needed', coverFees: true, donor });
  assert.equal(r.ok, true);
  assert.equal(r.gift.frequency, 'monthly');
  assert.equal(r.gift.totalCents, grossUp(5000, DEFAULT_CONFIG.feePercent, DEFAULT_CONFIG.feeFixedCents));
  assert.match(giftDescription(r.gift), /^Monthly gift/);
});

test('specific project requires a detail line', () => {
  const bad = parseDonationRequest({ amount: 50, frequency: 'monthly', designation: 'A specific project or partner', donor });
  assert.equal(bad.ok, false);
  const good = parseDonationRequest({ amount: 50, frequency: 'monthly', designation: 'A specific project or partner', designationDetail: 'Solar Audio Bibles', donor });
  assert.equal(good.ok, true);
  assert.match(giftDescription(good.gift), /Solar Audio Bibles/);
});

test('rejects bad input with a human message', () => {
  assert.equal(parseDonationRequest(null).ok, false);
  assert.equal(parseDonationRequest({ amount: '0.50', frequency: 'one-time', designation: 'Where Most Needed', donor }).ok, false);
  assert.equal(parseDonationRequest({ amount: '100000', frequency: 'one-time', designation: 'Where Most Needed', donor }).ok, false);
  assert.equal(parseDonationRequest({ amount: '100', frequency: 'weekly', designation: 'Where Most Needed', donor }).ok, false);
  assert.equal(parseDonationRequest({ amount: '100', frequency: 'one-time', designation: 'Nope', donor }).ok, false);
  assert.equal(parseDonationRequest({ amount: '100', frequency: 'one-time', designation: 'Where Most Needed', donor: { ...donor, email: 'not-an-email' } }).ok, false);
  assert.equal(parseDonationRequest({ amount: '100', frequency: 'one-time', designation: 'Where Most Needed', donor: { ...donor, address: {} } }).ok, false);
});

test('fee settings come from the environment when valid', () => {
  assert.equal(configFromEnv({ STRIPE_FEE_PERCENT: '2.2', STRIPE_FEE_FIXED_CENTS: '30' }).feePercent, 2.2);
  assert.equal(configFromEnv({ STRIPE_FEE_PERCENT: 'junk' }).feePercent, DEFAULT_CONFIG.feePercent);
});
