// 排行榜和成就：Game Center（GameKit，docs/01 第 4.14 节，docs/04 第 6.1 节）
#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>

@interface GameRank : NSObject
+ (instancetype)shared;
/** Read a board {req, id, top}: the first places and the player's own row, answered with game.rank {req, status, rows, me, stale} */
- (void)load:(NSDictionary *)msg;
/** Shows the Game Center sign-in when the system offers one, answered with game.ranksignin {ok} */
- (void)signIn;
/** 交分数 {id, score, until} */
- (void)submit:(NSDictionary *)msg;
/** 报成就进度 {id, percent, banner} */
- (void)achieve:(NSDictionary *)msg;
/** 回给脚本用、往哪个界面上盖（GameBridge 给） */
@property(nonatomic, copy) void (^send)(NSString *event, NSDictionary *payload);
@property(nonatomic, copy) UIViewController * (^presenter)(void);
@end
