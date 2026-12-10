// 脚本和 iOS 原生之间的桥，事件表见 assets/scripts/platform/platformNative.ts 的文件头。
//
// 广告：Google Mobile Ads（AdMob）+ 用户同意（UMP，欧洲等地要先问）+ 跟踪授权（ATT）。
// SDK 由 ./package.sh 选择 iOS 时 下载到 native/engine/ios/sdk/（不进仓库）；game.json 关了广告（CMakeLists 的 GAME_ADS）
// 或没下载时不链 SDK，照样能编译，只是没有广告（__has_include 判断）：告诉脚本这一版没有广告（off），
// 看广告的入口隐藏，也不弹广告同意和跟踪授权。
//
// 统计 + 崩溃报告：Firebase Analytics + Crashlytics，同样由 ./package.sh 下载到 sdk/firebase/；game.json 没开 firebase
// （CMakeLists 的 GAME_FIREBASE）、没放 GoogleService-Info.plist 或没下载时不链，game.track / game.userprop / game.error 直接丢掉。
// 统计收不收由 Info.plist 里的开关定（只有上架包收，docs/10 第 5.1 节）。
//
// 云存档：iCloud 键值存储（NSUbiquitousKeyValueStore，docs/04 第 6 节）。系统自带，不用 SDK、不用登录：用户登录了 iCloud 就能用，
// 卸载重装、换手机都拿得回进度。game.json 没开 ios.cloudSave（CMakeLists 的 GAME_CLOUD）时不编进来；
// 权限在 app.entitlements，没签名的包只是不同步。
#import "GameBridge.h"
#import "GameIap.h"

#import <SafariServices/SafariServices.h>
#import <UIKit/UIKit.h>
#include "platform/apple/JsbBridgeWrapper.h"

#if __has_include(<GoogleMobileAds/GoogleMobileAds.h>)
#import <AppTrackingTransparency/AppTrackingTransparency.h>
#import <GoogleMobileAds/GoogleMobileAds.h>
#import <UserMessagingPlatform/UserMessagingPlatform.h>
#define GAME_ADMOB 1
#else
#define GAME_ADMOB 0
#endif

#if __has_include(<FirebaseCore/FirebaseCore.h>)
#import <FirebaseAnalytics/FirebaseAnalytics.h>
#import <FirebaseCore/FirebaseCore.h>
#import <FirebaseCrashlytics/FirebaseCrashlytics.h>
#define GAME_HAS_FIREBASE 1
#else
#define GAME_HAS_FIREBASE 0
#endif

#ifndef GAME_CLOUD
#define GAME_CLOUD 0
#endif

static NSDictionary *GameParse(NSString *arg) {
    NSData *data = [(arg ?: @"{}") dataUsingEncoding:NSUTF8StringEncoding];
    id obj = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
    return [obj isKindOfClass:[NSDictionary class]] ? obj : @{};
}

static void GameSend(NSString *event, NSDictionary *payload) {
    NSData *data = [NSJSONSerialization dataWithJSONObject:(payload ?: @{}) options:0 error:nil];
    NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    [[JsbBridgeWrapper sharedInstance] dispatchEventToScript:event arg:json];
}

/** 游戏自己的那个窗口的根界面（不管上面有没有盖着别的界面） */
static UIViewController *GameBaseViewController(void) {
    UIWindow *window = nil;
    for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
        if ([scene isKindOfClass:[UIWindowScene class]]) {
            for (UIWindow *w in ((UIWindowScene *)scene).windows) {
                if (w.isKeyWindow) { window = w; break; }
            }
        }
    }
    if (!window) window = UIApplication.sharedApplication.delegate.window;
    return window.rootViewController;
}

static UIViewController *GameRootViewController(void) {
    UIViewController *vc = GameBaseViewController();
    while (vc.presentedViewController) vc = vc.presentedViewController;
    return vc;
}

#if GAME_ADMOB
@interface GameAds : NSObject <GADFullScreenContentDelegate, GADBannerViewDelegate>
@property(nonatomic, copy) NSString *rewardedUnit;
@property(nonatomic, copy) NSString *interstitialUnit;
@property(nonatomic, copy) NSString *bannerUnit;
@property(nonatomic, strong) GADRewardedAd *rewarded;
@property(nonatomic, strong) GADInterstitialAd *interstitial;
@property(nonatomic, strong) GADBannerView *banner;
@property(nonatomic, assign) BOOL earned;
// 加载失败后隔多久再试（秒）：15 秒起逐次加倍，最长 5 分钟；加载成功就重置。
// 上架前和刚上架时填充很低、断网时也会失败，不重试的话这一局入口一直是灰的
@property(nonatomic, assign) NSTimeInterval rewardedRetry;
@property(nonatomic, assign) NSTimeInterval interstitialRetry;
@property(nonatomic, assign) NSTimeInterval consentRetry;
@property(nonatomic, assign) BOOL rewardedLoading;
@property(nonatomic, assign) BOOL interstitialLoading;
// 横幅：拉到过（自动刷新失败时上一条还在，照样能显示）、正在拉、脚本这会儿要不要它露出来
@property(nonatomic, assign) BOOL bannerLoaded;
@property(nonatomic, assign) BOOL bannerLoading;
@property(nonatomic, assign) BOOL bannerShown;
// 第几代缓存：改过广告同意就加一（dropAds），上一代发出去的加载请求、排着的重试回来了不认
@property(nonatomic, assign) NSUInteger generation;
@end

