# Online giving on empowerdreams.org: how it works and how to run it

Version: 2026-12-13 rev 2

The donate page takes gifts directly through Stripe. There is no Jotform or other
form service in the path any more. This guide covers how the pieces fit together,
what has to be set up before it goes live, how to test it, and how to retire Jotform.

## 1. The pieces

| Piece | File | What it does |
|---|---|---|
| Donate page | `donate.html` | The form in the site's own design: frequency, designation, amount, cover-fees, donor details. |
| Page script | `donate.js` | Runs the two-step flow and shows Stripe's embedded card fields (Payment Element), styled to match the site. |
| Serverless function | `netlify/functions/donate.mjs` | Served at `/api/donate`, and reached from empowerdreams.org through `/api/give` (section 3.2). Creates the Stripe payment (one-time) or subscription (monthly) and returns the secret the page needs. |
| Shared logic | `netlify/lib/donate-helpers.mjs` | Validation, fee gross-up, metadata. Unit-tested by `npm test`. |
| Thank-you page | `donate-thank-you.html` | Where Stripe sends the donor after payment. Shows the amount and designation. |
| Netlify config | `netlify.toml` | Tells Netlify where the function lives and keeps repository plumbing off the public site. |

**The donor never leaves empowerdreams.org.** Card numbers are typed into a secure
frame that Stripe renders inside the page, so they never pass through the site or
the function. This keeps the site out of PCI scope in the same way a hosted form did.

**Monthly means monthly.** The frequency the donor picks is the only thing that
decides whether the function creates a one-time payment or a Stripe subscription.
There is no separate setting to keep in sync, which is what went wrong with Jotform.

## 2. What every gift records in Stripe

Each gift creates or updates a Stripe **Customer** (name, email, phone, mailing
address) and then either a **Payment** or a **Subscription**. Both carry this
metadata, visible in the Stripe dashboard on the payment itself:

- `frequency`: one-time or monthly
- `designation` and `designation_detail`: where the donor wants the gift applied
- `gift_amount`, `cover_fees`, `fee_amount`, `total_charged`
- `source`: empowerdreams.org donate page

The payment description reads, for example, "Monthly gift to Empower Dreams — Where
Most Needed", so it is readable in Stripe's lists and exports without opening the
record.

## 3. One-time setup before go-live

### 3.1 Stripe

1. Sign in to the Empower Dreams Stripe account.
2. **Developers > API keys.** You need the *Publishable key* and the *Secret key*.
   Use the **test mode** pair for testing and the **live mode** pair for production.
   Never paste the secret key anywhere except the Netlify environment variables or
   your own local `.env` file.
3. **Settings > Emails.** Turn on "Successful payments" receipts so one-time donors
   get a receipt automatically. Under **Settings > Billing > Subscriptions and emails**,
   turn on emails for successful and failed recurring payments so monthly donors are
   covered too.
4. **Settings > Payment methods.** Turn **Link** off. Link is Stripe's one-click wallet;
   when it is on, the card step on our page grows a "Save my information for faster
   checkout" box with email and phone fields and a "Bank" tab with a cash-back badge,
   which clutters the giving experience. With Link off the card step shows only the card
   fields, plus Apple Pay or Google Pay on devices that have them.
5. Optional but recommended: apply for Stripe's **nonprofit rate** (2.2% + 30¢
   instead of 2.9% + 30¢). If approved, set `STRIPE_FEE_PERCENT=2.2` in Netlify so
   the "cover processing fees" math matches.

### 3.2 Netlify

Two Netlify projects build the site, each from its own repository:

| Project | Netlify team | Builds from | Role |
|---|---|---|---|
| `empower-dreams-website` | Sedoro (Paul has no access) | the old org repository, `Empower-Dreams/empower-dreams-website` | Serves empowerdreams.org |
| `empowerdreams` | stopacar29's team (sign in to Netlify with GitHub **stopacar29**) | the primary repository, `stopacar55/empower-dreams-website` | Holds the Stripe keys and creates the payments |

