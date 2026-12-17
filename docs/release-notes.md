# Release notes

Release notes are for practitioners, not developers. They say what changed in the app, in plain words, so someone deciding whether to update knows what they'll see.

Pushing a `v*` tag makes a draft GitHub Release (see `docs/tech-stack.md`) whose body starts from `.github/release-notes-template.md`. Replace it before publishing.

## How to write them

1. List the PRs merged since the previous release: `gh pr list --repo fenna-tech/kineo --state merged --search "merged:>YYYY-MM-DD" --limit 200`, or the compare view between the two tags. Read the PR descriptions and their Linear tasks for what users see.
2. Sort each user-visible change into one section:
   - **New:** something you can do that you couldn't before.
   - **Improved:** something that works or looks better.
   - **Fixed:** something that was broken and now isn't.
3. Leave out CI, tooling, refactors, tests, docs and agent setup. If infrastructure matters to users (where data is stored, backups, security), fold it into one **Under the hood** line. Drop the section if there's nothing.
4. Say which app when a change is on only one ("On the phone, …"). Leave it out when it's on both.

## Style

- One short sentence per bullet, about what the person sees or does: "Search boxes no longer autocorrect patient names", not "Set autoCorrect=off on search inputs".
- Name screens and buttons as the app does, in sentence case. Bold only a short lead-in on New items.
- No PR numbers, Linear keys, author names, file names or code terms.
- Plain, warm and short, like the app's own wording. Sentence case. No exclamation marks or em-dashes.
- Most important changes first in each section. Merge small related fixes into one bullet.
- Never mention patient data or real people; use made-up examples.

Edit the body with `gh release edit <tag> --notes-file <file>`. Don't change the draft or pre-release state unless asked.

## Unreleased

## 1.0.0

Kineō for desktop is now 1.0. From here on, the app keeps itself up to date.

### New

- **Automatic updates.** The app checks for a new version when it opens and every few hours, downloads it in the background, then shows Restart to update when it's ready. If you're on 0.1.6 or earlier, download 1.0.0 once by hand; after that, updates come to you.
- **Delete your account from the app.** Go to Settings › Delete account. Your account is set to be deleted in 90 days, and you can change your mind until then by signing in and choosing Keep my account.

### Improved

- The Help link for your data now reads Get a copy of your data. Deleting your account no longer needs an email to us.

## 0.1.6

### New

- **Your own word for people.** If Patients, Residents and Clients don't fit, pick Other in account setup or Settings › Practice profile and type your own, like member and members. The app uses it everywhere it names the people you see.

### Improved

- On desktop, Funding types now lives in Settings only, instead of also having its own place in the sidebar.
- On the phone, the Patients tab now uses your practice's word.

## 0.1.5

### New

- **Note suggestions.** On desktop, Settings has a new Note suggestions page. Download the suggestion model once, then turn suggestions on to get the rest of a sentence offered as you write. Everything stays on your computer.
