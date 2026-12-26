# Void Shards

A dark, high-intensity match-3 puzzle game for Android. Swap shards, forge specials, and hold back the void.
It's built to be **harder than the usual match-3**:

- **Void Bombs** count down every move. Let one reach zero and you lose the level instantly.
- **Corruption** spreads to a neighbouring shard every turn you fail to destroy some of it.
- **Obsidian** (2 hits), **Frost** (1–2 layers), **Chains** (locked shards) and **holes** in the board.
- Six shard types from sector 4 onward, so fewer free cascades.
- Tight move limits. Hints only appear in the first four sectors.
- 20 sectors, with a boss sector every 5.

Specials: 4 in a row → **Beam**, L/T → **Nova**, 5 in a row → **Prism**. Swap two specials for combos:
Crossfire (beam + nova), Supernova (nova + nova), Total Erasure (prism + prism) and more.

Graphics are drawn on HTML5 Canvas with glow, particles, shockwaves, screen shake and a danger vignette.
**All audio is synthesized live** with Web Audio: a reverb'd SFX engine and an adaptive soundtrack that speeds up as the danger rises.
There are no third-party assets, so there are no licensing issues.

## Monetization

Free-to-play with optional rewarded ads and a soft currency. Every level can be beaten without paying.

- **Void Crystals 💎**: earned by winning (more for stars, a bonus on first clear), a daily reward with a 7-day streak, and up to 5 rewarded ads a day on the map.
- **Boosters** (bought with crystals, no move used): Hammer (smash one tile), Shuffle, Defuse (reset all bomb timers).
- **Out of moves**: watch one rewarded ad for +5 moves, or pay 200 💎 for +5 moves.
- **Store**: boosters for crystals. Crystal packs ($0.99–$9.99) are placeholders until Google Play Billing is added.
- All prices and amounts are in `www/config.js`.

Ads use [`@capacitor-community/admob`](https://github.com/capacitor-community/admob) with Google's UMP consent form (GDPR/UK), shown automatically where required. In a desktop browser a fake 5-second "test ad" stands in.

### Before publishing with real ads

1. Create an app in [AdMob](https://admob.google.com) and a **Rewarded** ad unit.
2. Put your **app ID** (`ca-app-pub-…~…`) in `android/app/src/main/AndroidManifest.xml` (`com.google.android.gms.ads.APPLICATION_ID`).
3. Put your **rewarded ad unit ID** (`ca-app-pub-…/…`) in `www/config.js` as `ADMOB_REWARDED_ID` and set `USE_TEST_ADS: false`.
4. In AdMob, set up the GDPR consent message (Privacy & messaging).
5. In Play Console: declare **Contains ads**, and in **Data safety** declare the advertising ID and device identifiers collected by the Google Mobile Ads SDK. A privacy policy URL is required.

Never tap your own real ads while testing: AdMob can ban the account. Keep `USE_TEST_ADS: true` until release.

## Privacy policy

`docs/privacy-policy.html` is the game's privacy policy, and `docs/data-safety.md` has ready-made answers for Play Console's Data safety, Ads and Target audience forms.

The contact email in the policy is jp@jpbcommerce.com.

To put the policy online for free with GitHub Pages:
1. On GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`, folder `/docs` → Save**.
2. After a minute it's live at `https://jpnoc.github.io/void-shards/privacy-policy.html`. Paste that URL into Play Console (**Policy → App content → Privacy policy**). The game links to it from the How to Play screen.

## Project layout

```
www/            the game (index.html, game.js, audio.js, levels.js, style.css)
assets/         source icon and splash (1024px / 2732px)
test/           automated tests
android/        Capacitor Android project (targetSdk 36)
capacitor.config.json
```

Edit levels in `www/levels.js`. Each level is an 8×8 character map (see the legend at the top of the file).

## Run in a browser

```bash
npx http-server www -p 8080 -c-1
```

Open http://localhost:8080. Use your browser's device toolbar to get a phone-shaped view.

## Test

Requirements: Node 22+, and Chrome or Edge. Run `npm install` once first.

```bash
pnpm test        # or: npm test (about a minute and a half)
```

- **Simulated play** (`test/levels.test.js`): a bot plays every level 60 to 200 times. It fails if a game crashes, freezes or leaves empty cells, or if a level has become clearly easier or harder than the win rate listed at the top of the file.
- **Real browser** (`test/browser.test.js`): plays a few moves on every level in Chrome or Edge, and fails on any error, blank board or missing score.

After changing a level's difficulty on purpose, measure its new win rate with `npm run sim -- 16 400` (level, games) and update the number in `test/levels.test.js`. The bot uses no boosters, so players win more often than it does.

The tests don't cover real ads, or heat, stutter and sound quality on a phone. Check those on a device.

## Build for Android

Requirements: Node 20+, JDK 21, and the Android SDK (install Android Studio, or the command-line tools with `platforms;android-36` and `build-tools;36.0.0`).

```bash
npm install
npx cap sync android
cd android && ./gradlew assembleDebug        # app/build/outputs/apk/debug/app-debug.apk
```

Install the APK on your phone to test it (`adb install app/build/outputs/apk/debug/app-debug.apk`).

### Signed release bundle for Google Play

1. Create an upload key once. **Back it up somewhere safe and never commit it.**
   ```bash
   keytool -genkeypair -v -keystore android/upload-key.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Copy `android/keystore.properties.example` to `android/keystore.properties` and fill in your passwords.
3. Build:
   ```bash
   npx cap sync android && cd android && ./gradlew bundleRelease
   ```
   Output: `android/app/build/outputs/bundle/release/app-release.aab`
4. For every update, bump `versionCode` (and `versionName`) in `android/app/build.gradle`.

## Publishing on Google Play

1. Create a Google Play Console developer account (one-time US$25 fee) and verify your identity.
2. App ID: `com.jpbcommerce.voidshards` (in `capacitor.config.json` and `applicationId`/`namespace` in `android/app/build.gradle`), matching the `com.jpbcommerce` prefix of your Spottr app. It can never change after the first upload.
3. Create the app, then fill in: store listing (512px icon, 1024×500 feature graphic, at least 2 phone screenshots), content rating questionnaire, target audience, data safety (this game collects no data) and a privacy policy URL.
4. Enrol in Play App Signing and upload the `.aab`.
5. **New personal developer accounts** must run a closed test with at least 12 testers for 14 consecutive days before they can apply for production access.
