// 广告：Google Mobile Ads（AdMob）+ 用户同意（UMP，欧洲等地要先问）。game.json 的 ads.enabled 为 true 时编进包
// （app/build.gradle 的 GAME_ADS；关掉时用 ads/off 里的空实现，也不依赖广告 SDK）。由 GameBridge 转调，事件表见 platformNative.ts。
package com.cocos.game;

import android.app.Activity;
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
import com.google.android.ump.ConsentForm;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.FormError;
import com.google.android.ump.UserMessagingPlatform;

import org.json.JSONObject;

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
    private static final Handler main = new Handler(Looper.getMainLooper());
    /** The queued retry of each kind: taken back whenever a request goes out, so there is never a second one */
    private static final Runnable retryRewarded = GameAds::loadRewarded;
    private static final Runnable retryInterstitial = GameAds::loadInterstitial;
    /** 第几代缓存：改过广告同意就加一（dropAds），上一代发出去的加载请求、排着的重试回来了不认 */
    private static int generation;

    private GameAds() {}

    private static void send(String event, String json) {
        GameBridge.send(event, json);
    }

    /** game.init：记下广告位，先问同意（UMP），能请求广告了再启动 SDK、预加载 */
    static void start(Activity act, JSONObject ads) {
        activity = act;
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
        // The activity may be built anew in the same process: what the old one was asking is void, its form went with it
        asking = false;
        waiting = null;
        askConsent(false);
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

    /** Which question counts: the answer to an older one is dropped */
    private static int round;
    private static boolean asking;
    /** Loaded on a later try; shown when the script says that no level is on the screen (game.consentshow) */
    private static ConsentForm waiting;

    /**
     * Asks Google whether consent is needed here, has the form filled in if so, then starts the SDK. One question at a time.
     * When it fails the script says when to ask again (game.consentround, core/consentRetry.ts, docs/10 §5).
     * later: not the question of the start; nothing may come up now, a form is only loaded and waits
     */
    private static void askConsent(boolean later) {
        if (asking) return;
        asking = true;
        waiting = null;
        final int mine = ++round;
        ConsentInformation info = UserMessagingPlatform.getConsentInformation(activity);
        ConsentRequestParameters params = new ConsentRequestParameters.Builder().build();
        info.requestConsentInfoUpdate(activity, params,
            () -> {
                if (mine != round) return;
                boolean needed = info.getConsentStatus() == ConsentInformation.ConsentStatus.REQUIRED;
                if (!later) {
                    UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, e -> {
                        if (mine == round) roundOver("consent_form", e, needed);
                    });
                } else if (!needed) {
                    roundOver("consent_form", null, false);
                } else {
                    UserMessagingPlatform.loadConsentForm(activity, form -> {
                        if (mine != round) return;
                        asking = false;
                        waiting = form;
                        // Consent from before no longer counts: tells the script that no ad may be requested until the form is filled in
                        startSdk(info);
                        sendRound("waiting");
                    }, e -> {
                        if (mine == round) roundOver("consent_form", e, false);
                    });
                }
            },
            e -> {
                if (mine == round) roundOver("consent", e, false);
            });
        // Right after the call UMP answers from the last session (Google's guide): with consent from then, ads need not wait for the network
        if (!sdkStarted && info.canRequestAds()) startSdk(info);
    }

    /** The question is over: answered, or the update (consent) or the form (consent_form) ended with an error */
    private static void roundOver(String format, FormError error, boolean formShown) {
        asking = false;
        ConsentInformation info = UserMessagingPlatform.getConsentInformation(activity);
        if (error != null) reportFail(format, error.getErrorCode(), error.getMessage());
        // Ads in hand were loaded under the consent of before
        else if (formShown) dropAds();
        sendConsent(info);
        startSdk(info);
        sendRound(error == null ? "settled" : "failed");
    }

    private static void sendRound(String state) {
        send("game.consentround", "{\"state\":\"" + state + "\",\"ads\":" + eligible() + "}");
    }

    /** game.consentask: another try after a failure */
    static void askConsentAgain() {
        if (activity != null) askConsent(true);
    }

    /** game.consentshow: no level is on the screen, the form that waits may come up */
    static void showConsent() {
        if (activity == null || asking) return;
        ConsentForm form = waiting;
        waiting = null;
        if (form == null) {
            sendRound("failed");
            return;
        }
        // Answered in the privacy options meanwhile
        if (UserMessagingPlatform.getConsentInformation(activity).getConsentStatus() != ConsentInformation.ConsentStatus.REQUIRED) {
            roundOver("consent_form", null, false);
            return;
        }
        asking = true;
        final int mine = ++round;
        form.show(activity, e -> {
            if (mine == round) roundOver("consent_form", e, true);
        });
    }

    /** game.adsReload: the network or the player is back; requests what is missing now instead of after the pause (up to 5 minutes) */
    static void reload() {
        if (activity == null || !sdkStarted) return;
        rewardedRetry = RETRY_FIRST;
        interstitialRetry = RETRY_FIRST;
        loadRewarded();
        loadInterstitial();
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

    /** 手上的三种广告全丢掉（是按改之前的同意拉的）：激励视频、插屏、横幅，在路上的请求回来也不认。全屏广告正放着时不会走到这里 */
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
        if (rewardedUnit.isEmpty() || rewarded != null || rewardedLoading) return;
        // 同意被收回后，排队的重试不再发请求
        if (!eligible()) return;
        rewardedLoading = true;
        main.removeCallbacks(retryRewarded);
        final int asked = generation;
        RewardedAd.load(activity, rewardedUnit, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override
            public void onAdLoaded(@NonNull RewardedAd ad) {
                if (asked != generation) return;
                rewardedLoading = false;
                rewarded = ad;
                rewardedRetry = RETRY_FIRST;
                rewarded.setFullScreenContentCallback(new FullScreenContentCallback() {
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
                main.postDelayed(retryRewarded, wait * 1000L);
            }
        });
    }

    private static void loadInterstitial() {
        if (interstitialUnit.isEmpty() || interstitial != null || interstitialLoading) return;
        if (!eligible()) return;
        interstitialLoading = true;
        main.removeCallbacks(retryInterstitial);
        final int asked = generation;
        InterstitialAd.load(activity, interstitialUnit, new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
            @Override
            public void onAdLoaded(@NonNull InterstitialAd ad) {
                if (asked != generation) return;
                interstitialLoading = false;
                interstitial = ad;
                interstitialRetry = RETRY_FIRST;
                interstitial.setFullScreenContentCallback(new FullScreenContentCallback() {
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
                main.postDelayed(retryInterstitial, wait * 1000L);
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

    static void showRewarded() {
        if (!checkBeforeShow() || rewarded == null) {
            send("game.rewarded", "{\"result\":\"not_ready\"}");
            loadRewarded();
            return;
        }
        earned = false;
        rewarded.show(activity, reward -> earned = true);
    }

    static void showInterstitial() {
        if (!checkBeforeShow() || interstitial == null) {
            interstitialDone(false);
            return;
        }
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
        if (bannerShown) loadBanner();
        applyBanner();
    }

    private static void loadBanner() {
        if (bannerLoaded || bannerLoading) return;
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
                    applyBanner();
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
