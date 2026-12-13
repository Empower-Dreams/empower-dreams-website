# How to publish the Empower Dreams website

Version: 2026-12-13 rev 2

## The short version

1. Changes are made and merged in **`stopacar55/empower-dreams-website`**, the primary repository.
2. **A merge updates the giving service at once.** It runs on Paul's `empowerdreams` Netlify
   project, which builds from the primary repository (linked 2026-12-13).
3. The public pages still build from the old org repository, `Empower-Dreams/empower-dreams-website`.
   So after a merge, `main` is copied there. **That copy is what publishes the pages.**
4. Once the domain moves to Paul's own Netlify project (last section), step 3 goes away and a merge
   publishes everything by itself.

## Make a change

```bash
git checkout main
git fetch origin
git fetch upstream
git merge --ff-only origin/main
git checkout -b pas/<short-description>
# edit, review, commit
git push -u origin pas/<short-description>
gh pr create --repo stopacar55/empower-dreams-website --base main
```

`main` requires one approving review. Approve the pull request as `stopacar29`, then merge it.

**If the change touches the donate page or anything in `netlify/`,** publish it straight after
merging. Until then the giving service runs the new version while the public donate page is still
the old one.

Each merge also uses 15 of the 300 monthly credits on the Netlify Free plan. If the credits run out,
Netlify pauses the project until the next billing period, and online giving stops with it. Group
small changes into one pull request where you can.

## Publish the pages (interim step)

Publishing needs Paul's yes each time.

First check that the org repository has nothing the primary one lacks:

```bash
git fetch origin
git fetch upstream
git log --oneline origin/main..upstream/main
```

No output means it is safe to continue. If commits are listed, something was merged in the org
repository directly: bring those commits into the primary repository with a pull request first.

Then see what is about to go live, and copy it. The org repository accepts changes from
`stopacar29`, not `stopacar55`, so switch accounts for the push and switch back:

```bash
git log --oneline upstream/main..origin/main
gh auth switch --user stopacar29
git push upstream origin/main:main
gh auth switch --user stopacar55
```

Never add `--force`. If the push is refused, stop and repeat the check above.

The site updates within a few minutes. Open <https://empowerdreams.org> and look at what changed,
and open <https://empowerdreams.org/donate> to confirm that the giving form loads.

## Moving the domain to Paul's Netlify project

This removes the interim step. Brent is not needed.

1. **Done 2026-12-13:** the `empowerdreams` project is linked to `stopacar55/empower-dreams-website`,
   branch `main`. To open that project, sign in to Netlify with GitHub `stopacar29` and look for
   "stopacar29's team". The `stopacar55` login opens a different team.
2. Decide whether the Free plan's 300 credits are enough for the whole site, or upgrade first.
3. Open a Netlify support ticket asking them to release `empowerdreams.org` from the other team's
   project. Prove ownership with a TXT record named `verified-for-netlify` in the domain's GoDaddy
   DNS, with the value support asks for. Ask them to agree a time for the release.
4. As soon as it is released, add `empowerdreams.org` and `www.empowerdreams.org` to the
   `empowerdreams` project. Leave the Microsoft email records in GoDaddy alone.
5. Check the site, HTTPS and the giving form.
6. Update this guide, `CLAUDE.md`, the `add-blog-post` skill and `docs/DONATIONS.md`, and remove
   the `upstream` remote.