static const NSTimeInterval GAME_RETRY_FIRST = 15;
static const NSTimeInterval GAME_RETRY_MAX = 300;

@implementation GameAds

+ (instancetype)shared {
    static GameAds *ads;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ ads = [[GameAds alloc] init]; });
    return ads;
}

/** 先问同意（UMP），再问跟踪授权（ATT），然后启动 SDK、预加载 */
- (void)startWithUnits:(NSDictionary *)units {
    self.rewardedUnit = units[@"rewarded"] ?: @"";
    self.interstitialUnit = units[@"interstitial"] ?: @"";
    self.bannerUnit = units[@"banner"] ?: @"";
    // 没配激励视频广告位就当这一版没有广告：不问同意、不问跟踪授权，看广告的入口隐藏
    if (self.rewardedUnit.length == 0) {
        GameSend(@"game.ads", @{@"ready" : @NO, @"off" : @YES});
        return;
    }
    [self askConsent];
}

- (void)askConsent {
    UMPRequestParameters *params = [[UMPRequestParameters alloc] init];
    [UMPConsentInformation.sharedInstance
        requestConsentInfoUpdateWithParameters:params
                             completionHandler:^(NSError *_Nullable error) {
                                 if (error) [self reportFail:@"consent" error:error];
                                 // 问同意本身失败了（第一次打开时连不上 Google 等）：同意状态停在「未知」、请求不了广告。
                                 // 不再问的话这一局广告入口一直是灰的，要杀掉重开；隔一会儿再问，间隔和拉广告失败的重试一样
                                 if (error && !UMPConsentInformation.sharedInstance.canRequestAds) {
                                     NSTimeInterval wait = MAX(self.consentRetry, GAME_RETRY_FIRST);
                                     self.consentRetry = MIN(GAME_RETRY_MAX, wait * 2);
                                     dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(wait * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{ [self askConsent]; });
                                 } else if (!error) {
                                     self.consentRetry = GAME_RETRY_FIRST;
                                 }
                                 [UMPConsentForm loadAndPresentIfRequiredFromViewController:GameRootViewController()
                                                                          completionHandler:^(NSError *_Nullable formError) {
                                                                              if (formError) [self reportFail:@"consent_form" error:formError];
                                                                              [self sendConsent];
                                                                              [self askTrackingThenStart];
                                                                          }];
                             }];
}

- (void)askTrackingThenStart {
    if (@available(iOS 14, *)) {
        [ATTrackingManager requestTrackingAuthorizationWithCompletionHandler:^(ATTrackingManagerAuthorizationStatus status) {
            dispatch_async(dispatch_get_main_queue(), ^{ [self startSdk]; });
        }];
    } else {
        [self startSdk];
    }
}

- (void)startSdk {
    if (!UMPConsentInformation.sharedInstance.canRequestAds) {
        // consent:false 让脚本那头插屏、横幅也停，之前发出的加载请求晚到的 ready 也不算
        GameSend(@"game.ads", @{@"ready" : @NO, @"consent" : @NO});
        return;
    }
    [GADMobileAds.sharedInstance startWithCompletionHandler:^(GADInitializationStatus *status) {
        // SDK 起来了：插屏、横幅从这时起就能请求，不用等激励视频加载好（激励一直拉不到时插屏、横幅原来也被挡着）
        // 隐私选项没打开成也会走到这里：激励视频可能早就拉好了，照实报，不然入口一直是灰的（拉好了就不会再拉、不会再报）
        GameSend(@"game.ads", @{@"ready" : @(self.rewarded != nil), @"started" : @YES});
        [self loadRewarded];
        [self loadInterstitial];
    }];
}

/** 拉广告失败：告诉脚本是哪种广告、错误码，脚本记一条埋点（ad_load_fail）；format 还有 consent、consent_form */
- (void)reportFail:(NSString *)format error:(NSError *)error {
    GameSend(@"game.adfail", @{@"format" : format, @"code" : @(error.code), @"msg" : error.localizedDescription ?: @""});
}

/** 能不能请求、展示广告 */
- (BOOL)eligible {
    return UMPConsentInformation.sharedInstance.canRequestAds;
}

