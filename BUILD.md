# Building a Play Store release

1. `npm install`
2. Create `android/keystore.properties` from `android/keystore.properties.example`
   (point `storeFile` at your upload keystore). Never commit it.
3. `npx cap sync android`
4. `cd android && ./gradlew bundleRelease`
5. Upload `android/app/build/outputs/bundle/release/app-release.aab`
   in Play Console -> Testing -> Internal testing -> Create new release.

Every upload needs a higher `versionCode` in `android/app/build.gradle`
(currently 4, version name 1.3).
