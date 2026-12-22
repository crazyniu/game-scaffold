// 广告：Google Mobile Ads（AdMob）+ 用户同意（UMP，欧洲等地要先问）。game.json 的 ads.enabled 为 true 时编进包
// （app/build.gradle 的 GAME_ADS；关掉时用 ads/off 里的空实现，也不依赖广告 SDK）。由 GameBridge 转调，事件表见 platformNative.ts。
package com.cocos.game;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;

import androidx.annotation.NonNull;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

final class GameAds {
    private static Activity activity;
    private static String rewardedUnit = "";
    private static String interstitialUnit = "";
    private static String bannerUnit = "";
    private static RewardedAd rewarded;
    private static InterstitialAd interstitial;
    private static AdView banner;
    private static boolean earned;
    /** 加载失败后隔多久再试（秒）：15 秒起逐次加倍，最长 5 分钟；加载成功就重置。
     * 上架前和刚上架时填充很低、断网时也会失败，不重试的话这一局入口一直是灰的 */
    private static final int RETRY_FIRST = 15;
    private static final int RETRY_MAX = 300;
    private static int rewardedRetry = RETRY_FIRST;
    private static int interstitialRetry = RETRY_FIRST;
    private static int consentRetry = RETRY_FIRST;
    private static final Handler main = new Handler(Looper.getMainLooper());
    /** 第几代缓存：改过广告同意就加一（dropAds），上一代发出去的加载请求、排着的重试回来了不认 */
    private static int generation;

    private GameAds() {}

    private static void send(String event, String json) {
        GameBridge.send(event, json);
    }

    /** game.init：记下广告位，先问同意（UMP），能请求广告了再启动 SDK、预加载 */
    static void start(Activity act, JSONObject ads, boolean guardPaused) {
        activity = act;
        paused = guardPaused;
        resend();
        if (ads != null) {
            rewardedUnit = ads.optString("rewarded", "");
            interstitialUnit = ads.optString("interstitial", "");
            bannerUnit = ads.optString("banner", "");
        }
        // 没配激励视频广告位就当这一版没有广告：不问同意，看广告的入口隐藏
        if (rewardedUnit.isEmpty()) {
            send("game.ads", "{\"ready\":false,\"off\":true}");
            return;
        }
        askConsentThenStart();
    }