/** 手上的三种广告全丢掉（是按改之前的同意拉的）：激励视频、插屏、横幅，在路上的请求回来也不认。全屏广告正放着时不会走到这里 */
- (void)dropAds {
    self.generation++;
    self.rewarded = nil;
    self.interstitial = nil;
    self.rewardedLoading = NO;
    self.interstitialLoading = NO;
    self.rewardedRetry = GAME_RETRY_FIRST;
    self.interstitialRetry = GAME_RETRY_FIRST;
    self.banner.delegate = nil;
    [self.banner removeFromSuperview];
    self.banner = nil;
    self.bannerLoaded = NO;
    self.bannerLoading = NO;
    GameSend(@"game.ads", @{@"ready" : @NO});
    GameSend(@"game.inter", @{@"ready" : @NO});
    [self sendBannerSpace];
}

- (void)loadRewarded {
    // 已经有一条或正在加载就不重复请求（点了入口、到点重试可能同时触发）
    if (self.rewardedUnit.length == 0 || self.rewarded || self.rewardedLoading) return;
    // 同意被收回后，排队的重试不再发请求
    if (!self.eligible) return;
    self.rewardedLoading = YES;
    NSUInteger generation = self.generation;
    [GADRewardedAd loadWithAdUnitID:self.rewardedUnit
                            request:[GADRequest request]
                  completionHandler:^(GADRewardedAd *ad, NSError *error) {
                      if (generation != self.generation) return;
                      self.rewardedLoading = NO;
                      self.rewarded = error ? nil : ad;
                      self.rewarded.fullScreenContentDelegate = self;
                      GameSend(@"game.ads", @{@"ready" : @(self.rewarded != nil)});
                      if (self.rewarded) {
                          self.rewardedRetry = GAME_RETRY_FIRST;
                      } else {
                          if (error) [self reportFail:@"rewarded" error:error];
                          NSTimeInterval wait = MAX(self.rewardedRetry, GAME_RETRY_FIRST);
                          self.rewardedRetry = MIN(GAME_RETRY_MAX, wait * 2);
                          dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(wait * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
                              if (generation == self.generation) [self loadRewarded];
                          });
                      }
                  }];
}

- (void)loadInterstitial {
    if (self.interstitialUnit.length == 0 || self.interstitial || self.interstitialLoading) return;
    if (!self.eligible) return;
    self.interstitialLoading = YES;
    NSUInteger generation = self.generation;
    [GADInterstitialAd loadWithAdUnitID:self.interstitialUnit
                                request:[GADRequest request]
                      completionHandler:^(GADInterstitialAd *ad, NSError *error) {
                          if (generation != self.generation) return;
                          self.interstitialLoading = NO;
                          self.interstitial = error ? nil : ad;
                          self.interstitial.fullScreenContentDelegate = self;
                          GameSend(@"game.inter", @{@"ready" : @(self.interstitial != nil)});
                          if (self.interstitial) {
                              self.interstitialRetry = GAME_RETRY_FIRST;
                          } else {
                              if (error) [self reportFail:@"interstitial" error:error];
                              NSTimeInterval wait = MAX(self.interstitialRetry, GAME_RETRY_FIRST);
                              self.interstitialRetry = MIN(GAME_RETRY_MAX, wait * 2);
                              dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(wait * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
                                  if (generation == self.generation) [self loadInterstitial];
                              });
                          }
                      }];
}

/** 展示前再查一次资格：缓存着广告、但这会儿已经请求不了了，丢掉并告诉脚本 */
- (BOOL)checkBeforeShow {
    if (self.eligible) return YES;
    [self dropAds];
    GameSend(@"game.ads", @{@"ready" : @NO, @"consent" : @NO});
    return NO;
}

- (void)showRewarded {
    if (![self checkBeforeShow] || !self.rewarded) {
        GameSend(@"game.rewarded", @{@"result" : @"not_ready"});
        [self loadRewarded];
        return;
    }
    self.earned = NO;
    [self.rewarded presentFromRootViewController:GameRootViewController()
                        userDidEarnRewardHandler:^{ self.earned = YES; }];
}

- (void)showInterstitial {
    if (![self checkBeforeShow] || !self.interstitial) {
        [self interstitialDone:NO];
        return;
    }
    [self.interstitial presentFromRootViewController:GameRootViewController()];
}

/** 插屏关掉了，或者没播成：告诉脚本，再拉下一条（先说没有了，免得脚本当还有一条） */
- (void)interstitialDone:(BOOL)shown {
    self.interstitial = nil;
    GameSend(@"game.inter", @{@"ready" : @NO});
    GameSend(@"game.interstitial", @{@"shown" : @(shown)});
    [self loadInterstitial];
}

#pragma mark 横幅

