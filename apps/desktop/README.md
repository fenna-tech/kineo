# Kineō desktop

Tauri 2 + React + HeroUI. Run everything from the repo root.

## Setup

1. **Rust 1.96 or newer** (PowerSync needs it): `rustup update stable`.
2. **Clerk key:** create `apps/desktop/.env.local` (git-ignored) with your Clerk publishable key:

   ```
   VITE_CLERK_PUBLISHABLE_KEY=pk_test_…
   ```

   Find it in the Clerk dashboard under **Configure → API keys**. It's a publishable key, meant for app code, but keep it out of git anyway. Never put Clerk's secret key (`sk_…`) here.

3. In the Clerk dashboard: the settings in "Clerk dashboard settings" in `docs/tech-stack.md` (Native API, email code and password, open sign-up with legal consent, Google, and `kineo://sso-callback` and `https://www.getkineo.work/signed-in/` as redirect URLs). "Continue with Google" needs a bundled build to come back to the app (`pnpm tauri build --debug --bundles app`); `tauri dev` can't receive the link on macOS.

## Run

```bash
pnpm --filter @kineo/desktop dev
```

On a Mac, each dev build is signed with your Apple Development or Developer ID certificate before it starts (`src-tauri/scripts/dev-run.sh`), so after you click **Always Allow** once, the keychain stops asking after rebuilds. Without a certificate it runs unsigned and the keychain asks again after each rebuild. To pick a certificate, set `KINEO_DEV_SIGNING_IDENTITY` to its name from `security find-identity -v -p codesigning`.
