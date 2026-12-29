// 脚本和 Android 原生之间的桥，事件表见 assets/scripts/platform/platformNative.ts 的文件头（和 iOS 的 GameBridge.mm 同一组）。
// 广告在 GameAds：开着广告时是 app/ads/on 里的 AdMob 实现，关掉时是 app/ads/off 里的空实现（app/build.gradle 的 GAME_ADS）。
// 统计和崩溃报告在 GameFirebase：同样分 app/firebase/on 和 app/firebase/off（GAME_FIREBASE）。
// 充值在 GameIap（Google Play 结算）。
// 排行榜和成就在 GameRank（和 GameCloud 一起开关）。
// 云存档在 GameCloud：配了 Play 游戏服务时是 app/cloud/on 里的实现，没配时是 app/cloud/off 里的空实现（GAME_CLOUD）。
package com.cocos.game;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;

import com.cocos.lib.CocosHelper;
import com.cocos.lib.JsbBridgeWrapper;
import com.google.android.play.core.review.ReviewManager;
import com.google.android.play.core.review.ReviewManagerFactory;

import org.json.JSONException;
import org.json.JSONObject;

public final class GameBridge {
    private static Activity activity;

    private GameBridge() {}

    /** AppActivity.onCreate 里调一次：注册事件 */
    public static void setup(Activity act) {
        activity = act;
        GameFirebase.start(act);
        crashTest(act);
        JsbBridgeWrapper bridge = JsbBridgeWrapper.getInstance();
        bridge.addScriptEventListener("game.init", arg -> ui(() -> GameAds.start(activity, parse(arg).optJSONObject("ads"))));
        bridge.addScriptEventListener("game.rewarded", arg -> ui(GameAds::showRewarded));
        bridge.addScriptEventListener("game.interstitial", arg -> ui(GameAds::showInterstitial));
        bridge.addScriptEventListener("game.interload", arg -> ui(GameAds::reloadInterstitial));
        bridge.addScriptEventListener("game.banner", arg -> ui(() -> GameAds.banner(parse(arg))));
        bridge.addScriptEventListener("game.privacy", arg -> ui(GameAds::openPrivacyOptions));
        bridge.addScriptEventListener("game.consentask", arg -> ui(GameAds::askConsentAgain));
        bridge.addScriptEventListener("game.consentshow", arg -> ui(GameAds::showConsent));
        bridge.addScriptEventListener("game.adsReload", arg -> ui(GameAds::reload));
        // The back key on home: to the background, as the system does it with a first page; the game stays as it is
        bridge.addScriptEventListener("game.leave", arg -> ui(() -> activity.moveTaskToBack(true)));
        bridge.addScriptEventListener("game.review", arg -> ui(GameBridge::review));
        bridge.addScriptEventListener("game.web", arg -> ui(() -> web(parse(arg).optString("url", ""))));
        // 充值（GameIap）
        bridge.addScriptEventListener("game.iapload", arg -> ui(() -> GameIap.load(activity, parse(arg).optJSONArray("ids"))));
        bridge.addScriptEventListener("game.buy", arg -> ui(() -> GameIap.buy(parse(arg).optString("id", ""))));
        bridge.addScriptEventListener("game.iapdone", arg -> ui(() -> GameIap.done(parse(arg).optString("token", ""), parse(arg).optBoolean("keep", false))));
        bridge.addScriptEventListener("game.restore", arg -> ui(GameIap::restore));
        bridge.addScriptEventListener("game.vibrate", arg -> ui(() -> vibrate(parse(arg).optString("kind", "medium"))));
        // 统计、用户属性、脚本错误：不用切到界面线程
        bridge.addScriptEventListener("game.track", arg -> {
            JSONObject o = parse(arg);
            GameFirebase.track(o.optString("name", ""), o.optJSONObject("params"));
        });
        bridge.addScriptEventListener("game.userprop", arg -> {
            JSONObject o = parse(arg);
            GameFirebase.userProperty(o.optString("name", ""), o.optString("value", ""));
        });
        bridge.addScriptEventListener("game.error", arg -> {
            JSONObject o = parse(arg);
            GameFirebase.error(o.optString("message", ""), o.optString("stack", ""));
        });
        bridge.addScriptEventListener("game.cloudload", arg -> ui(GameCloud::load));
        bridge.addScriptEventListener("game.cloudsignin", arg -> ui(GameCloud::signIn));
        bridge.addScriptEventListener("game.cloudsave", arg -> {
            JSONObject o = parse(arg);
            String data = o.optString("data", "");
            long progress = o.optLong("progress", 0);
            String replace = o.optString("replace", "");
            ui(() -> GameCloud.save(data, progress, replace));
        });
        // 排行榜和成就（GameRank：Play 游戏服务，和云存档同一个项目；docs/01 第 4.14 节）
        bridge.addScriptEventListener("game.rankload", arg -> {
            JSONObject o = parse(arg);
            ui(() -> GameRank.load(o.optInt("req", -1), o.optString("id", ""), o.optString("span", "all"), o.optInt("top", 25)));
        });
        bridge.addScriptEventListener("game.ranksignin", arg -> ui(GameRank::signIn));
        bridge.addScriptEventListener("game.ranksubmit", arg -> {
            JSONObject o = parse(arg);
            ui(() -> GameRank.submit(o.optString("id", ""), o.optLong("score", 0), o.optLong("until", 0)));
        });
        bridge.addScriptEventListener("game.achieve", arg -> {
            JSONObject o = parse(arg);
            ui(() -> GameRank.achieve(o.optString("id", ""), o.optDouble("percent", 100)));
        });
    }