/** game.banner：{load:true} 后台拉，不显示；{show:true | false} 显示 / 收起 */
- (void)bannerMessage:(NSDictionary *)msg {
    if (self.bannerUnit.length == 0) return;
    if ([msg[@"load"] boolValue]) {
        [self loadBanner];
        return;
    }
    self.bannerShown = [msg[@"show"] boolValue];
    if (self.bannerShown) [self loadBanner];
    [self applyBanner];
}

- (void)loadBanner {
    if (self.bannerLoaded || self.bannerLoading) return;
    if (!self.eligible) return;
    if (!self.banner) {
        // 挂在游戏自己的界面上：正放着全屏广告时取最上面那层，会挂到广告的界面上、跟着它一起没了
        UIViewController *vc = GameBaseViewController();
        if (!vc) return;
        CGFloat width = vc.view.bounds.size.width;
        self.banner = [[GADBannerView alloc] initWithAdSize:GADCurrentOrientationAnchoredAdaptiveBannerAdSizeWithWidth(width)];
        self.banner.adUnitID = self.bannerUnit;
        self.banner.rootViewController = vc;
        self.banner.delegate = self;
        self.banner.hidden = YES;
        self.banner.translatesAutoresizingMaskIntoConstraints = NO;
        [vc.view addSubview:self.banner];
        [NSLayoutConstraint activateConstraints:@[
            [self.banner.bottomAnchor constraintEqualToAnchor:vc.view.safeAreaLayoutGuide.bottomAnchor],
            [self.banner.centerXAnchor constraintEqualToAnchor:vc.view.centerXAnchor],
        ]];
    }
    self.bannerLoading = YES;
    [self.banner loadRequest:[GADRequest request]];
}

- (void)applyBanner {
    if (!self.banner) return;
    self.banner.hidden = !(self.bannerShown && self.bannerLoaded && self.eligible);
    [self sendBannerSpace];
}

/** 告诉脚本横幅的上沿离屏幕底边占屏幕高的几分之几；没拉到是 0 */
- (void)sendBannerSpace {
    double space = 0;
    UIView *view = self.banner.superview;
    if (self.bannerLoaded && view.bounds.size.height > 0) {
        space = (CGSizeFromGADAdSize(self.banner.adSize).height + view.safeAreaInsets.bottom) / view.bounds.size.height;
    }
    GameSend(@"game.banner", @{@"space" : @(space)});
}

- (void)bannerViewDidReceiveAd:(GADBannerView *)bannerView {
    if (bannerView != self.banner) return;
    self.bannerLoading = NO;
    self.bannerLoaded = YES;
    [self applyBanner];
}

- (void)bannerView:(GADBannerView *)bannerView didFailToReceiveAdWithError:(NSError *)error {
    if (bannerView != self.banner) return;
    self.bannerLoading = NO;
    [self reportFail:@"banner" error:error];
    [self sendBannerSpace];
}

- (void)openPrivacyOptions {
    [UMPConsentForm presentPrivacyOptionsFormFromViewController:GameRootViewController()
                                              completionHandler:^(NSError *_Nullable error) {
                                                  // 表单打不开（没网、这个地区不需要）回给脚本提示；改完同意重新判断：原来不同意、现在同意了就初始化并拉广告
                                                  GameSend(@"game.privacy", @{@"ok" : @(error == nil)});
                                                  // 表单开过了，同意可能改了：改之前拉的广告不能再放，丢掉按新的重新拉
                                                  if (!error) [self dropAds];
                                                  [self sendConsent];
                                                  [self startSdk];
                                              }];
}

/** game.consent：这个用户要不要「隐私选项」入口（UMP 说需要才给，欧洲等地） */
- (void)sendConsent {
    BOOL required = UMPConsentInformation.sharedInstance.privacyOptionsRequirementStatus == UMPPrivacyOptionsRequirementStatusRequired;
    GameSend(@"game.consent", @{@"privacy" : @(required)});
}

#pragma mark GADFullScreenContentDelegate

- (void)adDidDismissFullScreenContent:(id<GADFullScreenPresentingAd>)ad {
    if (ad == self.rewarded) {
        GameSend(@"game.rewarded", @{@"result" : self.earned ? @"done" : @"skipped"});
        self.rewarded = nil;
        GameSend(@"game.ads", @{@"ready" : @NO});
        [self loadRewarded];
    } else if (ad == self.interstitial) {
        [self interstitialDone:YES];
    }
}

- (void)ad:(id<GADFullScreenPresentingAd>)ad didFailToPresentFullScreenContentWithError:(NSError *)error {
    if (ad == self.rewarded) {
        GameSend(@"game.rewarded", @{@"result" : @"show_failed"});
        self.rewarded = nil;
        GameSend(@"game.ads", @{@"ready" : @NO});
        [self loadRewarded];
    } else if (ad == self.interstitial) {
        [self interstitialDone:NO];
    }
}

