// May the tracking question (ATT) be shown? Looks only at the result of the consent form and touches neither UMP nor ATT, so that it
// can be compiled and checked on its own (client/tests/trackingGate.test.ts, docs/06 §3).
//
// Apple 5.1.1(iv): who did not agree to tracking on the consent form must not be asked again by ATT (a live game was rejected for it on
// 2026-12-08). So it is shown in two cases only:
//   1. UMP says that no consent is needed here (NotRequired), and nothing says that GDPR applies;
//   2. consent was obtained, GDPR applies (IABTCF_gdprApplies = 1), and the player agreed to the first four purposes the ads need
//      (1 store and access information, 2 limited data to choose ads, 3 profiles for personalised ads, 4 use them) and to Google.
// Never otherwise: state unknown or still required, the update or the form failed this time, the GDPR flag missing or neither 0 nor 1,
// only storage agreed, Google refused. Without ATT the ads are requested as not personalised (canRequestAds decides whether at all).
#import <Foundation/Foundation.h>

typedef NS_ENUM(NSInteger, GameConsentState) {
    GameConsentUnknown = 0,
    GameConsentRequired,
    GameConsentNotRequired,
    GameConsentObtained,
};

/** Google's number in the vendor list of the IAB TCF */
static const NSUInteger GameGoogleTcfVendorId = 755;

/** Is bit n (counted from 1) of a TCF string of 0 and 1 set? */
static inline BOOL GameTcfBit(NSString *bits, NSUInteger n) {
    return n >= 1 && bits.length >= n && [bits characterAtIndex:n - 1] == '1';
}

/**
 * gdprApplies: the raw value of IABTCF_gdprApplies in NSUserDefaults (nil = not written; UMP writes a number, "0" / "1" count too).
 * consentFailed: updating the consent state or the form ended with an error this time. UMP may still allow ads by the last consent,
 * but nobody confirmed today that the player still agrees to tracking
 */
static inline BOOL GameTrackingPromptAllowed(GameConsentState state, BOOL consentFailed, id gdprApplies, NSString *purposes, NSString *vendors) {
    if (consentFailed) return NO;
    NSInteger applies = -1;  // not written
    if ([gdprApplies isKindOfClass:NSNumber.class] || [gdprApplies isKindOfClass:NSString.class]) {
        NSString *text = [gdprApplies description];
        if ([text isEqualToString:@"0"]) applies = 0;
        else if ([text isEqualToString:@"1"]) applies = 1;
        else return NO;
    } else if (gdprApplies != nil) {
        return NO;
    }
    if (state == GameConsentNotRequired) return applies != 1;
    if (state != GameConsentObtained || applies != 1) return NO;
    return GameTcfBit(purposes, 1) && GameTcfBit(purposes, 2) && GameTcfBit(purposes, 3) && GameTcfBit(purposes, 4) &&
           GameTcfBit(vendors, GameGoogleTcfVendorId);
}
