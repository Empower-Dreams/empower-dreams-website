# How to publish the Empower Dreams website

Version: 2026-12-13

## The short version

1. Changes are made and merged in **`stopacar55/empower-dreams-website`**, the primary repository.
2. The live site still builds from the old org repository, `Empower-Dreams/empower-dreams-website`.
   So after a merge, `main` is copied there. **That copy is what publishes the change.**
3. Once the domain moves to Paul's own Netlify project (last section), step 2 goes away and a merge
   publishes by itself.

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

## Publish it (interim step)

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

1. In Netlify, open the `empowerdreams` project and link it to
   `stopacar55/empower-dreams-website`, branch `main`. Confirm that the Stripe variables are still
   there and that <https://empowerdreams.netlify.app/donate> shows the giving form.
2. Open a Netlify support ticket asking them to release `empowerdreams.org` from the other team's
   project. Prove ownership with a TXT record named `verified-for-netlify` in the domain's GoDaddy
   DNS, with the value support asks for. Ask them to agree a time for the release.
3. As soon as it is released, add `empowerdreams.org` and `www.empowerdreams.org` to the
   `empowerdreams` project. Leave the Microsoft email records in GoDaddy alone.
4. Check the site, HTTPS and the giving form.
5. Update this guide, `CLAUDE.md`, the `add-blog-post` skill and `docs/DONATIONS.md`, and remove
   the `upstream` remote.

After step 1 and before step 3, the two projects build from different repositories: a merge updates
the giving service at once, while the public pages wait for the copy. Publish any donate-page change
straight after merging it.
