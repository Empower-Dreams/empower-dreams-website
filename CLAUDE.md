# Empower Dreams website: project notes for Claude Code

Public website for the Empower Dreams nonprofit, <https://empowerdreams.org>. Paul manages it.
Static HTML, CSS and JavaScript with no build step, plus one Netlify function that powers the
donate page.

## Which repo is which (decided 2026-12-13)

- **`stopacar55/empower-dreams-website` is the primary repo** (`origin`). Branches, pull requests
  and merges all happen here. `stopacar29` and Brent (`IHR2026`) are contributors.
- **`Empower-Dreams/empower-dreams-website` is the old org repo** (`upstream`). Do not open pull
  requests there. It matters only because the live site still builds from its `main`.
- **Merging to `origin/main` updates the live giving service at once** (Netlify project
  `empowerdreams`), **but not the public pages.** Until the domain moves to that project, publishing
  the pages is a separate step that needs Paul's explicit yes each time.
  Steps: [DEPLOYMENT-INSTRUCTIONS.md](DEPLOYMENT-INSTRUCTIONS.md).
- Do not plan around Brent changing GitHub or Netlify settings.

## Standing rules

- Never commit or push directly to `origin/main`. Work on a `pas/<short-description>` branch and
  open a pull request with `--repo stopacar55/empower-dreams-website --base main`. (Without
  `--repo`, `gh` may pick the org repo.)
- Before any `git commit`, show `git status` and the diff, and wait for Paul's go-ahead.
- Never force-push.
- Treat both `main` branches as production: there is no staging site.
- Never commit `.env` or any Stripe key. This repo is public.
- Do not delete or rename the `empowerdreams` Netlify project: online giving depends on it.

## Layout

- `index.html`, `about.html`, `blog.html`, `donate.html`, `donate-thank-you.html`, `404.html`: pages
- `blog/`: one HTML file per post. Use the `add-blog-post` skill for new posts.
- `team/`, `images/`, `brand/`: team pages, images, logo files
- `styles.css` (sitewide), `pages.css` (inner pages), `main.js` (menu and scroll effects)
- `donate.js`, `netlify/`, `netlify.toml`: online giving. Read [docs/DONATIONS.md](docs/DONATIONS.md)
  before changing any of it.
- `CNAME`: left over from GitHub Pages. Netlify does not use it.

## Working on it

- Preview: `python3 -m http.server 8000`, or `netlify dev --offline` when the donate page matters.
- Tests: `npm test` (donation validation and fee math).
- Match the colors and type already in `styles.css`. Compress images before adding them.
- For copy changes, show Paul the proposed wording first.
