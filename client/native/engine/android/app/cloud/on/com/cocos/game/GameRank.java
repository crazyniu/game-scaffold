// 排行榜和成就：Play 游戏服务 v2（docs/01 第 4.14 节，docs/04 第 6.1 节）。和云存档（GameCloud）用同一个 Play 游戏项目、同一个 SDK，
// 所以也放在 cloud/on 里；game.json 的 android.playGamesProjectId 空着时用 cloud/off 的空实现。
// Only the script of a store build sends these events (platform/platformNative.ts, boards). The game has no page for them (docs/01 §4.14
// "Leaderboard without UI"): scores and achievements go up by themselves, reading and signing in happen only when a script calls them.
//
// - Read (game.rankload): the first `top` places of the public board and the player's own row, answered with game.rank. 25 rows are the most
//   the SDK gives at once, more are read page by page. status: ok, signed_out, offline, error; stale = rows from the phone's cache.
// - 交分数（game.ranksubmit）、报成就（game.achieve）：没登上、没网时先记着（每个榜留最高的那个分数），
//   回到前台、登上以后再交；脚本每次启动也会把当前的分数和达成过的成就重报一遍，所以这里不落盘。
//   周榜的分数带着 until（那一周结束的时刻，毫秒 UTC；通关榜是 0 = 一直有效）：过了这一刻还没交上的就扔，
//   新一周的分数哪怕小也顶掉旧一周的，交不上的旧分数回来时也不盖新一周的（#74 复查：旧周的大数交进新一周，平台留最高的就改不回来）。
// - 成就只有「达成」一种（后台建成普通成就，不建分步的）：进度不到 100 的不报，Play 那头没有百分比。
// - Sign in (game.ranksignin): asks Play Games once, its own window opens. Nothing here calls it by itself.
package com.cocos.game;

import android.app.Activity;
import android.util.Log;

import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.games.AchievementsClient;
import com.google.android.gms.games.AnnotatedData;
import com.google.android.gms.games.GamesClientStatusCodes;
import com.google.android.gms.games.LeaderboardsClient;
import com.google.android.gms.games.PageDirection;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.leaderboard.LeaderboardScore;
import com.google.android.gms.games.leaderboard.LeaderboardScoreBuffer;
import com.google.android.gms.games.leaderboard.LeaderboardVariant;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

final class GameRank {
    private static final String TAG = "GameRank";
    /** Play 游戏服务一次最多给 25 行 */
    private static final int PAGE = 25;

    private static Activity activity;
    /** 还没交上的分数：榜的编号 → 分数和它交到什么时候为止 */
    private static final Map<String, Pending> scores = new HashMap<>();
    /** 还没报上的成就 */
    private static final Set<String> unlocks = new HashSet<>();

    private GameRank() {}

    private static final class Pending {
        final long score;
        /** 交到哪一刻为止（毫秒 UTC），0 = 一直有效 */
        final long until;

        Pending(long score, long until) {
            this.score = score;
            this.until = until;
        }

        boolean expired() {
            return until > 0 && System.currentTimeMillis() >= until;
        }
    }

    /** AppActivity.onCreate 里调（在 GameCloud.init 之后：SDK 是它初始化的） */
    static void init(Activity act) {
        activity = act;
    }

    private interface Authed {
        /** status: ok (signed in to Play Games; the SDK signs in by itself at the start), signed_out, offline, error */
        void done(String status);
    }

    private static void whenAuthed(Authed cb) {
        PlayGames.getGamesSignInClient(activity).isAuthenticated().addOnCompleteListener(t -> {
            if (!t.isSuccessful() || t.getResult() == null) cb.done(problem(t.getException()));
            else cb.done(t.getResult().isAuthenticated() ? "ok" : "signed_out");
        });
    }

    /** What a failed call means for the script */
    private static String problem(Exception e) {
        if (!(e instanceof ApiException)) return "error";
        switch (((ApiException) e).getStatusCode()) {
            case GamesClientStatusCodes.NETWORK_ERROR:
            case GamesClientStatusCodes.TIMEOUT:
            case GamesClientStatusCodes.NETWORK_ERROR_NO_DATA:
            case GamesClientStatusCodes.NETWORK_ERROR_OPERATION_FAILED:
                return "offline";
            case GamesClientStatusCodes.SIGN_IN_REQUIRED:
                return "signed_out";
            default:
                return "error";
        }
    }

