// 云存档：Play 游戏服务 v2 的「已保存的游戏」（Saved Games，docs/04 第 6 节）。v2 打开游戏时自动登录，没有登录按钮；
// 玩家没有 Play 游戏账号、没登上时什么也不做，这时还有系统的自动备份（AndroidManifest 的 allowBackup）。
// game.json 的 android.playGamesProjectId 空着时用 cloud/off 里的空实现、不带 SDK（app/build.gradle 的 GAME_CLOUD）。
//
// 整份存档存在一个叫 save 的存档槽里，进度（关卡）写进槽的 progressValue：
// - 两台设备各自改过、云端起冲突时自己解（RESOLUTION_POLICY_MANUAL）：两份都先交给脚本（脚本挑好的那份、
//   另一份里有而这份不知道的充值并过来，Iap.carry；并过的会再推上来），云端留进度大的那份。不用 HIGHEST_PROGRESS：
//   那样 Play 游戏服务自己扔掉进度小的那份，里面要是有一笔充值，脚本就再也看不到了（#47）；
// - 上传前先看云端那份，比这次的好就不覆盖，把云端那份交给脚本（重装后刚开局写的第 1 关不会冲掉云端的进度）。
//   先比存档版本：云端那份是以后版本存的（version 大），这个旧客户端不管关卡都不覆盖，解冲突也留它。
//   正文读不出来不覆盖、不解冲突，稍后再试；正文是空的照常覆盖；云端那份一字不差是脚本给的 replace（脚本确认的坏档、
//   本机已经另存了）时照样覆盖，不然它进度大就一直挡着本机的备份。
// 每次写存档都会叫一次 save，这里攒 10 秒再传一次；切到后台（onPause）马上传。
package com.cocos.game;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.PlayGamesSdk;
import com.google.android.gms.games.SnapshotsClient;
import com.google.android.gms.games.snapshot.Snapshot;
import com.google.android.gms.games.snapshot.SnapshotMetadataChange;
import com.google.android.gms.tasks.Task;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

final class GameCloud {
    private static final String TAG = "GameCloud";
    private static final String SLOT = "save";
    private static final long DEBOUNCE_MS = 10_000;
    private static final long RETRY_MS = 60_000;
    /** 一次开槽最多解几回冲突（解完又冒出新的冲突就再解，防止死循环） */
    private static final int MAX_RESOLVE = 5;

    private static Activity activity;
    /** 查过登录了没有（查完之前来的上传先攒着） */
    private static boolean checked;
    private static boolean signedIn;
    /** 正在开存档槽（读或写），同一时间只做一件 */
    private static boolean busy;
    /** 等着上传的最新一份 */
    private static String pending;
    private static long pendingProgress;
    /** 等着上传的那份带的 replace：云端那份正好是它就照样覆盖 */
    private static String pendingReplace;

    private static final Handler handler = new Handler(Looper.getMainLooper());
    private static final Runnable flushTask = GameCloud::flush;

    private GameCloud() {}

    /** AppActivity.onCreate 里调 */
    static void init(Activity act) {
        activity = act;
        PlayGamesSdk.initialize(act);
    }

    private static SnapshotsClient client() {
        return PlayGames.getSnapshotsClient(activity);
    }

    /** game.cloudload：等自动登录的结果，登上了就读云端那份交给脚本，再把攒着的上传传掉 */
    static void load() {
        PlayGames.getGamesSignInClient(activity).isAuthenticated().addOnCompleteListener(t -> {
            checked = true;
            signedIn = t.isSuccessful() && t.getResult().isAuthenticated();
            if (!signedIn) {
                Log.i(TAG, "没登上 Play 游戏，不用云存档");
                pending = null;
                return;
            }
            busy = true;
            openSlot(new Opened() {
                @Override
                public void ok(Snapshot snap) {
                    sendContents(snap);
                    client().discardAndClose(snap).addOnCompleteListener(d -> done());
                }

                @Override
                public void fail(Exception e) {
                    Log.w(TAG, "读云存档失败", e);
                    done();
                }
            });
        });
    }

