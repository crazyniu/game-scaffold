// 充值：Google Play 结算（docs/04 第 5 节、docs/06）。商品都是一次性商品，编号就是 economy.json 的 iap.products 里的 id。
// 一笔钱的走法：付完款 → game.iapgot 交给脚本发货、存档 → 脚本回 game.iapdone → 这里走完这一笔：
// 消耗型（金币、道具）消耗掉（consume），之后能再买；一次买断（去广告，game.iapdone 带 keep）只确认（acknowledge），
// 商店一直记着，换机、重装后启动时和「恢复购买」时再交给脚本。三天内不确认、不消耗的单子 Google 会自动退款。
// 没走完的（付完款闪退、断网、待付款后来到账）下次启动、回到前台时再交一次，脚本按 token 认得出是不是发过了。
package com.cocos.game;

import android.app.Activity;
import android.util.Log;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.ConsumeParams;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;

final class GameIap {
    private static final String TAG = "GameIap";
    private static Activity activity;
    private static BillingClient client;
    private static final List<String> ids = new ArrayList<>();
    private static final Map<String, ProductDetails> products = new HashMap<>();
    /** 已经确认过的单号（一次买断的商品启动时会一直交过来，不用每次都确认） */
    private static final Set<String> acknowledged = new HashSet<>();
    /** 正在买的那一件；空 = 没在买 */
    private static String buying = "";

    private GameIap() {}