    // ---------------------------------------------------------------- 交分数、报成就

    /** game.ranksubmit */
    static void submit(String id, long score, long until) {
        if (id.isEmpty() || score <= 0) return;
        keep(id, new Pending(score, until));
        flush();
    }

    /** game.achieve：到 100 才算达成，别的进度 Play 这头不记 */
    static void achieve(String id, double percent) {
        if (id.isEmpty() || percent < 100) return;
        unlocks.add(id);
        flush();
    }

    /** 同一个榜：过期的不记；到期晚的（新一周的）顶掉早的，哪怕分数小；同一周的留高的 */
    private static void keep(String id, Pending p) {
        if (p.expired()) return;
        Pending old = scores.get(id);
        if (old == null || old.expired() || p.until > old.until || (p.until == old.until && p.score > old.score)) scores.put(id, p);
    }

    /** 回到前台（AppActivity.onResume）：没交上的再交一次 */
    static void resume() {
        if (activity != null) flush();
    }

    /** 把记着的都交出去：登上了才交；交不上的放回去，下次再交 */
    private static void flush() {
        if (scores.isEmpty() && unlocks.isEmpty()) return;
        whenAuthed(status -> {
            if (!"ok".equals(status)) return;
            final Map<String, Pending> s = new HashMap<>(scores);
            final List<String> a = new ArrayList<>(unlocks);
            scores.clear();
            unlocks.clear();
            LeaderboardsClient boards = PlayGames.getLeaderboardsClient(activity);
            for (Map.Entry<String, Pending> e : s.entrySet()) {
                final String id = e.getKey();
                final Pending p = e.getValue();
                // 周榜那一周已经过了：不交（交上去就算进新的一周）
                if (p.expired()) continue;
                boards.submitScoreImmediate(id, p.score).addOnCompleteListener(t -> {
                    if (t.isSuccessful()) return;
                    Log.w(TAG, "分数没交上，下次再交：" + id, t.getException());
                    keep(id, p);
                });
            }
            AchievementsClient ach = PlayGames.getAchievementsClient(activity);
            for (final String id : a) {
                ach.unlockImmediate(id).addOnCompleteListener(t -> {
                    if (t.isSuccessful()) return;
                    Log.w(TAG, "成就没报上，下次再报：" + id, t.getException());
                    unlocks.add(id);
                });
            }
        });
    }

    // ---------------------------------------------------------------- 读榜

    /** game.rankload：span 是 week（这一周）或 all（一直以来） */
    static void load(int req, String id, String span, int top) {
        if (id.isEmpty()) {
            reply(req, "error", null, null, false);
            return;
        }
        final int timeSpan = "week".equals(span) ? LeaderboardVariant.TIME_SPAN_WEEKLY : LeaderboardVariant.TIME_SPAN_ALL_TIME;
        final int want = Math.max(1, top);
        whenAuthed(status -> {
            if (!"ok".equals(status)) {
                reply(req, status, null, null, false);
                return;
            }
            final LeaderboardsClient boards = PlayGames.getLeaderboardsClient(activity);
            // 先读自己那一行（没上过榜是空的；读不到也照样读榜，只是不标自己）
            boards.loadCurrentPlayerLeaderboardScore(id, timeSpan, LeaderboardVariant.COLLECTION_PUBLIC).addOnCompleteListener(m -> {
                JSONObject me = null;
                String myId = "";
                if (m.isSuccessful() && m.getResult() != null && m.getResult().get() != null) {
                    LeaderboardScore s = m.getResult().get();
                    me = row(s, true);
                    if (s.getScoreHolder() != null) myId = s.getScoreHolder().getPlayerId();
                }
                top(boards, req, id, timeSpan, want, me, myId);
            });
        });
    }

