// 没有 Play 游戏服务的版本（game.json 的 android.playGamesProjectId 空着，app/build.gradle 的 GAME_CLOUD）：没有排行榜和成就。
// The script sees no board ids then and sends none of these events; if one comes all the same, reading and signing in still get an answer
package com.cocos.game;

import android.app.Activity;

final class GameRank {
    private GameRank() {}

    static void init(Activity act) {}

    static void resume() {}

    static void submit(String id, long score, long until) {}

    static void achieve(String id, double percent) {}

    static void load(int req, String id, String span, int top) {
        GameBridge.send("game.rank", "{\"req\":" + req + ",\"status\":\"error\",\"rows\":[],\"me\":null}");
    }

    static void signIn() {
        GameBridge.send("game.ranksignin", "{\"ok\":false}");
    }
}
