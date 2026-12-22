// 没有广告的版本（game.json 的 ads.enabled 为 false，app/build.gradle 的 GAME_ADS）：不依赖广告 SDK，
// 告诉脚本「这一版没有广告」（off），看广告的入口隐藏；万一还是收到请求，按没拉好回复。
package com.cocos.game;

import android.app.Activity;

import org.json.JSONObject;

final class GameAds {
    private GameAds() {}

    static void start(Activity act, JSONObject ads, boolean paused) {
        GameBridge.send("game.ads", "{\"ready\":false,\"off\":true}");
    }

    static void showRewarded(String placement) {
        GameBridge.send("game.rewarded", "{\"result\":\"not_ready\"}");
    }

    static void showInterstitial(String placement) {
        GameBridge.send("game.interstitial", "{}");
    }

    static void reloadInterstitial() {}

    static void banner(JSONObject msg) {}

    static void openPrivacyOptions() {}

    static void guard(JSONObject msg) {}
}
