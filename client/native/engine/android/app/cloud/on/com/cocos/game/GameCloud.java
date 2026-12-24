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
//
// 没登上时不丢（issue #10 第 4 条；原来第一次没登上就清掉攒着的那份、这次运行再也不传）：
// - 攒着的最新一份一直留着；回到前台（AppActivity.onResume）、网络通了、重试的钟点到了都再查一次登录；
// - 分两种没登上：临时的（查登录的任务出错，或者当时没网）隔一会儿自己再查，这台手机以前登上过的、有网了还请
//   Play 游戏再登一次（signIn，登过的人不出界面）；玩家自己没登、不想登的（有网、明确答没登上）不主动请它登，
//   只在回前台、网络变了时再看一眼；
// - 登上以后先读云端那份交给脚本（脚本挑好的、把里面的充值并过来），读到了才上传攒着的那份（needRead）。
package com.cocos.game;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import com.google.android.gms.games.AuthenticationResult;
import com.google.android.gms.games.GamesSignInClient;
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
    private static final long REFRESH_MS = 30_000;
    /** 一次开槽最多解几回冲突（解完又冒出新的冲突就再解，防止死循环） */
    private static final int MAX_RESOLVE = 5;

    /** 回前台、网络通了时再查登录，离上一次至少隔这么久（看完一条广告也算回一次前台） */
    private static final long RECHECK_MS = 30_000;
    /** 临时没登上时自己再查的间隔：从 RETRY_MS 起每次翻倍，到这个数为止 */
    private static final long RECHECK_MAX_MS = 600_000;
    /** 一次运行最多主动请 Play 游戏再登几回 */
    private static final int MAX_SIGN_IN = 3;
    /** 这台手机登上过 Play 游戏没有（记在本机，下面 signedBefore） */
    private static final String PREFS = "game_cloud";
    private static final String PREF_SIGNED = "signed";

    private static Activity activity;
    /** 脚本要过云存档了（game.cloudload 来过）：之前不查登录 */
    private static boolean wanted;
    /** 正在查登录 */
    private static boolean checking;
    private static boolean signedIn;
    /** 上一次查登录的时刻（开机以来的毫秒） */
    private static long lastCheck;
    /** 上一次没登上是临时的（任务出错、当时没网）：有网了可以请 Play 游戏再登一次 */
    private static boolean retryable;
    /** 临时没登上时，下一次自己再查隔多久 */
    private static long recheckDelay = RETRY_MS;
    /** 这次运行主动请 Play 游戏登过几回了 */
    private static int signInTries;
    /** 在听网络变化了 */
    private static boolean watching;
    /** 登上以后还没读到云端那份：读到之前不上传 */
    private static boolean needRead;
    /** 上次开始拉档的时间；回前台时不用为每次广告返回都开槽。 */
    private static long lastRead = -REFRESH_MS;
    /** 正在开存档槽（读或写），同一时间只做一件 */
    private static boolean busy;
    /** 等着上传的最新一份（没登上时也留着，登上了再传） */
    private static String pending;
    private static long pendingProgress;
    /** 等着上传的那份带的 replace：云端那份正好是它就照样覆盖 */
    private static String pendingReplace;

    private static final Handler handler = new Handler(Looper.getMainLooper());
    private static final Runnable flushTask = GameCloud::flush;
    private static final Runnable checkTask = GameCloud::check;
    private static final Runnable readTask = GameCloud::read;
    private static final Runnable refreshTask = GameCloud::refresh;

    private GameCloud() {}

    /** Play Games' own prompt to make a profile is off at launch (AndroidManifest); the game asks once, after a won level */
    private static final String PREF_ASKED = "sign_in_asked";
    private static boolean asking;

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
        wanted = true;
        needRead = true;
        watchNetwork();
        if (signedIn) read();
        else check();
    }

    /** 回前台或网络恢复：拉取其他设备的进度，不依赖本机有待上传。 */
    static void resume() {
        if (!wanted) return;
        if (!signedIn) {
            recheck();
            return;
        }
        handler.removeCallbacks(refreshTask);
        long wait = lastRead + REFRESH_MS - SystemClock.elapsedRealtime();
        if (wait > 0) handler.postDelayed(refreshTask, wait);
        else refresh();
    }

    private static void refresh() {
        if (!wanted || !signedIn) return;
        needRead = true;
        // 正在写则由 done() 接棒；正在读则已有最新的读取请求在途。
        read();
    }

    /** 再查一次登录；离上一次不到 RECHECK_MS 就等够了再查（刚没登上、紧接着网络通了的那一次不能漏掉） */
    private static void recheck() {
        if (signedIn || checking) return;
        long wait = lastCheck + RECHECK_MS - SystemClock.elapsedRealtime();
        handler.removeCallbacks(checkTask);
        if (wait <= 0) check();
        else handler.postDelayed(checkTask, wait);
    }

    /** 查登录：登上了去读云端那份；没登上按是不是临时的决定要不要自己再查 */
    private static void check() {
        handler.removeCallbacks(checkTask);
        if (!wanted || signedIn || checking) return;
        checking = true;
        lastCheck = SystemClock.elapsedRealtime();
        final GamesSignInClient auth = PlayGames.getGamesSignInClient(activity);
        auth.isAuthenticated().addOnCompleteListener(t -> {
            if (authed(t)) {
                onSignedIn();
                return;
            }
            // 上回是临时没登上、现在有网、这台手机以前登上过：请 Play 游戏再登一次（打开游戏时的自动登录只试一回）。
            // 没登上过的不请：会弹出选账号、建档案的界面，玩家没点过什么
            if (retryable && online() && signedBefore() && signInTries < MAX_SIGN_IN) {
                signInTries += 1;
                auth.signIn().addOnCompleteListener(s -> {
                    if (authed(s)) {
                        onSignedIn();
                        return;
                    }
                    boolean temp = !s.isSuccessful() || !online();
                    // 有网、也问到结果了还是没登上：玩家自己退了、不想登，以后不再主动请它登（下次自动登录登上了再记回来）
                    if (!temp) setSignedBefore(false);
                    notSignedIn(temp, s.getException());
                });
                return;
            }
            notSignedIn(!t.isSuccessful() || !online(), t.getException());
        });
    }

    /** game.cloudsignin: the sign-in screen, once in a player's life; reply {asked, ok, before: asked at an earlier time} */
    static void signIn() {
        final GamesSignInClient auth = PlayGames.getGamesSignInClient(activity);
        auth.isAuthenticated().addOnCompleteListener(t -> {
            boolean before = prefs().getBoolean(PREF_ASKED, false);
            if (authed(t)) {
                signedInNow();
                replySignIn(false, true, before);
                return;
            }
            if (before || !t.isSuccessful() || asking || !online()) {
                replySignIn(false, false, before);
                return;
            }
            prefs().edit().putBoolean(PREF_ASKED, true).apply();
            asking = true;
            auth.signIn().addOnCompleteListener(s -> {
                asking = false;
                boolean ok = authed(s);
                if (ok) signedInNow();
                replySignIn(true, ok, false);
            });
        });
    }

    private static void signedInNow() {
        if (signedIn) return;
        handler.removeCallbacks(checkTask);
        onSignedIn();
    }

    private static void replySignIn(boolean asked, boolean ok, boolean before) {
        GameBridge.send("game.cloudsignin", "{\"asked\":" + asked + ",\"ok\":" + ok + ",\"before\":" + before + "}");
    }

    private static boolean authed(Task<AuthenticationResult> t) {
        return t.isSuccessful() && t.getResult() != null && t.getResult().isAuthenticated();
    }

    private static void onSignedIn() {
        checking = false;
        signedIn = true;
        retryable = false;
        recheckDelay = RETRY_MS;
        setSignedBefore(true);
        read();
    }

    /** 没登上。temp：临时的（任务出错、当时没网），隔一会儿自己再查；不是临时的只等回前台、网络变了再看 */
    private static void notSignedIn(boolean temp, Exception e) {
        checking = false;
        retryable = temp;
        if (!temp) {
            Log.i(TAG, "没登上 Play 游戏，先不用云存档");
            return;
        }
        Log.w(TAG, "这会儿登不上 Play 游戏，稍后再查", e);
        handler.removeCallbacks(checkTask);
        handler.postDelayed(checkTask, recheckDelay);
        recheckDelay = Math.min(recheckDelay * 2, RECHECK_MAX_MS);
    }

    private static SharedPreferences prefs() {
        return activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static boolean signedBefore() {
        return prefs().getBoolean(PREF_SIGNED, false);
    }

    private static void setSignedBefore(boolean v) {
        if (signedBefore() != v) prefs().edit().putBoolean(PREF_SIGNED, v).apply();
    }

    /** 现在有没有网（问不出来当有） */
    private static boolean online() {
        if (Build.VERSION.SDK_INT < 23) return true;
        try {
            ConnectivityManager cm = (ConnectivityManager) activity.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            Network n = cm.getActiveNetwork();
            NetworkCapabilities c = n == null ? null : cm.getNetworkCapabilities(n);
            return c != null && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (RuntimeException e) {
            return true;
        }
    }

    /** 听网络变化：通了就和回到前台一样再查、再传（回调不在主线程，转回主线程） */
    private static void watchNetwork() {
        if (watching) return;
        try {
            ConnectivityManager cm = (ConnectivityManager) activity.getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return;
            NetworkRequest req = new NetworkRequest.Builder().addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build();
            cm.registerNetworkCallback(req, new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network network) {
                    handler.post(GameCloud::resume);
                }
            });
            watching = true;
        } catch (RuntimeException e) {
            Log.w(TAG, "听不了网络变化，只在回到前台时再查", e);
        }
    }

    /** 读云端那份交给脚本；读到了才放行上传。读不到（开不了槽、正文读不出）一分钟后再读 */
    private static void read() {
        if (!signedIn || busy || !needRead) return;
        handler.removeCallbacks(readTask);
        handler.removeCallbacks(refreshTask);
        lastRead = SystemClock.elapsedRealtime();
        busy = true;
        openSlot(new Opened() {
            @Override
            public void ok(Snapshot snap) {
                String stored;
                try {
                    stored = contents(snap);
                } catch (IOException e) {
                    Log.w(TAG, "读云存档内容失败，稍后再读", e);
                    client().discardAndClose(snap);
                    readLater();
                    return;
                }
                needRead = false;
                if (stored.isEmpty()) GameBridge.send("game.cloud", "{\"empty\":true}");
                else send(stored);
                client().discardAndClose(snap).addOnCompleteListener(d -> done());
            }

            @Override
            public void fail(Exception e) {
                Log.w(TAG, "读云存档失败，稍后再读", e);
                readLater();
            }
        });
    }

    private static void readLater() {
        busy = false;
        handler.removeCallbacks(readTask);
        handler.postDelayed(readTask, RETRY_MS);
    }

    /** game.cloudsave：攒着，10 秒内没有新的再传。没登上也留着最新的一份，登上了、读过云端那份再传 */
    static void save(String data, long progress, String replace) {
        if (data == null || data.isEmpty()) return;
        pending = data;
        pendingProgress = progress;
        pendingReplace = replace;
        if (!signedIn) return;
        handler.removeCallbacks(flushTask);
        handler.postDelayed(flushTask, DEBOUNCE_MS);
    }

    /** 马上传攒着的那份（切到后台时 AppActivity.onPause 调） */
    static void flush() {
        handler.removeCallbacks(flushTask);
        if (!signedIn || busy || pending == null) return;
        // 还没读到云端那份：先读（读完 done 里接着传），不然云端那份没给脚本看过就被盖掉了
        if (needRead) {
            read();
            return;
        }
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
                if (stored.equals(data)) {
                    client().discardAndClose(snap).addOnCompleteListener(d -> done());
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
     * 版本一样关卡大的好，一样大后存的好（和 cloudBetter、脚本的 core/meta/cloud.ts cloudWins 同一个规则）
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
        if (needRead) {
            read();
            return;
        }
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
     *   （和脚本的 core/meta/cloud.ts cloudWins 同一个规则；只比关卡的话，同一关时旧设备的旧档会冲掉后存的那份）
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
