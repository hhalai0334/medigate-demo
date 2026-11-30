# MediGate demo

A React (Vite) site with all four MediGate apps and the Flow Lab for testing them. It uses the MediGate Design System (copied to `ds/`) and follows MediGate's locked workflow documents. There's no server: the backend is a mock that runs in the browser. Every hospital, person, plate, price and payment is made up.

| Address | App |
|---------|-----|
| `#/` | Start page |
| `#/lab` | **Flow Lab**: test flows from one screen |
| `#/visitor` | Visitor web |
| `#/desktop` | Desktop: entry, exit, pay station, parking office and device setup |
| `#/hospital` | Hospital Admin portal (6 roles) |
| `#/platform` | Super Admin portal (4 roles) |

**To sign in to a portal**, choose a person and press **Sign in without typing**. Or use the password `demo` and, if asked, the code `123456`. On devices, use the password, plus the code if asked. This sign-in is only for the demo and doesn't protect anything. Dashed boxes labelled "Demo" hold test controls, which aren't part of the product.

## Run it

You need Node.js 20 or later.

```
npm install
npm run dev
```

Then open http://localhost:4173. `npm run build` creates one self-contained page, `dist/index.html`, which also opens with a double-click.

## Publish to GitHub Pages

**The published site is public**, so anyone with the link can open it. On GitHub's free plan, the repository must be public too. The page asks search engines not to list it.

### Option A: publish automatically (recommended)

1. Create an empty repository on GitHub, without a README.
2. In this folder, run these commands with your own address:

   ```
   git init -b main
   git add .
   git commit -m "MediGate demo"
   git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
   git push -u origin main
   ```

3. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
4. Open **Actions**, choose **Publish to GitHub Pages** and press **Run workflow**. A run that started before step 3 may have failed, which is fine.

The site will be at `https://YOUR-NAME.github.io/YOUR-REPO/`. Each push to `main` runs the backend tests, then builds and publishes the site. The repository name can be anything, with no settings to change.

This folder must be the top level of the repository. Don't put it inside another folder, or GitHub won't find `.github/workflows/deploy.yml`.

### Option B: upload one file

1. Run `npm run build`, or use a copy of `index.html` that's already built.
2. Upload **`dist/index.html`** to the top level of a new repository. Don't use the `index.html` next to `package.json`: that's the source file, and it shows a blank page.
3. In **Settings > Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.

To update the site, upload a new `dist/index.html`.

## Data

Changes are saved in each visitor's own browser, so people don't see each other's changes. Tabs in the same browser stay in step. **Reset demo data** in the Flow Lab starts again. If a browser or preview blocks saved data, the apps still work, but changes are lost on refresh.

## Flow Lab

- **Vehicle journey:** entry, phone, pay station and exit
- **Staff and emergency:** parking office, exit and the hospital portal
- **Approvals:** two hospital users and MediGate
- **Hospital status:** suspend or disable a hospital and watch every app respond
- **Automated checks:** runs every backend flow on a separate copy of the data

The bar at the top moves the clock forward, stops the cloud, Moneris or email, fills the garage and resets the data. To break a device's equipment, open **Faults and connection** under it. For everything to fit at once, use a window at least 1,800 px wide. Narrower windows scroll.

## Tests

| Command | What it checks |
|---------|----------------|
| `npm test` | Backend rules, flow by flow |
| `npm run test:ui` | Clicks through the built site in Chrome, from a project address like GitHub Pages uses. Includes sign-in and other key forms when form submissions are blocked |
| `npm run test:screens` | Opens the main pages for every role, at desktop and phone widths |
| `node tests/strings.mjs --all` | Lists text that isn't in French yet |

The two browser tests need Google Chrome. The publishing workflow runs only `npm test`.

## Impeccable review

Two full reviews were done, each by independent reviewers (backend rules, hospital and platform flows, public screens and devices, and a detector and browser pass).

- The detector's only findings were Inter and Montserrat, which the design system specifies, so they were left.
- The second review found edge cases that are now fixed and tested: payments with no answer become "unknown" and need a staff check, a device that is revoked or retired releases what it held, a broken barrier takes an exit out of service, a decided exception can't be decided twice, product drafts don't change what is on sale, tariff and holiday inputs are validated, and a pass or permit link is only cleared by the ticket that holds it.
- Also fixed: High contrast hid the "Larger text" button label, the gate picture had an empty name, form errors are now announced, the parking office console has a `main` landmark, three screens showed English in French, and some footer touch targets are bigger.
- The fixes were checked by the test suites below. The reviewers did not look at the fixes a second time.

### Known gaps from the review

These were found and **not** fixed. They don't block the demo, but a production build should address them.

- Tabs don't link to their panels (`aria-controls`), and some tables lose column headers on phone layouts.
- No skip link, and the dialog background isn't `inert`.
- Some tap targets are 32 to 40 px, under the 44 px AAA size. Most are over 24 px.
- Device screens at 200% zoom on a short window need an inner scroll.
- The Flow Lab has several `main` landmarks because each embedded app has one.
- Typing in long lists gets slower as saved data grows, because the demo recalculates every fee. A real backend wouldn't do this.
- Dark mode isn't shipped.
- Offline permits and passes use the rules in the workflow documents, but a few offline combinations (the same permit at two offline lanes after a status change) are only partly modelled.

## Code

- `src/main.jsx`: start page and app switching
- `src/core/engine.js`: mock backend, with rules, permissions and fees. `seed.js` has the demo data, and `scenarios.js` has the flow checks.
- `src/ui/`: shared components and styles, built on design system tokens
- `src/apps/`: one file per app. `staff.jsx` is the Desktop staff console, and `hospital-config.jsx` has the portal's setup pages.

Use `Form` from `src/ui/kit.jsx` instead of a plain `<form>`, because some previews block browser form submissions.

## What's simulated or missing

- **Simulated:** sign-in, Moneris, cameras, gates, printers, scanners, the intercom, email and text, MFA, ticket signing and remote updates. None of the security is real. Don't enter real personal, card or password details.
- **Production platforms:** the workflow documents call for WPF (Desktop) and Angular (portals). This site is the UI and flow reference, not that production code.
- **Policy values:** prices, free time, exit time and fees are placeholders until the hospital supplies them.
- **French:** visitor screens, public device screens, sign-in and portal menus are in French. Most staff page text is still English. A translator needs to review all the French.
- **Logo:** only the version on a white background exists, so dark headers show the name as plain text. There's no dark theme.
- **Accessibility:** keyboard use, focus, labels and contrast were built in and partly tested. A full WCAG 2.1 AA audit with screen readers hasn't been done.
