// 排行榜和成就：Game Center（GameKit，系统自带）。事件表见 assets/scripts/platform/platformNative.ts 的文件头，规则见 docs/01 第 4.14 节。
// game.json 的 ios.gameCenter 没填榜的编号时不编进来（CMakeLists 的 GAME_CENTER），权限在 app.entitlements。
// 只有上架包的脚本会发这些事件（测试包看的是示例数据，platformNative.ts 的 rankLive）。
//
// - 登录：Game Center 没有「查一下登没登」的调用，只能给 authenticateHandler：系统登好了、登不上、要出登录界面时都来叫它。
//   第一次用到（脚本发来第一条排行榜的事件）才给，不在启动时给：测试包不碰 Game Center。
//   系统要出登录界面时先留着不弹，玩家在榜单页点了「登录」才弹（signIn）；玩家以前取消过几次的，系统不再给界面，
//   只能到「设置 → Game Center」里登，这时 signIn 回 false，脚本提示去设置里登。
// - 读榜：全球榜的前 top 名 + 自己那一行。周榜在 App Store Connect 里建成「周期性排行榜」（每 7 天一期），
//   读到的就是当前这一期，所以这里不看 span。
// - 交分数、报成就：没登上时先记着（每个榜留最高的分数、每个成就留最大的进度），登上了再交；
//   脚本每次启动也会把当前的分数和达成过的成就重报一遍，所以不落盘。
//   分数带着头像号（玩家挑的头像，脚本的 core/meta/avatar.ts）：放进分数的 context，读榜时每行回 avatar（没带是 0）。
//   周榜的分数带着 until（那一周结束的时刻，毫秒 UTC；通关榜是 0 = 一直有效）：过了这一刻还没交上的就扔，
//   新一周的分数哪怕小也顶掉旧一周的，交不上的旧分数回来时也不盖新一周的（#74 复查）。
// - 玩家（game.player）：个人资料页要 Game Center 里的名字；没登上回 signed_out。
// - 成就达成的横幅用游戏自己的（脚本画的提示条），不出系统那条（showsCompletionBanner = NO），免得一次出两条。
#import "GameRank.h"

#ifndef GAME_CENTER
#define GAME_CENTER 0
#endif

#if GAME_CENTER

#import <GameKit/GameKit.h>
#import <UIKit/UIKit.h>

@interface GameRank () <GKGameCenterControllerDelegate>
/** 给过 authenticateHandler 没有 */
@property(nonatomic) BOOL started;
/** 系统回过话没有（登上了、登不上、要出登录界面都算） */
@property(nonatomic) BOOL resolved;
/** 系统给的登录界面：留着，玩家点「登录」时弹 */
@property(nonatomic, strong) UIViewController *loginVC;
/** 玩家点了「登录」、正等系统回话 */
@property(nonatomic) BOOL signingIn;
/** 等系统回话的事（读榜、开成就界面） */
@property(nonatomic, strong) NSMutableArray<void (^)(BOOL)> *waiters;
/** 没交上的分数：榜的编号 → 最高的那个（until：它交到哪一刻为止，毫秒 UTC，0 = 一直有效）；没报上的成就：编号 → 最大的进度 */
@property(nonatomic, strong) NSMutableDictionary<NSString *, NSNumber *> *scores;
@property(nonatomic, strong) NSMutableDictionary<NSString *, NSNumber *> *untils;
/** 跟着分数交的头像号（榜的编号 → 头像号，0 = 不带） */
@property(nonatomic, strong) NSMutableDictionary<NSString *, NSNumber *> *avatars;
@property(nonatomic, strong) NSMutableDictionary<NSString *, NSNumber *> *progress;
@end

@implementation GameRank

+ (instancetype)shared {
    static GameRank *one;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        one = [GameRank new];
        one.waiters = [NSMutableArray array];
        one.scores = [NSMutableDictionary dictionary];
        one.untils = [NSMutableDictionary dictionary];
        one.avatars = [NSMutableDictionary dictionary];
        one.progress = [NSMutableDictionary dictionary];
    });
    return one;
}

