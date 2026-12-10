// 充值：苹果内购（StoreKit 的付款队列）。编号是 economy.json 的 iap.products 里的 id，后台建成消耗型（金币、道具）
// 或非消耗型（去广告）。两种走法一样：付完款 → game.iapgot 交给脚本发货、存档 → 脚本回 game.iapdone → finishTransaction。
// 没走完的（付完款闪退、断网、待家长同意后来到账）下次启动系统再交一次，脚本按 token 认得出是不是发过了。
// 非消耗型的换机、重装后靠「恢复购买」（game.restore，苹果审核 3.1.1 要求有这个按钮）：系统交过来的恢复单照样走上面那几步。
#import "GameIap.h"

#import <StoreKit/StoreKit.h>

@interface GameIap () <SKPaymentTransactionObserver, SKProductsRequestDelegate>
@end

@implementation GameIap {
    NSMutableDictionary<NSString *, SKProduct *> *_products;
    NSMutableDictionary<NSString *, SKPaymentTransaction *> *_open;
    SKProductsRequest *_request;
    NSString *_buying;
    BOOL _started;
    /** 脚本起来以前到的先攒着 */
    BOOL _ready;
}

+ (instancetype)shared {
    static GameIap *one;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        one = [GameIap new];
    });
    return one;
}

- (instancetype)init {
    if (self = [super init]) {
        _products = [NSMutableDictionary new];
        _open = [NSMutableDictionary new];
    }
    return self;
}

- (void)start {
    if (_started) return;
    _started = YES;
    [[SKPaymentQueue defaultQueue] addTransactionObserver:self];
}

- (void)load:(NSArray<NSString *> *)ids {
    _ready = YES;
    for (SKPaymentTransaction *t in _open.allValues) [self deliver:t];
    if (![SKPaymentQueue canMakePayments] || ids.count == 0) return;
    _request = [[SKProductsRequest alloc] initWithProductIdentifiers:[NSSet setWithArray:ids]];
    _request.delegate = self;
    [_request start];
}

- (void)productsRequest:(SKProductsRequest *)request didReceiveResponse:(SKProductsResponse *)response {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (request != self->_request) return;
        // 这次查成了：以它为准。上次查到、这次没有的商品（下架、换了地区）不能还留着卖
        [self->_products removeAllObjects];
        NSMutableDictionary *prices = [NSMutableDictionary new];
        for (SKProduct *p in response.products) {
            self->_products[p.productIdentifier] = p;
            NSNumberFormatter *f = [NSNumberFormatter new];
            f.numberStyle = NSNumberFormatterCurrencyStyle;
            f.locale = p.priceLocale;
            NSString *s = [f stringFromNumber:p.price];
            if (s) prices[p.productIdentifier] = s;
        }
        // 查成了、一件没有也要发（脚本把价钱清掉）；查失败不清除原价钱，临时失败只通知脚本补查
        if (self.send) self.send(@"game.iap", @{@"prices" : prices});
    });
}

- (void)request:(SKRequest *)request didFailWithError:(NSError *)error {
    NSLog(@"[iap] 查不到商品 %@", error.localizedDescription);
    BOOL transient = [error.domain isEqualToString:NSURLErrorDomain]
        || ([error.domain isEqualToString:SKErrorDomain] && error.code == SKErrorUnknown);
    if (transient) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (request == self->_request && self.send) self.send(@"game.iap", @{@"retry" : @YES});
        });
    }
}

- (void)buy:(NSString *)productId {
    SKProduct *p = _products[productId];
    if (!p || ![SKPaymentQueue canMakePayments]) {
        if (self.send) self.send(@"game.buy", @{@"result" : @"fail"});
        return;
    }
    _buying = productId;
    [[SKPaymentQueue defaultQueue] addPayment:[SKPayment paymentWithProduct:p]];
}

- (void)paymentQueue:(SKPaymentQueue *)queue updatedTransactions:(NSArray<SKPaymentTransaction *> *)transactions {
    dispatch_async(dispatch_get_main_queue(), ^{
        for (SKPaymentTransaction *t in transactions) [self handle:t];
    });
}

- (void)handle:(SKPaymentTransaction *)t {
    switch (t.transactionState) {
        case SKPaymentTransactionStatePurchased:
            if (t.transactionIdentifier) self->_open[t.transactionIdentifier] = t;
            [self deliver:t];
            [self result:@"ok" of:t];
            break;
        case SKPaymentTransactionStateFailed:
            [self result:t.error.code == SKErrorPaymentCancelled ? @"cancel" : @"fail" of:t];
            [[SKPaymentQueue defaultQueue] finishTransaction:t];
            break;
        case SKPaymentTransactionStateDeferred:
            [self result:@"pending" of:t];
            break;
        case SKPaymentTransactionStateRestored:
            // 恢复购买交过来的（只有非消耗型有）：和刚买的一样发货，脚本写进存档了才走完
            if (t.transactionIdentifier) self->_open[t.transactionIdentifier] = t;
            [self deliver:t];
            [self result:@"ok" of:t];
            break;
        default:
            break;
    }
}

- (void)deliver:(SKPaymentTransaction *)t {
    if (!_ready || !self.send || !t.transactionIdentifier) return;
    self.send(@"game.iapgot", @{@"id" : t.payment.productIdentifier, @"token" : t.transactionIdentifier});
}

- (void)result:(NSString *)what of:(SKPaymentTransaction *)t {
    if (![t.payment.productIdentifier isEqualToString:_buying ?: @""]) return;
    _buying = nil;
    // 带上单号：脚本要对上这一笔写进本机了才说「到账」
    if (self.send) self.send(@"game.buy", @{@"result" : what, @"token" : t.transactionIdentifier ?: @""});
}

- (void)restore {
    [[SKPaymentQueue defaultQueue] restoreCompletedTransactions];
}

- (void)paymentQueueRestoreCompletedTransactionsFinished:(SKPaymentQueue *)queue {
    // 恢复单（updatedTransactions）先到、这个后到，两边都排到主线程上，先后不变
    dispatch_async(dispatch_get_main_queue(), ^{
        if (self.send) self.send(@"game.restore", @{@"ok" : @YES});
    });
}

- (void)paymentQueue:(SKPaymentQueue *)queue restoreCompletedTransactionsFailedWithError:(NSError *)error {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSLog(@"[iap] 恢复购买没成 %@", error.localizedDescription);
        if (self.send) self.send(@"game.restore", @{@"ok" : @NO});
    });
}

- (void)done:(NSString *)token {
    SKPaymentTransaction *t = _open[token];
    if (!t) return;
    [_open removeObjectForKey:token];
    [[SKPaymentQueue defaultQueue] finishTransaction:t];
}

@end
