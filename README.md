<img src="apps/desktop/src-tauri/icons/128x128.png" alt="kineō" width="64" height="64">

# kineō

Simple visit notes and invoicing for physiotherapists and other clinicians, on your computer and phone.

kineō does the two jobs that pile up after a session: writing the visit note and sending the invoice. Pick who you're seeing, write the note, and bill when you're ready. It's made for clinicians who run their own practice, starting with physiotherapists in British Columbia.

kineō is in beta and free while it's being built. [fenna.tech/apps/kineo](https://fenna.tech/apps/kineo)

## What it does

- Write a note for each visit, from scratch or from one of your own templates. On a computer, optional note suggestions run on your own machine.
- Put one or more visits on an invoice, pick items from your price list and add tax if you need it. Preview it, download or share it as a PDF, and mark it paid when the money comes in.
- Notes and invoices are separate, so you can write the note now and bill later. Saving a note never creates an invoice.
- Bill a funder instead of the patient, with the reference details the funder asks for, and send monthly invoices for care-home residents.
- Keep working offline. Everything saves on your device first and syncs between your computer and phone when you're back online.
- Choose what appears on your invoices, and set their logo, colour and font in the computer app.

Patients pay you and claim from their insurer themselves. kineō doesn't submit insurance claims.

## Get it

kineō is in beta.

| Platform            | How to get it                                                      |
| ------------------- | ------------------------------------------------------------------ |
| Mac, Windows, Linux | Download from the [install page](https://fenna.tech/apps/install)  |
| iPhone              | Join the public beta through TestFlight, from the same page        |
| Android             | For testers. Email [support@fenna.tech](mailto:support@fenna.tech) |

## Privacy

- Your patients' information is stored in Canada, and so are the backups.
- Each account can only ever see its own patients, and the database itself enforces this.
- Sign-in is handled by Clerk, which holds your name and email only. Notes and invoices never go to Clerk.

During the beta, please use made-up patient data. Read the [privacy policy](https://fenna.tech/apps/kineo/privacy) and [terms of use](https://fenna.tech/apps/kineo/terms).

kineō is a tool for notes and invoices. It isn't a medical device and doesn't give clinical advice.

## For developers

kineō is a TypeScript monorepo:

- Phone app: Expo and React Native, with HeroUI Native
- Computer app: Tauri and React, with HeroUI (Rust for the native side)
- Data: Postgres with Supabase, kept offline-first on each device with PowerSync
- Sign-in: Clerk

To run it locally you need Node 22 or newer and pnpm. The computer app also needs Rust 1.96 or newer; the phone app needs Xcode or Android Studio.

```bash
pnpm install
pnpm --filter @kineo/desktop dev   # computer app
pnpm dev:mobile                    # phone app
pnpm check                         # type check, lint and tests
```

Each app reads its Clerk publishable key from its own `.env.local`, which stays out of git. See [docs/](docs/) for the tech stack, design and release notes, and `apps/desktop/README.md` for the computer app's setup.

kineō isn't taking outside code contributions yet, but bug reports and ideas are welcome as [issues](https://github.com/fenna-tech/kineo/issues). If you find a security problem, please email [support@fenna.tech](mailto:support@fenna.tech) instead of opening an issue.

## Licence

Copyright © 2026 fenna.tech. All rights reserved. The code is public but isn't open source. See [LICENSE](LICENSE).
