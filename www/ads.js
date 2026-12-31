// Rewarded ads. Uses the native AdMob plugin inside the Android app; in a desktop browser it shows a
// fake 5-second "test ad" so the whole flow can be tried without a phone.
const Ads = (() => {
  const cap = window.Capacitor;
  const native = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  let AdMob = null;
  try { if (native) AdMob = cap.registerPlugin ? cap.registerPlugin('AdMob') : (cap.Plugins && cap.Plugins.AdMob) || null; }
  catch (e) { console.warn('AdMob plugin unavailable', e); }
  let initialized = false, canRequest = true, loading = null, loaded = false;
  // Safety lock: while USE_TEST_ADS is on, only Google's official test unit can ever be requested,
  // whatever ADMOB_REWARDED_ID says, so a test build can never show real ads.
  const GOOGLE_TEST_REWARDED = 'ca-app-pub-3940256099942544/5224354917';
  const adUnit = () => CONFIG.USE_TEST_ADS ? GOOGLE_TEST_REWARDED : CONFIG.ADMOB_REWARDED_ID;

  // Show the version and ad mode on the title screen, so testers can see which build they have.
  const info = document.getElementById('build-info');
  if (info) info.textContent = 'v' + (CONFIG.APP_VERSION || '?') + (CONFIG.USE_TEST_ADS ? ' · TEST ADS' : '');

  // Ads are loaded only when the player taps "Watch ad", never in the background. A loaded ad lives in
  // a hidden web view that shares the game's web engine, and while online it made the game's sound
  // crackle during play (airplane mode, with no ad loaded, was clean).
  let initPromise = null;
  function init() { return initPromise || (initPromise = doInit()); }
  async function doInit() {
    if (!AdMob || initialized) return;
    initialized = true;
    try {
      await AdMob.initialize({ initializeForTesting: CONFIG.USE_TEST_ADS });
      // GDPR / UK consent (Google UMP). Shows Google's consent form only where the law requires it.
      const info = await AdMob.requestConsentInfo();
      if (info.isConsentFormAvailable && info.status === 'REQUIRED') {
        const after = await AdMob.showConsentForm();
        canRequest = after.canRequestAds !== false;
      } else canRequest = info.canRequestAds !== false;
    } catch (e) { console.warn('AdMob init failed', e); }
  }

  function preload() {
    if (!AdMob || !canRequest || loaded || loading) return loading;
    loading = AdMob.prepareRewardVideoAd({ adId: adUnit(), isTesting: CONFIG.USE_TEST_ADS })
      .then(() => { loaded = true; })
      .catch(e => { console.warn('Rewarded ad failed to load', e); })
      .finally(() => { loading = null; });
    return loading;
  }

  function fakeAd() {
    return new Promise(resolve => {
      const el = document.createElement('div');
      el.className = 'fake-ad';
      el.innerHTML = '<div class="fake-ad-box"><small>TEST AD</small><h3>Your ad here</h3><p>Real ads appear in the Android app.</p><div class="fake-ad-count">5</div><button class="btn small ghost">CLOSE (no reward)</button></div>';
      document.body.appendChild(el);
      let n = 5;
      const cnt = el.querySelector('.fake-ad-count');
      const t = setInterval(() => { n--; cnt.textContent = n; if (n <= 0) { clearInterval(t); el.remove(); resolve(true); } }, 1000);
      el.querySelector('button').onclick = () => { clearInterval(t); el.remove(); resolve(false); };
    });
  }

  // Resolves true only if the player watched to the end and earned the reward.
  async function showRewarded() {
    if (!AdMob) return fakeAd();
    await init();
    if (!canRequest) return false;
    if (!loaded) await preload();
    if (!loaded) return false;
    loaded = false;
    try { await AdMob.showRewardVideoAd(); return true; }
    catch (e) { return false; }
    // no background preload of the next ad: it is fetched the next time the player asks for one
  }

  async function privacyOptions() {
    if (!AdMob) return false;
    await init();
    try { await AdMob.showPrivacyOptionsForm(); return true; } catch (e) { return false; }
  }

  return { init, showRewarded, privacyOptions, get native() { return native; }, isReady: () => !AdMob || loaded };
})();
