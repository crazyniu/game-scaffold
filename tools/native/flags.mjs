// What tells a release package from a test package in platform.json (apply.mjs; client/tests/testOpen.test.ts).
//   GAME_RELEASE=1      store packages: iOS IPA, Android AAB
//   GAME_CHEATS=1       packages for a device (package.sh sets it on both platforms; a release takes no notice of it)
//   GAME_LOOK=release   a test package that looks and plays like the store's: test ad units, no test mode, real locks. Only the hidden
//                       switch on the version line in Settings opens everything (core/meta/testOpen.ts)

export function buildFlags(env) {
  const storeRelease = env.GAME_RELEASE === '1';
  const plain = env.GAME_LOOK === 'release' && !storeRelease;
  const device = env.GAME_CHEATS === '1' && !storeRelease;
  return { storeRelease, testCheats: device && !plain, testMode: !storeRelease && !plain, testOpen: device };
}