    /** 读前 want 名：一页最多 25 行，不够再读下一页 */
    private static void top(LeaderboardsClient boards, int req, String id, int timeSpan, int want, JSONObject me, String myId) {
        // forceReload：刚交的分数要能马上在榜上看到，不用本机缓存的旧榜
        boards.loadTopScores(id, timeSpan, LeaderboardVariant.COLLECTION_PUBLIC, Math.min(PAGE, want), true).addOnCompleteListener(t -> {
            LeaderboardsClient.LeaderboardScores got = data(t);
            if (got == null) {
                Log.w(TAG, "读排行榜失败：" + id, t.getException());
                reply(req, problem(t.getException()), null, null, false);
                return;
            }
            final TreeMap<Long, JSONObject> rows = new TreeMap<>();
            collect(got.getScores(), rows, myId);
            more(boards, req, got, want, rows, me, myId, t.getResult().isStale());
        });
    }

    /** The next page, until there are `want` rows or the board has no more */
    private static void more(LeaderboardsClient boards, int req, LeaderboardsClient.LeaderboardScores last, int want, TreeMap<Long, JSONObject> rows, JSONObject me, String myId, boolean stale) {
        final int before = rows.size();
        if (before >= want || last.getScores().getCount() < PAGE) {
            last.release();
            reply(req, "ok", rows, me, stale);
            return;
        }
        boards.loadMoreScores(last.getScores(), Math.min(PAGE, want - before), PageDirection.NEXT).addOnCompleteListener(n -> {
            LeaderboardsClient.LeaderboardScores next = data(n);
            if (next != null) collect(next.getScores(), rows, myId);
            last.release();
            // 下一页读不到、没有新的行：有几行就先给几行
            if (next == null || rows.size() == before) {
                if (next != null) next.release();
                reply(req, "ok", rows, me, stale);
                return;
            }
            more(boards, req, next, want, rows, me, myId, stale || n.getResult().isStale());
        });
    }

    private static LeaderboardsClient.LeaderboardScores data(com.google.android.gms.tasks.Task<AnnotatedData<LeaderboardsClient.LeaderboardScores>> t) {
        return t.isSuccessful() && t.getResult() != null ? t.getResult().get() : null;
    }

    /** 缓冲区里的行按名次收进 rows（下一页回来的缓冲区可能带着上一页的，按名次去重） */
    private static void collect(LeaderboardScoreBuffer buf, TreeMap<Long, JSONObject> rows, String myId) {
        if (buf == null) return;
        for (int i = 0; i < buf.getCount(); i++) {
            LeaderboardScore s = buf.get(i);
            if (s == null || s.getRank() < 1) continue;
            boolean mine = !myId.isEmpty() && s.getScoreHolder() != null && myId.equals(s.getScoreHolder().getPlayerId());
            JSONObject o = row(s, mine);
            if (o != null) rows.put(s.getRank(), o);
        }
    }

    private static JSONObject row(LeaderboardScore s, boolean me) {
        try {
            JSONObject o = new JSONObject();
            o.put("rank", s.getRank());
            o.put("name", s.getScoreHolderDisplayName() == null ? "" : s.getScoreHolderDisplayName());
            o.put("score", s.getRawScore());
            o.put("me", me);
            return o;
        } catch (JSONException e) {
            return null;
        }
    }

    private static void reply(int req, String status, TreeMap<Long, JSONObject> rows, JSONObject me, boolean stale) {
        try {
            JSONObject msg = new JSONObject();
            msg.put("req", req);
            msg.put("status", status);
            JSONArray list = new JSONArray();
            if (rows != null) for (JSONObject o : rows.values()) list.put(o);
            msg.put("rows", list);
            msg.put("me", me == null ? JSONObject.NULL : me);
            msg.put("stale", stale);
            GameBridge.send("game.rank", msg.toString());
        } catch (JSONException e) {
            Log.w(TAG, "排行榜装不进 JSON", e);
        }
    }

    // ---------------------------------------------------------------- 登录

    /** game.ranksignin：请 Play 游戏登一次（会出选账号的界面）；登上了把没交上的交掉，云存档也接着走 */
    static void signIn() {
        PlayGames.getGamesSignInClient(activity).signIn().addOnCompleteListener(t -> {
            boolean ok = t.isSuccessful() && t.getResult() != null && t.getResult().isAuthenticated();
            GameBridge.send("game.ranksignin", ok ? "{\"ok\":true}" : "{\"ok\":false}");
            if (!ok) return;
            flush();
            GameCloud.resume();
        });
    }
}