@end
#endif

#if GAME_HAS_FIREBASE
/** game.track：参数只收字符串、数字、布尔（布尔记成 0 / 1），名字和长度脚本那头已经按 Firebase 的规矩截好 */
static void GameTrack(NSDictionary *o) {
    NSString *name = o[@"name"];
    if (![name isKindOfClass:[NSString class]] || name.length == 0 || ![FIRApp defaultApp]) return;
    NSMutableDictionary *params = [NSMutableDictionary dictionary];
    NSDictionary *raw = [o[@"params"] isKindOfClass:[NSDictionary class]] ? o[@"params"] : @{};
    for (NSString *k in raw) {
        id v = raw[k];
        if ([v isKindOfClass:[NSNumber class]]) {
            BOOL isBool = CFGetTypeID((__bridge CFTypeRef)v) == CFBooleanGetTypeID();
            params[k] = isBool ? @([v boolValue] ? 1 : 0) : v;
        } else if ([v isKindOfClass:[NSString class]]) {
            params[k] = v;
        }
    }
    [FIRAnalytics logEventWithName:name parameters:params];
}

/** game.userprop：用户属性，值是文字 */
static void GameUserProperty(NSDictionary *o) {
    NSString *name = o[@"name"];
    NSString *value = o[@"value"];
    if (![name isKindOfClass:[NSString class]] || name.length == 0 || ![value isKindOfClass:[NSString class]] || ![FIRApp defaultApp]) return;
    [FIRAnalytics setUserPropertyString:value forName:name];
}

/** game.error：脚本里没接住的错误。按脚本的调用栈（V8 的「    at 函数名 (文件:行:列)」）记成「非致命」问题，Crashlytics 按调用栈归类 */
static void GameScriptError(NSDictionary *o) {
    if (![FIRApp defaultApp]) return;
    NSString *message = [o[@"message"] isKindOfClass:[NSString class]] ? o[@"message"] : @"";
    NSString *stack = [o[@"stack"] isKindOfClass:[NSString class]] ? o[@"stack"] : @"";
    static NSRegularExpression *frame;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        frame = [NSRegularExpression regularExpressionWithPattern:@"^\\s*at (?:(.+?) \\()?(.+?):(\\d+):\\d+\\)?\\s*$" options:0 error:nil];
    });
    NSMutableArray<FIRStackFrame *> *frames = [NSMutableArray array];
    for (NSString *line in [stack componentsSeparatedByString:@"\n"]) {
        NSTextCheckingResult *m = [frame firstMatchInString:line options:0 range:NSMakeRange(0, line.length)];
        if (!m) continue;
        NSRange fnRange = [m rangeAtIndex:1];
        NSString *fn = fnRange.location == NSNotFound ? @"<anonymous>" : [line substringWithRange:fnRange];
        NSString *file = [[line substringWithRange:[m rangeAtIndex:2]] lastPathComponent];
        NSInteger lineNo = [[line substringWithRange:[m rangeAtIndex:3]] integerValue];
        [frames addObject:[FIRStackFrame stackFrameWithSymbol:fn file:file line:lineNo]];
        if (frames.count >= 64) break;
    }
    if (frames.count == 0) [frames addObject:[FIRStackFrame stackFrameWithSymbol:@"<unknown>" file:@"script" line:0]];
    FIRExceptionModel *model = [FIRExceptionModel exceptionModelWithName:@"ScriptError" reason:message];
    model.stackTrace = frames;
    [[FIRCrashlytics crashlytics] recordExceptionModel:model];
}
#endif

#if GAME_CLOUD
#pragma mark 云存档（iCloud 键值存储）

// 整份存档存在一个键里（几十 KB，键值存储一个键最多 1 MB、整个 App 最多 1 MB）。
// 上限按 UTF-8 编码后的字节算（原来按 NSString 的字符数：中文、表情一个字符好几个字节，没到上限的也可能超）
static NSString *const GAME_CLOUD_KEY = @"save";
static const NSUInteger GAME_CLOUD_MAX = 900 * 1024;

// 待同步的那份（Animal Out 的 issue #10 第 5 条）：键值存储写进去只是进了本机缓存，传没传到 iCloud 系统不说；
// 重装后第一次从 iCloud 下载完之前写的还会被系统整个丢掉（InitialSyncChange）。所以脚本最后推来的一份另存在本机
// （Application Support 里一个文件，杀掉游戏也在），打开游戏、回到前台、第一次下载完、换了 iCloud 账号、别的设备改了、
// 超出配额时都拿它和键值存储里的那份对一遍：存储里的更好就不要它了（那份会交给脚本），不然再写一遍。
// 「写进本机缓存」不等于「云端有了」：这份只有被更好的云端档、或脚本推来的下一份顶掉时才扔
static NSString *gCloudPending;
static BOOL gCloudPendingLoaded;