- (void)reply:(NSString *)event payload:(NSDictionary *)payload {
    if (self.send) self.send(event, payload);
}

// ---------------------------------------------------------------- 登录

- (BOOL)authed {
    return GKLocalPlayer.localPlayer.isAuthenticated;
}

/** 第一次用到时把 authenticateHandler 给系统：之后登上、登不上、换账号，系统都来叫它 */
- (void)start {
    if (self.started) return;
    self.started = YES;
    __weak GameRank *me = self;
    GKLocalPlayer.localPlayer.authenticateHandler = ^(UIViewController *vc, NSError *error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            [me authChanged:vc error:error];
        });
    };
}

- (void)authChanged:(UIViewController *)vc error:(NSError *)error {
    // 系统要出登录界面：先留着（这时还没登上，等着的事按没登上回话）
    self.loginVC = vc;
    self.resolved = YES;
    BOOL ok = [self authed];
    if (error && !ok) NSLog(@"[GameRank] Game Center 没登上：%@", error.localizedDescription);
    // 玩家点了「登录」：界面还盖着时（vc 又来了）不回话，等它收起来以后系统再叫一次
    if (self.signingIn && (ok || vc == nil)) {
        self.signingIn = NO;
        [self reply:@"game.ranksignin" payload:@{@"ok" : @(ok)}];
    }
    NSArray<void (^)(BOOL)> *list = [self.waiters copy];
    [self.waiters removeAllObjects];
    for (void (^w)(BOOL) in list) w(ok);
    if (ok) [self flush];
}

/** 系统回过话了就马上做，没回过就等它回（脚本那头自己有超时） */
- (void)whenResolved:(void (^)(BOOL ok))then {
    [self start];
    if (self.resolved) then([self authed]);
    else [self.waiters addObject:[then copy]];
}

- (void)signIn {
    [self start];
    if ([self authed]) {
        [self reply:@"game.ranksignin" payload:@{@"ok" : @YES}];
        return;
    }
    if (self.signingIn) return;
    __weak GameRank *me = self;
    [self whenResolved:^(BOOL ok) {
        if (ok) {
            [me reply:@"game.ranksignin" payload:@{@"ok" : @YES}];
            return;
        }
        UIViewController *login = me.loginVC;
        UIViewController *host = me.presenter ? me.presenter() : nil;
        // 系统不给登录界面（玩家取消过几次、关了 Game Center）：只能去「设置 → Game Center」登
        if (!login || !host) {
            [me reply:@"game.ranksignin" payload:@{@"ok" : @NO}];
            return;
        }
        me.signingIn = YES;
        me.loginVC = nil;
        [host presentViewController:login animated:YES completion:nil];
    }];
}

// ---------------------------------------------------------------- 交分数、报成就

- (void)submit:(NSDictionary *)msg {
    NSString *bid = msg[@"id"];
    NSNumber *score = msg[@"score"];
    NSNumber *until = msg[@"until"];
    NSNumber *avatar = msg[@"avatar"];
    if (![bid isKindOfClass:[NSString class]] || bid.length == 0 || ![score isKindOfClass:[NSNumber class]] || score.longLongValue <= 0) return;
    [self keepScore:score.longLongValue
              until:[until isKindOfClass:[NSNumber class]] ? until.longLongValue : 0
             avatar:[avatar isKindOfClass:[NSNumber class]] ? MAX(0, avatar.integerValue) : 0
              board:bid];
    [self start];
    [self flush];
}

- (void)achieve:(NSDictionary *)msg {
    NSString *aid = msg[@"id"];
    NSNumber *percent = msg[@"percent"];
    if (![aid isKindOfClass:[NSString class]] || aid.length == 0 || ![percent isKindOfClass:[NSNumber class]] || percent.doubleValue <= 0) return;
    [self keepProgress:MIN(100.0, percent.doubleValue) achievement:aid];
    [self start];
    [self flush];
}

static BOOL GameRankExpired(long long until) {
    return until > 0 && (long long)(NSDate.date.timeIntervalSince1970 * 1000) >= until;
}