    /**
     * 测试崩溃报告（docs/10 第 5.1 节）：只有能调试的包（测试 APK）认，上架包不认。先关掉游戏，再带参数启动：
     * adb shell am start -n <包名>/com.cocos.game.AppActivity --es game_crash java（或 native）
     * 启动 5 秒后崩一次（等 Crashlytics 起来）：java 抛一个没人接的异常；native 给自己发 SIGSEGV，
     * 由 Crashlytics 的 NDK 部分收，和引擎 C++ 崩溃走同一条路。下次打开游戏时报告才传上去
     */
    private static void crashTest(Activity act) {
        if ((act.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0) return;
        Intent intent = act.getIntent();
        final String kind = intent == null ? null : intent.getStringExtra("game_crash");
        if (kind == null) return;
        intent.removeExtra("game_crash");
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if ("native".equals(kind)) android.os.Process.sendSignal(android.os.Process.myPid(), 11);
            else throw new RuntimeException("Test crash (game_crash=" + kind + ")");
        }, 5000);
    }

    // ---------------------------------------------------------------- 震动、网页

    private static void vibrate(String kind) {
        Vibrator v = (Vibrator) activity.getSystemService(Activity.VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        // 太短的震不出来（12 毫秒在华为上基本感觉不到，用户 2026-12-09）：轻 20、中 40、重 90
        int ms = "light".equals(kind) ? 20 : "heavy".equals(kind) ? 90 : 40;
        if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
        else v.vibrate(ms);
    }

    /** 在应用里打开网页：带上这一项，Chrome 等浏览器就用 Custom Tab 盖在游戏上面（同一个任务，返回键回来），不支持的照常开浏览器 */
    private static void web(String url) {
        if (!url.startsWith("https://")) return;
        Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        Bundle extras = new Bundle();
        extras.putBinder("android.support.customtabs.extra.SESSION", null);
        view.putExtras(extras);
        try {
            activity.startActivity(view);
        } catch (ActivityNotFoundException e) {
            // 手机上一个浏览器都没有
        }
    }

    // ---------------------------------------------------------------- 工具

    /** Play's own rating card: Play decides whether it shows (quota, only store installs) and never says */
    private static void review() {
        try {
            ReviewManager reviews = ReviewManagerFactory.create(activity);
            reviews.requestReviewFlow().addOnCompleteListener(request -> {
                if (request.isSuccessful()) reviews.launchReviewFlow(activity, request.getResult());
            });
        } catch (RuntimeException e) {
            // No Play Store on this device: no card
        }
    }

    private static void ui(Runnable r) {
        activity.runOnUiThread(r);
    }

    /** 回给脚本：脚本跑在游戏线程上，从那里发 */
    static void send(String event, String json) {
        CocosHelper.runOnGameThread(() -> JsbBridgeWrapper.getInstance().dispatchEventToScript(event, json));
    }

    private static JSONObject parse(String arg) {
        try {
            return new JSONObject(arg == null || arg.isEmpty() ? "{}" : arg);
        } catch (JSONException e) {
            return new JSONObject();
        }
    }
}