A merge in the primary repository updates the giving service within minutes. The public donate page
changes only when `main` is copied to the org repository. See
[DEPLOYMENT-INSTRUCTIONS.md](../DEPLOYMENT-INSTRUCTIONS.md) for that step and for the plan to move
the domain to the `empowerdreams` project.

On empowerdreams.org the donate page calls `/api/give`. A rule in `netlify.toml`
passes that request to `https://empowerdreams.netlify.app/api/donate`, where the keys
are. The donor only ever sees empowerdreams.org. **Do not delete or rename the
`empowerdreams` project: online giving stops if it goes away.**

Set these on the `empowerdreams` project (**Project configuration > Environment
variables**):

| Variable | Required | Value |
|---|---|---|
| `STRIPE_SECRET_KEY` | yes | the live secret key (`sk_live_...`) |
| `STRIPE_PUBLISHABLE_KEY` | yes | the live publishable key (`pk_live_...`) |
| `STRIPE_FEE_PERCENT` | no | defaults to 2.9 |
| `STRIPE_FEE_FIXED_CENTS` | no | defaults to 30 |
| `STRIPE_MONTHLY_PRODUCT_ID` | no | leave unset; the function creates a "Monthly Gift" product the first time it needs one |

Mark the secret key as containing a secret value, and give both keys a value for the
**Production** deploy context only, so preview builds never hold live keys. (Both were cut back to
Production only on 2026-12-13.) The donate page on a pull request preview therefore shows the
"temporarily unavailable" notice, which is expected.

A changed variable takes effect at the next deploy. After that deploy, open the live donate page,
fill in the form and continue to the card step: the card fields appear only if the secret key works.
Stop there and nothing is charged, though Stripe keeps an incomplete payment for a day or so.

Until both required keys are set, the donate page shows a polite "temporarily
unavailable" notice instead of the form. Nothing breaks, but no gifts can be taken.

Once empowerdreams.org is served by the `empowerdreams` project itself, the pass-through is no
longer needed, though it keeps working. To simplify, change `/api/give` to `/api/donate` in
`donate.js` and `donate-thank-you.html`, then remove the rule from `netlify.toml`.

## 4. Testing locally

Prerequisites: Node 18 or newer and the Netlify CLI (`brew install netlify-cli`).

```bash
cp .env.example .env        # then put the TEST mode keys in .env
npm install
npm test                    # unit tests for validation and fee math, no keys needed
netlify dev --offline       # serves the site and the function at http://localhost:8888
```

Open <http://localhost:8888/donate.html> and run the checklist below with Stripe's
test cards. `4242 4242 4242 4242`, any future expiry, any CVC, any ZIP succeeds;
`4000 0000 0000 0002` is declined.

### Test checklist

Run this before go-live and again after any change to the donate page or function.
First run completed 2026-12-12 in Stripe test mode: items 1 through 7 passed (item 8
depends on the dashboard email settings in section 3.1).

1. **One-time gift, no fee cover.** $25, Where Most Needed. Stripe test dashboard shows
   a $25.00 payment with description "One-time gift to Empower Dreams — Where Most Needed".
2. **One-time gift, fee cover.** $100 with the box ticked. The page says "adds $3.30";
   Stripe shows $103.30 with `cover_fees: yes` in the metadata.
3. **Monthly gift.** $50, Monthly. Stripe shows an **active subscription** at $50.00 per
   month and a first payment of $50.00. This is the test that proves the old Jotform
   bug cannot recur. If it shows only a one-time payment, stop and investigate.
4. **Specific designation.** Choose "A specific project or partner" and type a name.
   The payment description ends with that name.
5. **Declined card.** Use the decline test card. The page shows the decline message
   inline and lets the donor try another card. No payment appears in Stripe.
6. **Edit gift.** From the payment step, click "Edit gift", change the amount, continue
   again. The new amount is what the Give button shows.