    /** game.iapload：连上商店、查当地价钱、补发没走完的 */
    static void load(Activity act, JSONArray list) {
        activity = act;
        ids.clear();
        for (int i = 0; list != null && i < list.length(); i++) ids.add(list.optString(i));
        if (client == null) {
            client = BillingClient.newBuilder(act)
                .setListener(GameIap::updated)
                .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .enableAutoServiceReconnection()
                .build();
        }
        if (client.isReady()) {
            query();
            return;
        }
        client.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(BillingResult r) {
                if (r.getResponseCode() == BillingClient.BillingResponseCode.OK) query();
                else priceFailure("商店连不上", r);
            }

            @Override
            public void onBillingServiceDisconnected() {}
        });
    }

    private static void query() {
        List<QueryProductDetailsParams.Product> list = new ArrayList<>();
        for (String id : ids) list.add(QueryProductDetailsParams.Product.newBuilder().setProductId(id).setProductType(BillingClient.ProductType.INAPP).build());
        if (list.isEmpty()) return;
        client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(list).build(), (r, result) -> {
            if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                priceFailure("查不到商品", r);
                return;
            }
            // 这次查成了：以它为准。上次查到、这次没有的商品（下架、换了地区）不能还留着卖；查成了、一件没有也发
            products.clear();
            JSONObject prices = new JSONObject();
            for (ProductDetails p : result.getProductDetailsList()) {
                ProductDetails.OneTimePurchaseOfferDetails offer = p.getOneTimePurchaseOfferDetails();
                if (offer == null) continue;
                products.put(p.getProductId(), p);
                put(prices, p.getProductId(), offer.getFormattedPrice());
            }
            JSONObject out = new JSONObject();
            put(out, "prices", prices);
            GameBridge.send("game.iap", out.toString());
            check();
        });
    }

    private static void priceFailure(String reason, BillingResult r) {
        int code = r.getResponseCode();
        Log.w(TAG, reason + " " + code + " " + r.getDebugMessage());
        if (code == BillingClient.BillingResponseCode.SERVICE_DISCONNECTED
            || code == BillingClient.BillingResponseCode.SERVICE_UNAVAILABLE
            || code == BillingClient.BillingResponseCode.NETWORK_ERROR
            || code == BillingClient.BillingResponseCode.ERROR) {
            GameBridge.send("game.iap", "{\"retry\":true}");
        }
    }

    /** 付过钱、没走完的再交一次（启动、回到前台）；一次买断的商品买过就一直在里面 */
    static void check() {
        if (client == null || !client.isReady()) return;
        owned(ok -> {});
    }

    /** game.restore：恢复购买。向商店重新要一遍这个账号名下的单子，交给脚本；查成没查成回 game.restore */
    static void restore() {
        if (client == null || !client.isReady()) {
            restored(false);
            return;
        }
        owned(GameIap::restored);
    }

    private static void owned(Consumer<Boolean> then) {
        client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(), (r, list) -> {
            boolean ok = r.getResponseCode() == BillingClient.BillingResponseCode.OK;
            if (ok) for (Purchase p : list) deliver(p);
            then.accept(ok);
        });
    }

    private static void restored(boolean ok) {
        JSONObject o = new JSONObject();
        put(o, "ok", ok);
        GameBridge.send("game.restore", o.toString());
    }

    /** game.buy：弹商店的付款窗 */
    static void buy(String id) {
        ProductDetails p = products.get(id);
        if (client == null || !client.isReady() || p == null) {
            // 请求还未进入系统付款窗；不能用需要 buying 已设置的结果路径。
            sendResult("fail", "");
            return;
        }
        buying = id;
        BillingFlowParams.ProductDetailsParams item = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(p).build();
        BillingResult r = client.launchBillingFlow(activity, BillingFlowParams.newBuilder().setProductDetailsParamsList(Collections.singletonList(item)).build());
        if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) result("fail");
    }

    private static void updated(BillingResult r, List<Purchase> list) {
        int code = r.getResponseCode();
        if (code == BillingClient.BillingResponseCode.OK && list != null) {
            String paid = "";
            boolean pending = false;
            for (Purchase p : list) {
                if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED && p.getProducts().contains(buying)) paid = p.getPurchaseToken();
                if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) pending = true;
                deliver(p);
            }
            result(!paid.isEmpty() ? "ok" : pending ? "pending" : "fail", paid);
        } else if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            result("cancel");
        } else {
            // 已经有了（ITEM_ALREADY_OWNED）：上次买了没消耗掉的，或者一次买断的早买过了。重新交一次
            if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) check();
            Log.w(TAG, "没买成 " + code + " " + r.getDebugMessage());
            result("fail");
        }
    }

    private static void deliver(Purchase p) {
        if (p.getPurchaseState() != Purchase.PurchaseState.PURCHASED) return;
        for (String id : p.getProducts()) {
            JSONObject o = new JSONObject();
            put(o, "id", id);
            put(o, "token", p.getPurchaseToken());
            GameBridge.send("game.iapgot", o.toString());
        }
    }

    /** game.iapdone：脚本发完货、存好档了。keep（一次买断）只确认，其它的消耗掉（才能再买） */
    static void done(String token, boolean keep) {
        if (client == null || token.isEmpty()) return;
        if (keep) {
            if (acknowledged.contains(token)) return;
            client.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(token).build(), r -> {
                if (r.getResponseCode() == BillingClient.BillingResponseCode.OK) acknowledged.add(token);
                else Log.w(TAG, "确认没成 " + r.getResponseCode());
            });
            return;
        }
        client.consumeAsync(ConsumeParams.newBuilder().setPurchaseToken(token).build(), (r, t) -> {
            if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) Log.w(TAG, "消耗没成 " + r.getResponseCode());
        });
    }

    private static void result(String what) {
        result(what, "");
    }

    /** token：付成的那一笔（脚本要对上它写进本机了才说「到账」） */
    private static void result(String what, String token) {
        if (buying.isEmpty()) return;
        buying = "";
        sendResult(what, token);
    }

    private static void sendResult(String what, String token) {
        JSONObject o = new JSONObject();
        put(o, "result", what);
        put(o, "token", token);
        GameBridge.send("game.buy", o.toString());
    }

    private static void put(JSONObject o, String k, Object v) {
        try {
            o.put(k, v);
        } catch (JSONException e) {
            // 不会发生
        }
    }
}