    static void openPrivacyOptions() {
        // 改完同意重新判断：原来不同意、现在同意了就初始化并拉广告。表单打不开（没网、这个地区不需要）回给脚本提示
        UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> {
            send("game.privacy", error == null ? "{\"ok\":true}" : "{\"ok\":false}");
            // 表单开过了，同意可能改了：改之前拉的广告不能再放，丢掉按新的重新拉
            if (error == null) dropAds();
            ConsentInformation info = UserMessagingPlatform.getConsentInformation(activity);
            sendConsent(info);
            startSdk(info);
        });
    }

    /** game.consent：这个用户要不要「隐私选项」入口（UMP 说需要才给，欧洲等地） */
    private static void sendConsent(ConsentInformation info) {
        boolean required = info.getPrivacyOptionsRequirementStatus() == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
        send("game.consent", required ? "{\"privacy\":true}" : "{\"privacy\":false}");
    }

    private static void askConsentThenStart() {
        ConsentInformation info = UserMessagingPlatform.getConsentInformation(activity);
        ConsentRequestParameters params = new ConsentRequestParameters.Builder().build();
        info.requestConsentInfoUpdate(activity, params,
            () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, formError -> {
                consentRetry = RETRY_FIRST;
                if (formError != null) reportFail("consent_form", formError.getErrorCode(), formError.getMessage());
                sendConsent(info);
                startSdk(info);
            }),
            requestError -> {
                reportFail("consent", requestError.getErrorCode(), requestError.getMessage());
                sendConsent(info);
                startSdk(info);
                // 问同意本身失败了（第一次打开时连不上 Google 等）：同意状态停在「未知」、请求不了广告。
                // 不再问的话这一局广告入口一直是灰的，要杀掉重开；隔一会儿再问，间隔和拉广告失败的重试一样
                if (!info.canRequestAds()) {
                    int wait = consentRetry;
                    consentRetry = Math.min(RETRY_MAX, consentRetry * 2);
                    main.postDelayed(GameAds::askConsentThenStart, wait * 1000L);
                }
            });
    }

    /** SDK 初始化过了 / 正在初始化（一个进程只初始化一次，issue #2） */
    private static boolean sdkStarted;
    private static boolean sdkStarting;

    private static void startSdk(ConsentInformation info) {
        if (!info.canRequestAds()) {
            // 用户没同意：这次请求不了广告，入口变灰；设置里的「隐私选项」还能改。
            // consent:false 让脚本那头插屏、横幅也停，之前发出的加载请求晚到的 ready 也不算
            send("game.ads", "{\"ready\":false,\"consent\":false}");
            return;
        }
        if (sdkStarted) {
            announceStarted();
            return;
        }
        // 正在初始化：回来时 announceStarted 按那时的同意报，这里不再发第二次
        if (sdkStarting) return;
        sdkStarting = true;
        MobileAds.initialize(activity, status -> main.post(() -> {
            sdkStarting = false;
            sdkStarted = true;
            announceStarted();
        }));
    }

    /**
     * SDK 起来了：插屏、横幅从这时起就能请求，不用等激励视频加载好（激励一直拉不到时插屏、横幅原来也被挡着）。
     * 隐私选项没打开成也会走到这里：激励视频可能早就拉好了，照实报，不然入口一直是灰的（拉好了就不会再拉、不会再报）。
     * 先按「现在」的同意再判断一次：初始化回来得晚，这中间用户在隐私选项里收回了同意的，不报 started（不然脚本会解除
     * consent:false、入口又亮起来），照旧报 consent:false；之后再同意，openPrivacyOptions 走 startSdk 直接报（issue #2）
     */
    private static void announceStarted() {
        if (!eligible()) {
            send("game.ads", "{\"ready\":false,\"consent\":false}");
            return;
        }
        send("game.ads", "{\"ready\":" + (rewarded != null) + ",\"started\":true}");
        loadRewarded();
        loadInterstitial();
    }

    /** 拉广告失败：告诉脚本是哪种广告、错误码，脚本记一条埋点（ad_load_fail），查「为什么没有广告」用 */
    private static void reportFail(String format, LoadAdError error) {
        reportFail(format, error.getCode(), error.getMessage());
    }

    /** format 还有 consent（问同意失败）、consent_form（同意弹窗出错） */
    private static void reportFail(String format, int code, String message) {
        String msg = JSONObject.quote(message == null ? "" : message);
        send("game.adfail", "{\"format\":\"" + format + "\",\"code\":" + code + ",\"msg\":" + msg + "}");
    }

    private static boolean rewardedLoading;
    private static boolean interstitialLoading;

    /** 能不能请求、展示广告 */
    private static boolean eligible() {
        return UserMessagingPlatform.getConsentInformation(activity).canRequestAds();
    }

    /** 手上的三种广告全丢掉（是按改之前的同意拉的）：激励视频、插屏、横幅，在路上的请求回来也不认。
     * The click guard can call this while a full screen ad is on screen: its callbacks still answer the script (they don't look at these fields) */
    private static void dropAds() {
        generation++;
        rewarded = null;
        interstitial = null;
        rewardedLoading = false;
        interstitialLoading = false;
        rewardedRetry = RETRY_FIRST;
        interstitialRetry = RETRY_FIRST;
        send("game.ads", "{\"ready\":false}");
        send("game.inter", "{\"ready\":false}");
        if (banner != null) dropBanner();
        else sendBannerSpace();
    }

    private static void loadRewarded() {
        // 已经有一条或正在加载就不重复请求（点了入口、到点重试可能同时触发）
        if (paused || rewardedUnit.isEmpty() || rewarded != null || rewardedLoading) return;
        // 同意被收回后，排队的重试不再发请求
        if (!eligible()) return;
        rewardedLoading = true;
        final int asked = generation;
        RewardedAd.load(activity, rewardedUnit, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override
            public void onAdLoaded(@NonNull RewardedAd ad) {
                if (asked != generation) return;
                rewardedLoading = false;
                rewarded = ad;
                rewardedRetry = RETRY_FIRST;
                final Watch watch = new Watch("rewarded");
                rewardedWatch = watch;
                rewarded.setFullScreenContentCallback(new FullScreenContentCallback() {
                    @Override
                    public void onAdShowedFullScreenContent() {
                        report(watch, "shown");
                    }

                    @Override
                    public void onAdClicked() {
                        report(watch, "click");
                    }

                    @Override
                    public void onAdDismissedFullScreenContent() {
                        send("game.rewarded", earned ? "{\"result\":\"done\"}" : "{\"result\":\"skipped\"}");
                        rewarded = null;
                        send("game.ads", "{\"ready\":false}");
                        loadRewarded();
                    }

                    @Override
                    public void onAdFailedToShowFullScreenContent(@NonNull AdError error) {
                        send("game.rewarded", "{\"result\":\"show_failed\"}");
                        rewarded = null;
                        send("game.ads", "{\"ready\":false}");
                        loadRewarded();
                    }
                });
                send("game.ads", "{\"ready\":true}");
            }

            @Override
            public void onAdFailedToLoad(@NonNull LoadAdError error) {
                if (asked != generation) return;
                rewardedLoading = false;
                rewarded = null;
                send("game.ads", "{\"ready\":false}");
                reportFail("rewarded", error);
                int wait = rewardedRetry;
                rewardedRetry = Math.min(RETRY_MAX, rewardedRetry * 2);
                main.postDelayed(() -> {
                    if (asked == generation) loadRewarded();
                }, wait * 1000L);
            }
        });
    }

    private static void loadInterstitial() {
        if (paused || interstitialUnit.isEmpty() || interstitial != null || interstitialLoading) return;
        if (!eligible()) return;
        interstitialLoading = true;
        final int asked = generation;
        InterstitialAd.load(activity, interstitialUnit, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
            @Override
            public void onAdLoaded(@NonNull InterstitialAd ad) {
                if (asked != generation) return;
                interstitialLoading = false;
                interstitial = ad;
                interstitialRetry = RETRY_FIRST;
                final Watch watch = new Watch("interstitial");
                interstitialWatch = watch;
                interstitial.setFullScreenContentCallback(new FullScreenContentCallback() {
                    @Override
                    public void onAdShowedFullScreenContent() {
                        report(watch, "shown");
                    }

                    @Override
                    public void onAdClicked() {
                        report(watch, "click");
                    }

                    @Override
                    public void onAdDismissedFullScreenContent() {
                        interstitialDone(true);
                    }

                    @Override
                    public void onAdFailedToShowFullScreenContent(@NonNull AdError error) {
                        interstitialDone(false);
                    }
                });
                send("game.inter", "{\"ready\":true}");
            }

            @Override
            public void onAdFailedToLoad(@NonNull LoadAdError error) {
                if (asked != generation) return;
                interstitialLoading = false;
                interstitial = null;
                send("game.inter", "{\"ready\":false}");
                reportFail("interstitial", error);
                int wait = interstitialRetry;
                interstitialRetry = Math.min(RETRY_MAX, interstitialRetry * 2);
                main.postDelayed(() -> {
                    if (asked == generation) loadInterstitial();
                }, wait * 1000L);
            }
        });
    }

    /** 展示前再查一次资格：缓存着广告、但这会儿已经请求不了了，丢掉并告诉脚本 */
    private static boolean checkBeforeShow() {
        // activity 还没有 = 广告没启动过，手上也没有广告
        if (activity == null || eligible()) return true;
        dropAds();
        send("game.ads", "{\"ready\":false,\"consent\":false}");
        return false;
    }

    static void showRewarded(String placement) {
        if (!checkBeforeShow() || rewarded == null) {
            send("game.rewarded", "{\"result\":\"not_ready\"}");
            loadRewarded();
            return;
        }
        earned = false;
        rewardedWatch.placement = placement;
        rewarded.show(activity, reward -> earned = true);
    }

    static void showInterstitial(String placement) {
        if (!checkBeforeShow() || interstitial == null) {
            interstitialDone(false);
            return;
        }
        interstitialWatch.placement = placement;
        interstitial.show(activity);
    }

    /** 插屏关掉了，或者没播成：告诉脚本，再拉下一条（先说没有了，免得脚本当还有一条） */
    private static void interstitialDone(boolean shown) {
        interstitial = null;
        send("game.inter", "{\"ready\":false}");
        send("game.interstitial", "{\"shown\":" + shown + "}");
        loadInterstitial();
    }

    /** game.interload：该弹的时候没拉好，催一次（不用等到重试的点） */
    static void reloadInterstitial() {
        if (activity != null) loadInterstitial();
    }

    // ---------------------------------------------------------------- Click guard (docs/01 §7.1)
    // The script counts and decides; this side reports every ad shown and every click, and stops all ads when told to.
    // The script sleeps while an ad covers the game and may be killed there, so each event is written to storage first
    // and sent again after the next game.init until the script confirms it (game.adguard).

    private static final String GUARD_PREFS = "game_ads";
    private static final String GUARD_KEY = "events";
    /** More than a pause ever needs; the oldest go first */
    private static final int GUARD_MAX = 200;
    private static boolean paused;
    private static Watch rewardedWatch;
    private static Watch interstitialWatch;
    private static Watch bannerWatch;
    private static String bannerPlacement = "";

    /** One ad: its own id, the same for every click on it */
    private static final class Watch {
        final String format;
        final String id = UUID.randomUUID().toString();
        String placement = "";
        int count;

        Watch(String format) {
            this.format = format;
        }
    }

    private static SharedPreferences guardPrefs() {
        return activity.getSharedPreferences(GUARD_PREFS, Context.MODE_PRIVATE);
    }

    private static JSONArray unconfirmed() {
        try {
            return new JSONArray(guardPrefs().getString(GUARD_KEY, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** commit, not apply: the player may swipe the game away right after the click */
    private static void keep(JSONArray events) {
        guardPrefs().edit().putString(GUARD_KEY, events.toString()).commit();
    }

    private static void report(Watch ad, String kind) {
        JSONObject e = new JSONObject();
        try {
            e.put("k", ad.id + "." + ad.count++);
            e.put("kind", kind);
            e.put("format", ad.format);
            e.put("ad", ad.id);
            e.put("placement", ad.placement);
            e.put("at", System.currentTimeMillis());
        } catch (JSONException x) {
            return;
        }
        JSONArray events = unconfirmed();
        events.put(e);
        while (events.length() > GUARD_MAX) events.remove(0);
        keep(events);
        send("game.adevent", e.toString());
    }

    private static void resend() {
        JSONArray events = unconfirmed();
        for (int i = 0; i < events.length(); i++) send("game.adevent", String.valueOf(events.opt(i)));
    }

    /** game.adguard {done: [k], paused} */
    static void guard(JSONObject msg) {
        if (activity == null) return;
        JSONArray done = msg.optJSONArray("done");
        if (done != null && done.length() > 0) {
            Set<String> ks = new HashSet<>();
            for (int i = 0; i < done.length(); i++) ks.add(done.optString(i));
            JSONArray left = new JSONArray();
            JSONArray events = unconfirmed();
            for (int i = 0; i < events.length(); i++) {
                JSONObject e = events.optJSONObject(i);
                if (e != null && !ks.contains(e.optString("k"))) left.put(e);
            }
            keep(left);
        }
        boolean on = msg.optBoolean("paused", false);
        if (on == paused) return;
        paused = on;
        if (on) {
            dropAds();
        } else if (sdkStarted && eligible()) {
            loadRewarded();
            loadInterstitial();
        }
    }

    // ---------------------------------------------------------------- 横幅

    /** 拉到过（自动刷新失败时上一条还在，照样能显示） */
    private static boolean bannerLoaded;
    private static boolean bannerLoading;
    /** 脚本这会儿要不要它露出来 */
    private static boolean bannerShown;

    /** game.banner：{load:true} 后台拉，不显示；{show:true | false} 显示 / 收起 */
    static void banner(JSONObject msg) {
        if (activity == null || bannerUnit.isEmpty()) return;
        if (msg.optBoolean("load", false)) {
            loadBanner();
            return;
        }
        bannerShown = msg.optBoolean("show", false);
        if (bannerShown) bannerPlacement = msg.optString("placement", "");
        if (bannerShown) loadBanner();
        applyBanner();
    }

    private static void loadBanner() {
        if (paused || bannerLoaded || bannerLoading) return;
        if (!eligible()) return;
        if (banner == null) {
            DisplayMetrics dm = activity.getResources().getDisplayMetrics();
            int widthDp = (int) (dm.widthPixels / dm.density);
            AdView view = new AdView(activity);
            banner = view;
            view.setAdUnitId(bannerUnit);
            view.setAdSize(AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(activity, widthDp));
            view.setVisibility(View.INVISIBLE);
            view.setAdListener(new AdListener() {
                @Override
                public void onAdLoaded() {
                    if (view != banner) return;
                    bannerLoading = false;
                    bannerLoaded = true;
                    // Also after every automatic refresh: a new ad
                    bannerWatch = new Watch("banner");
                    applyBanner();
                }

                @Override
                public void onAdClicked() {
                    if (view != banner || bannerWatch == null) return;
                    bannerWatch.placement = bannerPlacement;
                    report(bannerWatch, "click");
                }

                @Override
                public void onAdFailedToLoad(@NonNull LoadAdError error) {
                    if (view != banner) return;
                    bannerLoading = false;
                    reportFail("banner", error);
                    sendBannerSpace();
                }
            });
            FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
            activity.addContentView(banner, lp);
            // 导航条、手势条、刘海变了（切三键导航、分屏）：跟着挪
            ViewCompat.setOnApplyWindowInsetsListener(banner, (v, insets) -> {
                applyBanner();
                return insets;
            });
            watchWidth();
        }
        bannerLoading = true;
        banner.loadAd(new AdRequest.Builder().build());
    }

    private static boolean widthWatched;

    /** 窗口宽变了（折叠屏开合、分屏）：横幅是按原来的宽要的，丢掉，脚本下次要的时候按新的宽再拉 */
    private static void watchWidth() {
        View content = activity.findViewById(android.R.id.content);
        if (widthWatched || content == null) return;
        widthWatched = true;
        content.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> {
            if (or > ol && r - l != or - ol) main.post(GameAds::dropBanner);
        });
    }

    private static void dropBanner() {
        AdView view = banner;
        if (view == null) return;
        banner = null;
        bannerLoaded = false;
        bannerLoading = false;
        if (view.getParent() instanceof ViewGroup) ((ViewGroup) view.getParent()).removeView(view);
        view.destroy();
        sendBannerSpace();
    }

    /**
     * 摆好横幅：画面是无边框的（AppActivity），要自己让开底下的导航条、手势条和刘海，不然横幅压在导航条下面。
     * 没拉到时藏着（INVISIBLE 照样排版，尺寸量得到）；收起来时停掉自动刷新
     */
    private static void applyBanner() {
        if (banner == null) return;
        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) banner.getLayoutParams();
        int bottom = bottomInset();
        if (lp != null && lp.bottomMargin != bottom) {
            lp.bottomMargin = bottom;
            banner.setLayoutParams(lp);
        }
        boolean on = bannerShown && bannerLoaded && eligible();
        int vis = on ? View.VISIBLE : View.INVISIBLE;
        if (banner.getVisibility() != vis) {
            banner.setVisibility(vis);
            // 游戏画面是 SurfaceView：窗口在它上面留了一块「透明区」，系统不合成这一块，下面的游戏才露得出来。
            // 横幅盖在游戏上面，它占的那一条要从透明区里扣掉才看得见；透明区只在重新排版时重算，而 INVISIBLE ↔ VISIBLE 不触发排版。
            // 不补这一下：藏着拉到的横幅放出来时那一条还算透明，横幅画了也看不见，要等它自己刷新（换了里面的网页视图、排了一次版）才露出来
            banner.requestLayout();
        }
        if (bannerLoaded) {
            if (on) banner.resume();
            else banner.pause();
        }
        sendBannerSpace();
    }

    private static int bottomInset() {
        WindowInsetsCompat in = ViewCompat.getRootWindowInsets(activity.getWindow().getDecorView());
        if (in == null) return 0;
        Insets bars = in.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
        return bars.bottom;
    }

    /** 告诉脚本横幅的上沿离屏幕底边占屏幕高的几分之几；没拉到是 0 */
    private static void sendBannerSpace() {
        double space = 0;
        View content = activity.findViewById(android.R.id.content);
        AdSize size = banner == null ? null : banner.getAdSize();
        if (bannerLoaded && size != null && content != null && content.getHeight() > 0) {
            space = (size.getHeightInPixels(activity) + bottomInset()) / (double) content.getHeight();
        }
        send("game.banner", "{\"space\":" + space + "}");
    }
}