/** 同一个榜：过期的不记；到期晚的（新一周的）顶掉早的，哪怕分数小；同一周的留高的（一样高的留后来的：头像号是新挑的） */
- (void)keepScore:(long long)score until:(long long)until avatar:(NSInteger)avatar board:(NSString *)bid {
    if (GameRankExpired(until)) return;
    NSNumber *old = self.scores[bid];
    long long oldUntil = self.untils[bid].longLongValue;
    if (!old || GameRankExpired(oldUntil) || until > oldUntil || (until == oldUntil && score >= old.longLongValue)) {
        self.scores[bid] = @(score);
        self.untils[bid] = @(until);
        self.avatars[bid] = @(avatar);
    }
}

- (void)keepProgress:(double)percent achievement:(NSString *)aid {
    if (percent > self.progress[aid].doubleValue) self.progress[aid] = @(percent);
}

/** 记着的都交出去：登上了才交；交不上的放回去，下次再交 */
- (void)flush {
    if (![self authed] || (self.scores.count == 0 && self.progress.count == 0)) return;
    NSDictionary<NSString *, NSNumber *> *scores = [self.scores copy];
    NSDictionary<NSString *, NSNumber *> *untils = [self.untils copy];
    NSDictionary<NSString *, NSNumber *> *avatars = [self.avatars copy];
    NSDictionary<NSString *, NSNumber *> *progress = [self.progress copy];
    [self.scores removeAllObjects];
    [self.untils removeAllObjects];
    [self.avatars removeAllObjects];
    [self.progress removeAllObjects];
    __weak GameRank *me = self;
    for (NSString *bid in scores) {
        long long score = scores[bid].longLongValue;
        long long until = untils[bid].longLongValue;
        NSInteger avatar = avatars[bid].integerValue;
        // 周榜那一周已经过了：不交（交上去就算进新的一期）
        if (GameRankExpired(until)) continue;
        [GKLeaderboard submitScore:(NSInteger)score
                           context:(NSUInteger)avatar
                            player:GKLocalPlayer.localPlayer
                    leaderboardIDs:@[ bid ]
                 completionHandler:^(NSError *error) {
                     if (!error) return;
                     NSLog(@"[GameRank] 分数没交上，下次再交 %@：%@", bid, error.localizedDescription);
                     dispatch_async(dispatch_get_main_queue(), ^{
                         [me keepScore:score until:until avatar:avatar board:bid];
                     });
                 }];
    }
    if (progress.count == 0) return;
    NSMutableArray<GKAchievement *> *list = [NSMutableArray array];
    for (NSString *aid in progress) {
        GKAchievement *a = [[GKAchievement alloc] initWithIdentifier:aid];
        a.percentComplete = progress[aid].doubleValue;
        a.showsCompletionBanner = NO;
        [list addObject:a];
    }
    [GKAchievement reportAchievements:list
                withCompletionHandler:^(NSError *error) {
                    if (!error) return;
                    NSLog(@"[GameRank] 成就没报上，下次再报：%@", error.localizedDescription);
                    dispatch_async(dispatch_get_main_queue(), ^{
                        for (NSString *aid in progress) [me keepProgress:progress[aid].doubleValue achievement:aid];
                    });
                }];
}

// ---------------------------------------------------------------- 读榜