static NSURL *GameCloudPendingFile(void) {
    NSURL *dir = [[NSFileManager defaultManager] URLForDirectory:NSApplicationSupportDirectory inDomain:NSUserDomainMask appropriateForURL:nil create:YES error:nil];
    return [dir URLByAppendingPathComponent:@"game_cloud_pending.json"];
}

static NSString *GameCloudPending(void) {
    if (!gCloudPendingLoaded) {
        gCloudPendingLoaded = YES;
        NSURL *file = GameCloudPendingFile();
        gCloudPending = file ? [NSString stringWithContentsOfURL:file encoding:NSUTF8StringEncoding error:nil] : nil;
    }
    return gCloudPending;
}

/** 换一份待同步的；nil 是不要了。文件写不进去时内存里那份照样用（这次运行里还能补传） */
static void GameCloudSetPending(NSString *data) {
    gCloudPendingLoaded = YES;
    gCloudPending = data.length > 0 ? [data copy] : nil;
    NSURL *file = GameCloudPendingFile();
    if (!file) return;
    NSError *error = nil;
    if (gCloudPending) {
        if (![gCloudPending writeToURL:file atomically:YES encoding:NSUTF8StringEncoding error:&error]) NSLog(@"[GameCloud] 待同步的存档没存下来: %@", error);
    } else {
        [[NSFileManager defaultManager] removeItemAtURL:file error:nil];
    }
}

/** 一份存档里的一个数（level 是进度，savedAt 是存的时刻）：读不出来算 0 */
static long long GameCloudNumber(NSString *text, NSString *key) {
    if (text.length == 0) return 0;
    id obj = [NSJSONSerialization JSONObjectWithData:[text dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
    if (![obj isKindOfClass:[NSDictionary class]]) return 0;
    id v = ((NSDictionary *)obj)[key];
    return [v isKindOfClass:[NSNumber class]] ? [v longLongValue] : 0;
}

/** 云端那份是不是比要推的这份好：关卡大的好，关卡一样后存的好（和脚本的 PlayerData.compareCloud 同一个规则） */
static BOOL GameCloudBetter(NSString *stored, NSString *data) {
    long long a = GameCloudNumber(stored, @"level"), b = GameCloudNumber(data, @"level");
    if (a != b) return a > b;
    return GameCloudNumber(stored, @"savedAt") > GameCloudNumber(data, @"savedAt");
}

/** 云端有存档就交给脚本（脚本按进度和时间挑哪份） */
static void GameCloudSendStored(void) {
    NSString *data = [[NSUbiquitousKeyValueStore defaultStore] stringForKey:GAME_CLOUD_KEY];
    if (data.length > 0) GameSend(@"game.cloud", @{@"data" : data});
}

/** 把待同步的那份写进键值存储。存储里那份更好时不覆盖、这份也不要了，返回 NO（那份要交给脚本，谁调谁交）：
 *  重装后刚开局写的第 1 关不会冲掉云端的进度；同一关时旧设备的旧档也不会冲掉后存的那份。
 *  先比存档版本：存储里那份是以后版本存的，这个旧客户端无论如何不覆盖。
 *  存储里那份一字不差是 replace（脚本确认的坏档、本机已经另存了）时照样覆盖，不然它进度大就一直挡着本机的备份 */
static BOOL GameCloudPush(NSString *replace) {
    NSString *data = GameCloudPending();
    if (data.length == 0) return YES;
    NSUbiquitousKeyValueStore *store = [NSUbiquitousKeyValueStore defaultStore];
    NSString *stored = [store stringForKey:GAME_CLOUD_KEY];
    // 已经在本机缓存里了：云端收没收到不知道，这份接着留着
    if ([stored isEqualToString:data]) return YES;
    BOOL isReplace = [replace isKindOfClass:[NSString class]] && replace.length > 0 && [stored isEqualToString:replace];
    if (GameCloudNumber(stored, @"version") > GameCloudNumber(data, @"version") || (GameCloudBetter(stored, data) && !isReplace)) {
        GameCloudSetPending(nil);
        return NO;
    }
    [store setString:data forKey:GAME_CLOUD_KEY];
    return YES;
}

/** 存储里那份交给脚本，再把待同步的那份对一遍（打开游戏、回到前台、系统说存储变了时） */
static void GameCloudSync(void) {
    GameCloudSendStored();
    GameCloudPush(nil);
}

/** 开始读云存档：先交出本机缓存里的那份、补传上次没确认的；之后系统发通知、回到前台时再对一遍 */
static void GameCloudLoad(void) {
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        [[NSNotificationCenter defaultCenter] addObserverForName:NSUbiquitousKeyValueStoreDidChangeExternallyNotification
                                                          object:[NSUbiquitousKeyValueStore defaultStore]
                                                           queue:[NSOperationQueue mainQueue]
                                                      usingBlock:^(NSNotification *note) {
                                                          NSNumber *reason = note.userInfo[NSUbiquitousKeyValueStoreChangeReasonKey];
                                                          NSInteger why = reason ? reason.integerValue : NSUbiquitousKeyValueStoreServerChange;
                                                          // 超出配额：刚写的没传上去，缓存里的不是云端的，不交给脚本。待同步的那份留着，
                                                          // 脚本推来下一份、下次打开时再试（不在这里马上重写：还是超，会来回转）
                                                          if (why == NSUbiquitousKeyValueStoreQuotaViolationChange) {
                                                              NSLog(@"[GameCloud] iCloud 键值存储超出配额，这份存档还没传上去");
                                                              return;
                                                          }
                                                          // 别的设备改的：不是存档这个键的不管。第一次下载完、换了账号的不看是哪个键：
                                                          // 之前写的可能被系统丢了，都要对一遍
                                                          if (why == NSUbiquitousKeyValueStoreServerChange) {
                                                              NSArray *keys = note.userInfo[NSUbiquitousKeyValueStoreChangedKeysKey];
                                                              if (keys && ![keys containsObject:GAME_CLOUD_KEY]) return;
                                                          }
                                                          GameCloudSync();
                                                      }];
        // 回到前台：请系统同步一次，再对一遍（在后台时别的设备改了、网络通了）
        [[NSNotificationCenter defaultCenter] addObserverForName:UIApplicationWillEnterForegroundNotification
                                                          object:nil
                                                           queue:[NSOperationQueue mainQueue]
                                                      usingBlock:^(NSNotification *note) {
                                                          [[NSUbiquitousKeyValueStore defaultStore] synchronize];
                                                          GameCloudSync();
                                                      }];
        [[NSUbiquitousKeyValueStore defaultStore] synchronize];
    });
    GameCloudSync();
}

