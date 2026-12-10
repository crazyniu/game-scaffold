// 排行榜和成就：Game Center（GameKit，docs/01 第 4.14 节，docs/04 第 6.1 节）
#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>

@interface GameRank : NSObject
+ (instancetype)shared;
/** 读榜：前 top 名 + 自己那一行，回 game.rank {req, status, rows, me} */
- (void)load:(NSDictionary *)msg;
/** 交分数 {id, score} */
- (void)submit:(NSDictionary *)msg;
/** 报成就进度 {id, percent} */
- (void)achieve:(NSDictionary *)msg;
/** 玩家点了「登录」：出 Game Center 的登录界面，回 game.ranksignin {ok} */
- (void)signIn;
/** 打开 Game Center 自带的成就界面，回 game.achieveshow {ok} */
- (void)showAchievements;
/** 个人资料页：Game Center 里的名字，回 game.player {status, name, title, level}（没登上 signed_out） */
- (void)player;
/** 回给脚本用、往哪个界面上盖（GameBridge 给） */
@property(nonatomic, copy) void (^send)(NSString *event, NSDictionary *payload);
@property(nonatomic, copy) UIViewController * (^presenter)(void);
@end