    /** game.cloudsave：攒着，10 秒内没有新的再传 */
    static void save(String data, long progress, String replace) {
        if (data == null || data.isEmpty()) return;
        if (checked && !signedIn) return;
        pending = data;
        pendingProgress = progress;
        pendingReplace = replace;
        handler.removeCallbacks(flushTask);
        handler.postDelayed(flushTask, DEBOUNCE_MS);
    }

    /** 马上传攒着的那份（切到后台时 AppActivity.onPause 调） */
    static void flush() {
        handler.removeCallbacks(flushTask);
        if (!signedIn || busy || pending == null) return;
        final String data = pending;
        final long progress = pendingProgress;
        final String replace = pendingReplace;
        pending = null;
        pendingReplace = null;
        busy = true;
        openSlot(new Opened() {
            @Override
            public void ok(Snapshot snap) {
                // 云端那份的正文读不出来：不知道里面是什么，不覆盖，稍后再试
                String stored;
                try {
                    stored = contents(snap);
                } catch (IOException e) {
                    Log.w(TAG, "读云存档内容失败，先不覆盖", e);
                    client().discardAndClose(snap);
                    requeue(data, progress, replace);
                    return;
                }
                // 云端那份更好：不覆盖，交给脚本挑（脚本请换掉的那份除外；以后版本存的那份谁也不能换）
                if (cloudBetter(snap, stored, data, progress) && (newerVersion(stored, data) || !isReplace(stored, replace))) {
                    send(stored);
                    client().discardAndClose(snap).addOnCompleteListener(d -> done());
                    return;
                }
                if (!snap.getSnapshotContents().writeBytes(data.getBytes(StandardCharsets.UTF_8))) {
                    client().discardAndClose(snap);
                    requeue(data, progress, replace);
                    return;
                }
                SnapshotMetadataChange change = new SnapshotMetadataChange.Builder()
                        .setProgressValue(progress)
                        .setDescription("Level " + progress)
                        .build();
                client().commitAndClose(snap, change).addOnCompleteListener(c -> {
                    if (c.isSuccessful()) done();
                    else {
                        Log.w(TAG, "上传云存档失败，稍后再传", c.getException());
                        requeue(data, progress, replace);
                    }
                });
            }

            @Override
            public void fail(Exception e) {
                Log.w(TAG, "开云存档失败，稍后再传", e);
                requeue(data, progress, replace);
            }
        });
    }

    private interface Opened {
        void ok(Snapshot snap);

        void fail(Exception e);
    }

    /** 开存档槽；有冲突就自己解完再交出去 */
    private static void openSlot(Opened cb) {
        client().open(SLOT, true, SnapshotsClient.RESOLUTION_POLICY_MANUAL).addOnCompleteListener(o -> opened(o, cb, 0));
    }

    /**
     * 开出来是冲突：云端那份、另一台设备的那份都先交给脚本（脚本挑好的那份，另一份里的充值并过来；并过的会再推上来），
     * 云端留存档版本新的那份，版本一样留进度大的（一样大留后存的），再接着开。
     * 有一份正文读不出来就先不解：解了那份就再也拿不回来，冲突留在云端，下回开槽再来
     */
    private static void opened(Task<SnapshotsClient.DataOrConflict<Snapshot>> o, Opened cb, int round) {
        if (!o.isSuccessful()) {
            cb.fail(o.getException());
            return;
        }
        SnapshotsClient.DataOrConflict<Snapshot> r = o.getResult();
        if (!r.isConflict()) {
            cb.ok(r.getData());
            return;
        }
        SnapshotsClient.SnapshotConflict c = r.getConflict();
        if (c == null || round >= MAX_RESOLVE) {
            cb.fail(null);
            return;
        }
        Snapshot server = c.getSnapshot();
        Snapshot other = c.getConflictingSnapshot();
        String ts;
        String to;
        try {
            ts = contents(server);
            to = contents(other);
        } catch (IOException e) {
            cb.fail(e);
            return;
        }
        send(ts);
        send(to);
        Snapshot keep = better(other, to, server, ts) ? other : server;
        client().resolveConflict(c.getConflictId(), keep).addOnCompleteListener(n -> opened(n, cb, round + 1));
    }