/** 存档推到云端：先另存成待同步的那份，再写进键值存储（规则见 GameCloudPush）；存储里那份更好就把它交给脚本。
 *  太大的不存也不留（一个键最多 1 MB，写进去也传不上去），控制台写一行，不当成传上去了 */
static void GameCloudSave(NSDictionary *msg) {
    NSString *data = msg[@"data"];
    if (![data isKindOfClass:[NSString class]] || data.length == 0) return;
    NSUInteger bytes = [data lengthOfBytesUsingEncoding:NSUTF8StringEncoding];
    if (bytes == 0 || bytes > GAME_CLOUD_MAX) {
        NSLog(@"[GameCloud] 存档 %lu 字节，超过云存档上限 %lu，没有传", (unsigned long)bytes, (unsigned long)GAME_CLOUD_MAX);
        return;
    }
    GameCloudSetPending(data);
    if (!GameCloudPush(msg[@"replace"])) GameCloudSendStored();
}
#endif

@implementation GameBridge

+ (void)setup {
#if GAME_HAS_FIREBASE
    // 包里有 GoogleService-Info.plist 才启动（没有时 FIRApp configure 会直接崩）
    if (![FIRApp defaultApp] && [[NSBundle mainBundle] pathForResource:@"GoogleService-Info" ofType:@"plist"]) {
        [FIRApp configure];
        // 每条事件都带构建号（GA 里注册成文字维度，所以传文字，docs/05 第 7 节）：同一个版本名会有几个构建号
        NSString *build = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"CFBundleVersion"];
        [FIRAnalytics setDefaultEventParameters:@{@"build" : build ?: @"0"}];
    }
