// 没有 Play 游戏服务的版本（game.json 的 android.playGamesProjectId 空着，app/build.gradle 的 GAME_CLOUD）：没有排行榜和成就。
// 脚本那头看不到榜的编号时本来就不发这些事件；万一发了，读榜、登录、开成就界面照样回一句，免得脚本干等
package com.cocos.game;

import android.app.Activity;

final class GameRank {
    private GameRank() {}

    static void init(Activity act) {}

    static void resume() {}

    static void submit(String id, long score, long until, int avatar) {}

    static void achieve(String id, double percent) {}

    static void load(int req, String id, String span, int top) {
        GameBridge.send("game.rank", "{\"req\":" + req + ",\"status\":\"error\",\"rows\":[],\"me\":null}");
    }

    static void signIn() {
        GameBridge.send("game.ranksignin", "{\"ok\":false}");
    }

    static void showAchievements() {
        GameBridge.send("game.achieveshow", "{\"ok\":false}");
    }

    static void player() {
        GameBridge.send("game.player", "{\"status\":\"error\"}");
    }
}
