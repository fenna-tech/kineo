# Kineō

**Simple notes and invoicing for solo physiotherapists.**

Kineō is a desktop and phone app for the two jobs that take the most time after a session: writing the visit note and sending the invoice. You open it, pick who you're seeing, write the note, and bill when you're ready.

> **Status: beta.** Kineō is still being built. During the beta, use made-up patient data only (see [Privacy and patient data](#privacy-and-patient-data)).

Website: [getkineo.work](https://getkineo.work)

## Why Kineō

Most clinic software is made for clinics with several practitioners, and comes with scheduling, insurance billing, reports and a lot of settings. If you work on your own, that's a lot of software to get a note written. Kineō does less, on purpose:

- **Notes and invoices are separate.** Write the note now and invoice later, or put several visits on one invoice.
- **Your patients handle payment.** Kineō makes a clear invoice; patients pay you and claim from their insurer themselves. Marking an invoice paid is for your own records.
- **Funded patients too.** A patient can be billed to a funder instead, with the reference details that funder needs.

Kineō is built for physiotherapists in British Columbia first.

## What it does

- **Visit notes:** write a note for each visit, start from your own note templates, and attach items from your price list. On desktop, optional note suggestions run on your own computer.
- **Invoices:** built from your price list, one or more visits per invoice, optional tax, preview, then download or share as a PDF. Track what's ready to invoice, waiting on payment and paid.
- **Funding:** set up funding types (who gets billed and which details go on the invoice), and send monthly invoices for care-home residents.
- **Your profile and invoice style:** choose what appears on your invoices, and set the logo, colour, font and footer on desktop.
- **Works offline:** everything saves on your device first and syncs when you're back online.

## Platforms

| Platform | Status                   |
| -------- | ------------------------ |
| Mac      | Beta, for testers        |
| iPhone   | Beta, through TestFlight |
| Android  | Beta, for testers        |
| Windows  | Not yet                  |

## Built with

- **Phone app:** [Expo](https://expo.dev) and React Native, with [HeroUI Native](https://heroui.com)
- **Desktop app:** [Tauri](https://tauri.app) and React, with [HeroUI](https://heroui.com)
- **Sign-in:** [Clerk](https://clerk.com)
- **Database and API:** self-hosted [Supabase](https://supabase.com) (Postgres) in Canada
- **Offline sync:** [PowerSync](https://www.powersync.com)
- **Language:** TypeScript throughout, with Rust for the desktop app's native side

## Project structure

```
apps/
  mobile/             Expo phone app
  desktop/            Tauri desktop app
  web/                The website (getkineo.work)
packages/
  shared/             Types, invoice maths and validation used by both apps
  data/               Local database schema and queries, and sync
  tokens/             Colours, spacing and type for both apps
  invoice-template/   The invoice layout, for preview and PDF
  config/             Shared TypeScript and Prettier settings
supabase/             Database schema, security rules, migrations and tests
infra/                The server setup
docs/                 Tech stack, brand, funding rules, release notes and legal pages
DESIGN.md             The visual design system
```

More detail on how it fits together: [docs/tech-stack.md](docs/tech-stack.md).

## Development

You need Node 22 or newer and pnpm. For the desktop app, Rust 1.96 or newer (`rustup update stable`); for the phone app, Xcode or Android Studio.

```bash
pnpm install
pnpm --filter @kineo/desktop dev   # desktop app, see apps/desktop/README.md
pnpm dev:mobile                    # phone app (Expo)
pnpm --filter @kineo/web dev       # website
```

Each app reads its Clerk publishable key from its own `.env.local` file, which stays out of git.

Before opening a pull request:

```bash
pnpm check          # type-check, lint and tests
pnpm format:check   # Prettier
pnpm test:db        # database security tests (needs Docker)
```

Only the Supabase anon key and the Clerk publishable key belong in app code. Secrets such as the Supabase service role key stay on the server.

## Privacy and patient data

Kineō stores personal health information, so privacy comes first.

- Each practitioner can only ever see their own patients, enforced by row-level security in the database.
- Patient data and backups are stored in Canada.
- Clerk handles sign-in and holds practitioner account details (name, email). Patient notes and invoices are never sent to Clerk.

**During the beta, please use made-up patient data only.** Before using Kineō with real patients, practitioners are responsible for meeting their own obligations under BC's _Personal Information Protection Act_ (PIPA) and their College's record-keeping standards. See the [Privacy policy](docs/legal/privacy.md) and [Terms of use](docs/legal/terms.md).

## Disclaimer

Kineō is a tool for notes and invoices. It isn't a medical device, doesn't give clinical advice, and doesn't replace professional judgement. It isn't affiliated with or endorsed by any College or insurer.

## Contributing and security

Kineō isn't taking outside code contributions yet. Bug reports and suggestions are welcome: please [open an issue](../../issues).

If you find a security problem, please don't open a public issue. Email [support@fenna.tech](mailto:support@fenna.tech) instead.

## Licence

Copyright © 2026 fenna.tech. All rights reserved. See [LICENSE](LICENSE).