7. **Thank-you page.** After a successful test gift, the thank-you page shows the amount
   and the designation, and says "per month" for a monthly gift.
8. **Receipt email.** Stripe test mode sends receipts only if the email setting is on;
   check the Stripe "Emails" log for the test address.

## 5. Going live

1. Set the **live** keys on the `empowerdreams` project (section 3.2). Do this before
   merging, or the donate page shows the "temporarily unavailable" notice.
2. Merge the PR in the primary repository, then publish it as described in
   [DEPLOYMENT-INSTRUCTIONS.md](../DEPLOYMENT-INSTRUCTIONS.md). The merge updates the giving
   service and the publish step updates the page, each within a few minutes. Then open <https://empowerdreams.org/donate>
   and check that the form appears.
3. Make one real $1 gift each way (one-time and monthly), confirm both in the live
   Stripe dashboard, then refund the one-time gift and cancel the test subscription
   from the dashboard.
4. Only then retire Jotform (section 7).

## 6. Day-to-day operations

- **Seeing gifts:** Stripe dashboard > Payments. Filter or export by metadata
  `designation` for project-level reporting. Subscriptions live under Billing >
  Subscriptions.
- **Stopping or changing a monthly gift:** open the subscription in Stripe and cancel it,
  or update its price. The thank-you page tells donors to email
  info@empowerdreams.org to make changes.
- **Refunds:** from the payment in Stripe.
- **Year-end statements:** export Customers (for mailing addresses) and Payments
  (for amounts) from Stripe. Every donor who gave through the page has a Customer
  record keyed by email.
- **Abandoned attempts:** if a donor reaches the payment step and leaves, Stripe keeps an
  "incomplete" payment or subscription for about a day and then expires it. These are
  normal and need no action.

## 7. Retiring Jotform

Do these in order, and only after section 5 is complete.

1. **Export everything from Jotform.** Open the "Empower Dreams Giving" form, go to
   Submissions, and download all submissions as Excel or CSV. This is the only copy of
   the donor-entered details for past gifts; Stripe has the payment side only.
2. **Reconcile monthly donors.** In the export, filter Donation Frequency = Monthly.
   For each, check Stripe for an active subscription. Donors who chose Monthly but have
   no subscription were charged once only because of the Jotform bug; decide whether to
   contact them and invite them to set up a monthly gift on the new page.
3. **Confirm existing subscriptions keep running.** Subscriptions Jotform created live in
   Stripe, not Jotform, so they should continue after Jotform is closed. Verify in Stripe
   that each one is still active a month after the switch.
4. **Downgrade or cancel the Jotform plan.** Account > Billing. Downgrading to the free
   plan keeps the form history readable; cancelling the account deletes it, so export first.
5. Record the change in the ThirdPartyRelationships spreadsheet.

## 8. Known limits and possible next steps

- The page accepts **cards only** (with Apple Pay and Google Pay). Bank transfers (ACH),
  Cash App Pay and Amazon Pay can be offered later by adding them to
  `PAYMENT_METHOD_TYPES` in `netlify/functions/donate.mjs` and enabling them in the Stripe
  dashboard. ACH has lower fees but adds a bank-verification step for the donor.

- Customers are matched by email, so a donor who uses two email addresses gets two
  Customer records. Merge them in Stripe if it matters.
- There is no webhook. The site does not need one, because Stripe is the system of
  record. If you later want gifts to flow into a spreadsheet, mailing-list tool or
  thank-you letter process automatically, add a second function that receives Stripe
  webhook events.
- The designation list lives in `netlify/lib/donate-helpers.mjs`
  (`DEFAULT_CONFIG.designations`). To offer named projects, add them there; the first
  entry is the default and the only one that needs no detail text.
- Apple Pay and Google Pay appear automatically in the Payment Element on devices that
  support them, once the live domain is registered under Stripe's Payment method domains.
