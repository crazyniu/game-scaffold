// 没有云存档的版本（game.json 的 android.playGamesProjectId 空着，app/build.gradle 的 GAME_CLOUD）：不带 Play 游戏服务 SDK，
// 什么也不做。卸载重装时只有系统的自动备份（AndroidManifest 的 allowBackup）
package com.cocos.game;

import android.app.Activity;

final class GameCloud {
    private GameCloud() {}

    static void init(Activity act) {}

    static void load() {}

    static void resume() {}

    static void save(String data, long progress, String replace) {}

    static void flush() {}

    static void signIn() {
        GameBridge.send("game.cloudsignin", "{\"asked\":false,\"ok\":false}");
    }
}