- (void)load:(NSDictionary *)msg {
    NSNumber *req = [msg[@"req"] isKindOfClass:[NSNumber class]] ? msg[@"req"] : @(-1);
    NSString *bid = msg[@"id"];
    NSInteger top = [msg[@"top"] isKindOfClass:[NSNumber class]] ? [msg[@"top"] integerValue] : 25;
    // 一次最多 100 行
    top = MAX(1, MIN(100, top));
    __weak GameRank *me = self;
    void (^fail)(NSString *) = ^(NSString *status) {
        dispatch_async(dispatch_get_main_queue(), ^{
            [me reply:@"game.rank" payload:@{@"req" : req, @"status" : status, @"rows" : @[], @"me" : [NSNull null]}];
        });
    };
    if (![bid isKindOfClass:[NSString class]] || bid.length == 0) {
        fail(@"error");
        return;
    }
    [self whenResolved:^(BOOL ok) {
        if (!ok) {
            fail(@"signed_out");
            return;
        }
        [GKLeaderboard loadLeaderboardsWithIDs:@[ bid ]
                             completionHandler:^(NSArray<GKLeaderboard *> *boards, NSError *error) {
                                 GKLeaderboard *board = boards.firstObject;
                                 if (error || !board) {
                                     NSLog(@"[GameRank] 读排行榜失败 %@：%@", bid, error.localizedDescription);
                                     fail(@"error");
                                     return;
                                 }
                                 [board loadEntriesForPlayerScope:GKLeaderboardPlayerScopeGlobal
                                                        timeScope:GKLeaderboardTimeScopeAllTime
                                                            range:NSMakeRange(1, (NSUInteger)top)
                                                completionHandler:^(GKLeaderboardEntry *mine, NSArray<GKLeaderboardEntry *> *entries, NSInteger total, NSError *err) {
                                                    if (err) {
                                                        NSLog(@"[GameRank] 读排行榜的名次失败 %@：%@", bid, err.localizedDescription);
                                                        fail(@"error");
                                                        return;
                                                    }
                                                    NSString *myId = GKLocalPlayer.localPlayer.gamePlayerID ?: @"";
                                                    NSMutableArray *rows = [NSMutableArray array];
                                                    for (GKLeaderboardEntry *e in entries) {
                                                        BOOL isMe = myId.length > 0 && [e.player.gamePlayerID isEqualToString:myId];
                                                        [rows addObject:[GameRank row:e me:isMe]];
                                                    }
                                                    id meRow = mine ? [GameRank row:mine me:YES] : [NSNull null];
                                                    dispatch_async(dispatch_get_main_queue(), ^{
                                                        [me reply:@"game.rank" payload:@{@"req" : req, @"status" : @"ok", @"rows" : rows, @"me" : meRow}];
                                                    });
                                                }];
                             }];
    }];
}

+ (NSDictionary *)row:(GKLeaderboardEntry *)e me:(BOOL)me {
    // context 是交分数时带的头像号；认不出的（太大）当没带
    NSUInteger avatar = e.context <= 9999 ? e.context : 0;
    return @{@"rank" : @(e.rank), @"name" : e.player.displayName ?: @"", @"score" : @(e.score), @"me" : @(me), @"avatar" : @(avatar)};
}

// ---------------------------------------------------------------- 玩家

- (void)player {
    __weak GameRank *me = self;
    [self whenResolved:^(BOOL ok) {
        GKLocalPlayer *p = [GKLocalPlayer localPlayer];
        if (!ok || !p.isAuthenticated) {
            [me reply:@"game.player" payload:@{@"status" : @"signed_out"}];
            return;
        }
        // Game Center 没有头衔、等级：只回名字（displayName 是好友看到的名字，alias 是玩家自己起的）
        NSString *name = p.alias.length > 0 ? p.alias : (p.displayName ?: @"");
        [me reply:@"game.player" payload:@{@"status" : @"ok", @"name" : name, @"title" : @"", @"level" : @0}];
    }];
}

// ---------------------------------------------------------------- 成就界面

- (void)showAchievements {
    __weak GameRank *me = self;
    [self whenResolved:^(BOOL ok) {
        UIViewController *host = me.presenter ? me.presenter() : nil;
        if (!ok || !host) {
            [me reply:@"game.achieveshow" payload:@{@"ok" : @NO}];
            return;
        }
        GKGameCenterViewController *vc = [[GKGameCenterViewController alloc] initWithState:GKGameCenterViewControllerStateAchievements];
        vc.gameCenterDelegate = me;
        [host presentViewController:vc animated:YES completion:nil];
        [me reply:@"game.achieveshow" payload:@{@"ok" : @YES}];
    }];
}

- (void)gameCenterViewControllerDidFinish:(GKGameCenterViewController *)gameCenterViewController {
    [gameCenterViewController dismissViewControllerAnimated:YES completion:nil];
}

@end

#endif
