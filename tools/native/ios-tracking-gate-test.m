// Check of GameTrackingGate.h: when may iOS show the tracking question. Compiled and run on a Mac by client/tests/trackingGate.test.ts
// (./run.sh check there); by hand:
//   clang -fobjc-arc -framework Foundation -I client/native/engine/ios/game tools/native/ios-tracking-gate-test.m -o /tmp/gate && /tmp/gate
#import <Foundation/Foundation.h>
#import "GameTrackingGate.h"

static int failures = 0;

static void expect(BOOL got, BOOL want, const char *name) {
    printf("%s %s -> %s\n", got == want ? "ok  " : "FAIL", name, want ? "ask" : "do not ask");
    if (got != want) failures++;
}

/** Vendor string: all agreed, Google as told */
static NSString *vendors(BOOL google) {
    NSMutableString *s = [NSMutableString string];
    for (NSUInteger i = 1; i <= 1000; i++) [s appendString:(i != GameGoogleTcfVendorId || google ? @"1" : @"0")];
    return s;
}

int main(void) {
    @autoreleasepool {
        NSString *all = @"11111111111";
        NSString *yes = vendors(YES), *noGoogle = vendors(NO);

        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @1, all, yes), YES, "GDPR, all agreed");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @1, @"1111", yes), YES, "GDPR, just the four purposes");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @"1", all, yes), YES, "GDPR flag as text");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @1, @"00000000000", @"0000"), NO, "GDPR, all refused");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @1, @"10000000000", yes), NO, "only storage agreed");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @1, @"0111", yes), NO, "purpose 1 missing");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @1, @"1011", yes), NO, "purpose 2 missing");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @1, @"1101", yes), NO, "purpose 3 missing");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @1, @"1110", yes), NO, "purpose 4 missing");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @1, all, noGoogle), NO, "Google refused");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @1, all, @"111"), NO, "vendor string too short");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @1, nil, nil), NO, "purposes and vendors not written");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, nil, all, yes), NO, "obtained, GDPR flag not written");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @0, all, yes), NO, "obtained, GDPR does not apply");
        expect(GameTrackingPromptAllowed(GameConsentObtained, NO, @"x", all, yes), NO, "GDPR flag not readable");
        expect(GameTrackingPromptAllowed(GameConsentObtained, YES, @1, all, yes), NO, "obtained before, but the update or form failed");

        expect(GameTrackingPromptAllowed(GameConsentRequired, NO, @1, all, yes), NO, "form not filled in");
        expect(GameTrackingPromptAllowed(GameConsentRequired, NO, nil, nil, nil), NO, "required, nothing written");
        expect(GameTrackingPromptAllowed(GameConsentUnknown, NO, nil, nil, nil), NO, "state unknown");
        expect(GameTrackingPromptAllowed(GameConsentUnknown, NO, @0, nil, nil), NO, "state unknown, GDPR does not apply");

        expect(GameTrackingPromptAllowed(GameConsentNotRequired, NO, nil, nil, nil), YES, "not required, no GDPR flag");
        expect(GameTrackingPromptAllowed(GameConsentNotRequired, NO, @0, nil, nil), YES, "not required, GDPR does not apply");
        expect(GameTrackingPromptAllowed(GameConsentNotRequired, NO, @1, all, yes), NO, "not required, yet GDPR applies");
        expect(GameTrackingPromptAllowed(GameConsentNotRequired, YES, nil, nil, nil), NO, "not required, but the update or form failed");
        expect(GameTrackingPromptAllowed(GameConsentNotRequired, NO, @[], nil, nil), NO, "GDPR flag of a wrong type");
    }
    return failures ? 1 : 0;
}
