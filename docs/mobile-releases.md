# Phone releases and over-the-air updates

The iPhone app ships two ways:

- **A build** (`eas build`): the installed app, with its native code. Needed for the first install, and again whenever native code or native config changes.
- **An update** (`eas update`): new JavaScript, styles and images for builds already installed. No App Store review and no new TestFlight version.

Each build listens on one **channel**, fixed when it's built, and only takes updates for its own **runtime version**.

| Path       | Build profile | Where it goes | EAS environment | Channel      | Build                             | Update                                         |
| ---------- | ------------- | ------------- | --------------- | ------------ | --------------------------------- | ---------------------------------------------- |
| Preview    | `preview`     | TestFlight    | `preview`       | `preview`    | `pnpm release:mobile:ios:preview` | `pnpm update:mobile:preview "What changed"`    |
| Production | `production`  | App Store     | `production`    | `production` | `pnpm release:mobile:ios`         | `pnpm update:mobile:production "What changed"` |

Run these from the repo root; an update needs its message in quotes. Each one runs `pnpm release:check` first and stops if it fails. An update is built with the same EAS environment as the builds on its channel, so it gets the same `EXPO_PUBLIC_` values.

Both build profiles go to TestFlight first (that's how App Store builds are delivered). The difference is the channel: a `preview` build only ever takes preview updates, so test there, then cut a `production` build for the App Store. Don't put a `preview` build up for App Store review.

## Runtime version: when an update is enough

`runtimeVersion` uses the `appVersion` policy: the runtime is `version` in `apps/mobile/app.json` (now `0.1.0`). An update reaches every build on its channel with the same version.

- **JS, styles, copy, images, bundled fonts:** publish an update.
- **Anything native:** a new or upgraded package with native code (`npx expo install` of an `expo-*` module, an Expo SDK upgrade), or a change to `app.json` plugins, permissions, icons, splash or bundle settings. **Raise `version` in `app.json` first** (e.g. `0.1.0` → `0.2.0`), then cut a new build. If you forget, the update would reach old builds that don't have the new native code, and they'd crash.

Build numbers are separate: EAS raises them on every `preview` and `production` build (`autoIncrement`, stored on expo.dev).

## Getting an update on the phone

Release builds start straight away with the version they already have and download a new update in the background. So after publishing:

1. Swipe the app away completely, then open it. It downloads the update.
2. Swipe it away and open it again. It now runs the update.

If it still looks old, check the runtime version and channel of the update on the expo.dev dashboard against the build.

## Cutting the first TestFlight version with updates

Builds made before this setup (the 0.1.0 builds from November) don't include `expo-updates` and will never update over the air. Testers need the new build once.

1. On a Mac with the repo, sign in once: `npx eas-cli@latest login` (account `marcuscmfan2`).
2. Check the `preview` environment's `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` on expo.dev. It must be a key for the Clerk instance the server accepts sign-ins from, or the app signs in but can't sync.
3. From the repo root: `pnpm release:mobile:ios:preview`. This runs an EAS cloud build (covered by the free plan's monthly builds) and sends it to App Store Connect. EAS asks for Apple sign-in or the App Store Connect API key the first time; that's yours to enter. If the month's free builds are used up, build on your Mac with Xcode instead, from `apps/mobile`: `npx eas-cli@latest build --profile preview --platform ios --local`, then `npx eas-cli@latest submit --profile preview --platform ios --path <the .ipa it made>`.
4. When App Store Connect has processed it (an email arrives), add it to your TestFlight testers and install it.
5. Prove the update path: change something visible in the JS (e.g. a line of copy), then `pnpm update:mobile:preview "Check updates"`. Open the app twice as above and check the change appears. Revert the change and publish again.

For the App Store, repeat steps 3–4 with `pnpm release:mobile:ios` once preview looks right, then submit that build for review in App Store Connect.

## Undoing a bad update

Publish a fixed update, or roll back on the dashboard or with `npx eas-cli@latest update:rollback` (run from `apps/mobile`). Rolling back to the embedded update returns builds to what shipped inside the app.