    /**
     * a（正文 ta）是不是比 b（正文 tb）好：存档版本新的好（以后版本存的要留在云端，旧客户端读不了也不能丢）；
     * 版本一样关卡大的好，一样大后存的好（和 cloudBetter、脚本的 PlayerData.compareCloud 同一个规则）
     */
    private static boolean better(Snapshot a, String ta, Snapshot b, String tb) {
        if (version(ta) != version(tb)) return version(ta) > version(tb);
        long pa = a.getMetadata().getProgressValue();
        long pb = b.getMetadata().getProgressValue();
        if (pa != pb) return pa > pb;
        return savedAt(ta) > savedAt(tb);
    }

    /** 这次没传成：没有更新的一份等着就放回去，一分钟后再试 */
    private static void requeue(String data, long progress, String replace) {
        busy = false;
        if (pending == null) {
            pending = data;
            pendingProgress = progress;
            pendingReplace = replace;
        }
        handler.removeCallbacks(flushTask);
        handler.postDelayed(flushTask, RETRY_MS);
    }

    /** 一件做完：有攒着的就接着传 */
    private static void done() {
        busy = false;
        if (pending != null) {
            handler.removeCallbacks(flushTask);
            handler.postDelayed(flushTask, DEBOUNCE_MS);
        }
    }

    /**
     * 云端那份（正文 stored）是不是比要传的这份好：
     * - 正文是空的（读成功了、什么也没有）：没什么可丢的，不算好（不然元数据里的关卡大，就一直挡着）；
     * - 以后版本存的：算好，这个旧客户端不能盖掉它；
     * - 关卡大的好（progressValue，没写过是 -1），关卡一样后存的好
     *   （和脚本的 PlayerData.compareCloud 同一个规则；只比关卡的话，同一关时旧设备的旧档会冲掉后存的那份）
     */
    private static boolean cloudBetter(Snapshot snap, String stored, String data, long progress) {
        if (stored.isEmpty()) return false;
        if (newerVersion(stored, data)) return true;
        long cloud = snap.getMetadata().getProgressValue();
        if (cloud != progress) return cloud > progress;
        return savedAt(stored) > savedAt(data);
    }

    /** 云端那份是不是以后版本存的（存档结构的 version 比要传的这份大） */
    private static boolean newerVersion(String stored, String data) {
        return version(stored) > version(data);
    }

    /** 云端那份是不是一字不差就是脚本请换掉的那份 */
    private static boolean isReplace(String stored, String replace) {
        return replace != null && !replace.isEmpty() && replace.equals(stored);
    }

    /** 存档结构的版本（version）：读不出来算 0 */
    private static long version(String text) {
        try {
            return text.isEmpty() ? 0 : new JSONObject(text).optLong("version", 0);
        } catch (JSONException e) {
            return 0;
        }
    }

    /** 存档里记的存的时刻（毫秒）：读不出来算 0 */
    private static long savedAt(String text) {
        try {
            return text.isEmpty() ? 0 : new JSONObject(text).optLong("savedAt", 0);
        } catch (JSONException e) {
            return 0;
        }
    }

    private static String contents(Snapshot snap) throws IOException {
        byte[] bytes = snap.getSnapshotContents().readFully();
        return bytes == null ? "" : new String(bytes, StandardCharsets.UTF_8);
    }

    private static void sendContents(Snapshot snap) {
        try {
            send(contents(snap));
        } catch (IOException e) {
            Log.w(TAG, "读云存档内容失败", e);
        }
    }

    /** 交给脚本（game.cloud）；空的不交 */
    private static void send(String text) {
        if (text == null || text.isEmpty()) return;
        try {
            JSONObject msg = new JSONObject();
            msg.put("data", text);
            GameBridge.send("game.cloud", msg.toString());
        } catch (JSONException e) {
            Log.w(TAG, "交给脚本的云存档装不进 JSON", e);
        }
    }
}
