// Monetization settings. Change these when your real AdMob account is ready.
const CONFIG = {
  // Public privacy policy (GitHub Pages from the docs/ folder). Also enter this URL in Play Console.
  PRIVACY_POLICY_URL: 'https://jpnoc.github.io/void-shards/privacy-policy.html',

  // TEST ADS ARE ON: every ad is a Google sample ad marked "Test Ad", safe to tap, and earns nothing.
  // To switch to real ads: set USE_TEST_ADS to false and ADMOB_REWARDED_ID to REAL_REWARDED_ID.
  APP_VERSION: '2.0',
  USE_TEST_ADS: true,
  ADMOB_REWARDED_ID: 'ca-app-pub-3940256099942544/5224354917', // Google's official test rewarded ad unit
  REAL_REWARDED_ID: 'ca-app-pub-8133533482418386/3215329348',  // Void Shards "Out of moves" rewarded unit
  // The AdMob *app* ID lives in android/app/src/main/AndroidManifest.xml (com.google.android.gms.ads.APPLICATION_ID).

  ECONOMY: {
    startCrystals: 300,
    startBoosters: { hammer: 1, shuffle: 1, defuse: 1 },
    winBase: 20,          // crystals for any win
    winPerStar: 10,       // plus this per star
    firstClearBonus: 30,  // extra the first time a sector is cleared
    adCrystals: 30,       // "watch ad for crystals" on the map
    adCrystalsPerDay: 5,
    dailyBase: 50,        // daily reward: 50, 60, 70 ... capped at day 7
    dailyStep: 10,
    continueCost: 200,    // +5 moves for crystals
    continueMoves: 5,
    prices: { hammer: 120, shuffle: 80, defuse: 150 },
  },
};
