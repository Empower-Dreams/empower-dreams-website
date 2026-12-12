// Netlify Function behind the donate page (served at /api/donate).
//
//   GET  /api/donate  -> public config: publishable key, designations, fee assumptions
//   POST /api/donate  -> creates the Stripe payment for a gift and returns the
//                        client secret that donate.js uses to show the card fields
//
// A one-time gift becomes a Stripe PaymentIntent. A monthly gift becomes a
// Stripe Subscription whose first invoice is confirmed on the page. The
// frequency the donor picked is the only thing that decides between the two,
// so a monthly choice can never be charged as a one-time gift.
//
// Secrets come from environment variables (see .env.example). Card numbers
// never reach this function: Stripe collects them inside its own secure frame.

import Stripe from 'stripe';
import {
  configFromEnv, parseDonationRequest, giftMetadata, giftDescription,
} from '../lib/donate-helpers.mjs';

export const config = { path: '/api/donate' };

const PAYMENT_METHOD_TYPES = ['card'];

let stripeClient = null;
let monthlyProductId = process.env.STRIPE_MONTHLY_PRODUCT_ID || null;

function stripe() {
  if (!stripeClient) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
    stripeClient = new Stripe(key, {
      appInfo: { name: 'empowerdreams.org donate page', url: 'https://empowerdreams.org/donate.html' },
      maxNetworkRetries: 2,
    });
  }
  return stripeClient;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export default async function handler(req) {
  const cfg = configFromEnv();

  if (req.method === 'GET') {
    const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY;
    if (!publishableKey || !process.env.STRIPE_SECRET_KEY) {
      return json({ error: 'Online giving is not configured yet.' }, 503);
    }
    return json({
      publishableKey,
      currency: cfg.currency,
      designations: cfg.designations,
      presetAmounts: cfg.presetAmounts,
      minAmountCents: cfg.minAmountCents,
      maxAmountCents: cfg.maxAmountCents,
      feePercent: cfg.feePercent,
      feeFixedCents: cfg.feeFixedCents,
    });
  }

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Request body must be JSON.' }, 400);
  }

  const parsed = parseDonationRequest(body, cfg);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  const gift = parsed.gift;

  try {
    const customer = await findOrCreateCustomer(gift);
    const result = gift.frequency === 'monthly'
      ? await createMonthlyGift(gift, customer)
      : await createOneTimeGift(gift, customer);

    return json({
      ...result,
      baseCents: gift.baseCents,
      feeCents: gift.feeCents,
      totalCents: gift.totalCents,
      frequency: gift.frequency,
      designation: gift.designation,
      designationDetail: gift.designationDetail,
    });
  } catch (err) {
    console.error('donate: Stripe call failed', {
      type: err?.type, code: err?.code, message: err?.message, frequency: gift.frequency,
    });
    const friendly = err?.type === 'StripeCardError'
      ? err.message
      : 'We could not start your gift just now. Please try again in a moment, or contact us.';
    return json({ error: friendly }, 502);
  }
}

async function findOrCreateCustomer(gift) {
  const s = stripe();
  const { name, email, phone, address } = gift.donor;
  const fields = {
    name, email, address,
    ...(phone ? { phone } : {}),
    metadata: { source: 'empowerdreams.org donate page' },
  };
  const existing = await s.customers.list({ email, limit: 1 });
  if (existing.data.length) {
    return s.customers.update(existing.data[0].id, fields);
  }
  return s.customers.create(fields);
}

async function createOneTimeGift(gift, customer) {
  const s = stripe();
  const intent = await s.paymentIntents.create({
    amount: gift.totalCents,
    currency: 'usd',
    customer: customer.id,
    receipt_email: gift.donor.email,
    description: giftDescription(gift),
    metadata: giftMetadata(gift),
    // Cards only (Apple Pay and Google Pay ride along with cards). Adding
    // 'us_bank_account', 'cashapp' or 'link' here would offer those methods
    // too, once enabled in the Stripe dashboard.
    payment_method_types: PAYMENT_METHOD_TYPES,
  });
  return { mode: 'payment', clientSecret: intent.client_secret, paymentIntentId: intent.id };
}

async function createMonthlyGift(gift, customer) {
  const s = stripe();
  const product = await getMonthlyProductId();
  const subscription = await s.subscriptions.create({
    customer: customer.id,
    items: [{
      price_data: {
        currency: 'usd',
        product,
        unit_amount: gift.totalCents,
        recurring: { interval: 'month' },
      },
    }],
    payment_behavior: 'default_incomplete',
    payment_settings: {
      save_default_payment_method: 'on_subscription',
      payment_method_types: PAYMENT_METHOD_TYPES,
    },
    description: giftDescription(gift),
    metadata: giftMetadata(gift),
  });

  const clientSecret = await firstInvoiceClientSecret(subscription, gift);
  return { mode: 'subscription', clientSecret, subscriptionId: subscription.id };
}

/**
 * The client secret used to confirm a subscription's first invoice. Newer
 * Stripe API versions expose it as invoice.confirmation_secret; older ones
 * through invoice.payment_intent. Support both so an SDK upgrade cannot
 * silently break monthly giving.
 */
async function firstInvoiceClientSecret(subscription, gift) {
  const s = stripe();
  const invoiceId = typeof subscription.latest_invoice === 'string'
    ? subscription.latest_invoice
    : subscription.latest_invoice?.id;
  if (!invoiceId) throw new Error('Subscription has no first invoice');

  let invoice = null;
  for (const expand of [
    ['confirmation_secret', 'payments.data.payment.payment_intent'],
    ['confirmation_secret'],
    ['payment_intent'],
  ]) {
    try {
      invoice = await s.invoices.retrieve(invoiceId, { expand });
      break;
    } catch (err) {
      if (err?.type !== 'StripeInvalidRequestError') throw err;
    }
  }
  if (!invoice) throw new Error('Could not retrieve the first invoice');

  // Label the underlying payment so the Stripe dashboard shows the designation
  // on the charge itself, not only on the subscription.
  const piId = invoice.payments?.data?.[0]?.payment?.payment_intent?.id
    ?? (typeof invoice.payment_intent === 'string' ? invoice.payment_intent : invoice.payment_intent?.id);
  if (piId) {
    try {
      await s.paymentIntents.update(piId, { description: giftDescription(gift), metadata: giftMetadata(gift) });
    } catch (err) {
      console.warn('donate: could not label first invoice payment', err?.message);
    }
  }

  if (invoice.confirmation_secret?.client_secret) return invoice.confirmation_secret.client_secret;
  if (invoice.payment_intent) {
    const pi = typeof invoice.payment_intent === 'string'
      ? await s.paymentIntents.retrieve(invoice.payment_intent)
      : invoice.payment_intent;
    if (pi.client_secret) return pi.client_secret;
  }
  throw new Error('Could not obtain a client secret for the first invoice');
}

async function getMonthlyProductId() {
  if (monthlyProductId) return monthlyProductId;
  const s = stripe();
  const found = await s.products.search({ query: "active:'true' AND metadata['empower_dreams_role']:'monthly-gift'", limit: 1 });
  if (found.data.length) {
    monthlyProductId = found.data[0].id;
    return monthlyProductId;
  }
  const created = await s.products.create({
    name: 'Monthly Gift',
    description: 'Recurring monthly gift to Empower Dreams through empowerdreams.org',
    metadata: { empower_dreams_role: 'monthly-gift' },
  });
  monthlyProductId = created.id;
  return monthlyProductId;
}
