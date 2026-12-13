# Empower Dreams website

Version: 2026-12-13

The source of <https://empowerdreams.org>. Brent Svor rebuilt the site from its Squarespace
original; Paul Staudacher now manages it.

**`stopacar55/empower-dreams-website` is the primary repository.** Make changes on a branch and
open the pull request here. The older `Empower-Dreams/empower-dreams-website` repository is kept
only because the live site still builds from it.

How a merged change reaches the live site: [DEPLOYMENT-INSTRUCTIONS.md](DEPLOYMENT-INSTRUCTIONS.md).

## Donate page

Online giving runs directly on Stripe: the form on `donate.html`, the script `donate.js`,
and the Netlify function in `netlify/functions/`. Setup, testing, go-live and the steps
to retire Jotform are in [docs/DONATIONS.md](docs/DONATIONS.md).