#endif
    JsbBridgeWrapper *bridge = [JsbBridgeWrapper sharedInstance];

    [bridge addScriptEventListener:@"game.track"
                          listener:^(NSString *arg) {
#if GAME_HAS_FIREBASE
                              GameTrack(GameParse(arg));
#endif
                          }];

    [bridge addScriptEventListener:@"game.userprop"
                          listener:^(NSString *arg) {
#if GAME_HAS_FIREBASE
                              GameUserProperty(GameParse(arg));
#endif
                          }];

    [bridge addScriptEventListener:@"game.error"
                          listener:^(NSString *arg) {
#if GAME_HAS_FIREBASE
                              GameScriptError(GameParse(arg));
#endif
                          }];

    [bridge addScriptEventListener:@"game.init"
                          listener:^(NSString *arg) {
#if GAME_ADMOB
                              NSDictionary *units = GameParse(arg)[@"ads"];
                              [[GameAds shared] startWithUnits:[units isKindOfClass:[NSDictionary class]] ? units : @{}];
#else
                              GameSend(@"game.ads", @{@"ready" : @NO, @"off" : @YES});
#endif
                          }];

    [bridge addScriptEventListener:@"game.rewarded"
                          listener:^(NSString *arg) {
#if GAME_ADMOB
                              [[GameAds shared] showRewarded];
#else
                              GameSend(@"game.rewarded", @{@"result" : @"not_ready"});
#endif
                          }];

    [bridge addScriptEventListener:@"game.interstitial"
                          listener:^(NSString *arg) {
#if GAME_ADMOB
                              [[GameAds shared] showInterstitial];
#else
                              GameSend(@"game.interstitial", @{});
#endif
                          }];

    [bridge addScriptEventListener:@"game.interload"
                          listener:^(NSString *arg) {
#if GAME_ADMOB
                              [[GameAds shared] loadInterstitial];
#endif
                          }];

    [bridge addScriptEventListener:@"game.banner"
                          listener:^(NSString *arg) {
#if GAME_ADMOB
                              [[GameAds shared] bannerMessage:GameParse(arg)];
#endif
                          }];

    [bridge addScriptEventListener:@"game.privacy"
                          listener:^(NSString *arg) {
#if GAME_ADMOB
                              [[GameAds shared] openPrivacyOptions];
#endif
                          }];

    // 在应用里打开网页（隐私政策）
    [bridge addScriptEventListener:@"game.web"
                          listener:^(NSString *arg) {
                              NSString *s = GameParse(arg)[@"url"];
                              NSURL *url = [s isKindOfClass:[NSString class]] && [s hasPrefix:@"https://"] ? [NSURL URLWithString:s] : nil;
                              if (url) [GameRootViewController() presentViewController:[[SFSafariViewController alloc] initWithURL:url] animated:YES completion:nil];
                          }];

    // 充值（GameIap.mm）：付款队列一启动就接上，没走完的那几笔才收得到
    [GameIap shared].send = ^(NSString *event, NSDictionary *payload) {
        GameSend(event, payload);
    };
    [[GameIap shared] start];
    [bridge addScriptEventListener:@"game.iapload"
                          listener:^(NSString *arg) {
                              NSArray *ids = GameParse(arg)[@"ids"];
                              [[GameIap shared] load:[ids isKindOfClass:[NSArray class]] ? ids : @[]];
                          }];
    [bridge addScriptEventListener:@"game.buy"
                          listener:^(NSString *arg) {
                              NSString *pid = GameParse(arg)[@"id"];
                              [[GameIap shared] buy:[pid isKindOfClass:[NSString class]] ? pid : @""];
                          }];
    [bridge addScriptEventListener:@"game.iapdone"
                          listener:^(NSString *arg) {
                              NSString *token = GameParse(arg)[@"token"];
                              [[GameIap shared] done:[token isKindOfClass:[NSString class]] ? token : @""];
                          }];
    [bridge addScriptEventListener:@"game.restore"
                          listener:^(NSString *arg) {
                              [[GameIap shared] restore];
                          }];

    // 云存档（platformNative.ts 的 cloudWatch / cloudSave）
    [bridge addScriptEventListener:@"game.cloudload"
                          listener:^(NSString *arg) {
#if GAME_CLOUD
                              GameCloudLoad();
#endif
                          }];

    [bridge addScriptEventListener:@"game.cloudsave"
                          listener:^(NSString *arg) {
#if GAME_CLOUD
                              GameCloudSave(GameParse(arg));
#endif
                          }];

    [bridge addScriptEventListener:@"game.vibrate"
                          listener:^(NSString *arg) {
                              NSString *kind = GameParse(arg)[@"kind"];
                              UIImpactFeedbackStyle style = UIImpactFeedbackStyleMedium;
                              if ([kind isEqualToString:@"light"]) style = UIImpactFeedbackStyleLight;
                              if ([kind isEqualToString:@"heavy"]) style = UIImpactFeedbackStyleHeavy;
                              UIImpactFeedbackGenerator *gen = [[UIImpactFeedbackGenerator alloc] initWithStyle:style];
                              [gen impactOccurred];
                          }];

    [bridge addScriptEventListener:@"game.share"
                          listener:^(NSString *arg) {
                              NSString *text = GameParse(arg)[@"text"] ?: @"";
                              UIViewController *vc = GameRootViewController();
                              UIActivityViewController *share = [[UIActivityViewController alloc] initWithActivityItems:@[ text ]
                                                                                                  applicationActivities:nil];
                              share.popoverPresentationController.sourceView = vc.view;
                              share.completionWithItemsHandler = ^(UIActivityType type, BOOL completed, NSArray *items, NSError *error) {
                                  GameSend(@"game.share", @{@"ok" : @(completed)});
                              };
                              [vc presentViewController:share animated:YES completion:nil];
                          }];
}

@end
