// What the settings inside a built store package must say (tools/release/audit.mjs, tools/native/archive.mjs; tests: client/tests/packageConfig.test.ts).

/**
 * Engine splash, from src/settings*.json in the package. Cocos takes our picture (client/settings/splash-logo.png) only with the
 * registration file client/settings/v2/packages/information.json AND the uuid of the scaffold project in client/package.json. Without
 * one of them it puts its own logo there and says so only in its build log: Tile Cove 1.0.1 and 1.0.2 were live with it.
 * Returns { level: 'ok' | 'warn' | 'bad', text }
 */
export function splashCheck(settings, platform, ourLogo) {
  const splash = settings.splashScreen ?? {};
  const time = Number(splash.totalTime ?? 0);
  const type = splash.logo?.type;
  if (type === 'custom') {
    const packed = Buffer.from(String(splash.logo.base64 ?? '').split(',').pop() ?? '', 'base64');
    if (packed.length && ourLogo && !packed.equals(ourLogo)) return { level: 'bad', text: 'engine splash: logo type "custom", but the picture is not client/settings/splash-logo.png' };
    return { level: 'ok', text: `engine splash: our picture (logo type "custom"), ${time} ms` };
  }
  // The iOS builds of the scaffold show the engine splash for 0 ms (the launch screen stands there): nothing to see, but the setup is wrong
  if (platform === 'ios' && time === 0) return { level: 'warn', text: `engine splash: logo type "${type}", shown for 0 ms. Android built from this checkout would show the engine's own logo` };
  return {
    level: 'bad',
    text: `engine splash: logo type "${type}" for ${time} ms, the engine's own logo. Either client/settings/v2/packages/information.json is missing on this machine (copy it from game-scaffold) or client/package.json has another uuid than the scaffold's (studio/README.md); then build again`,
  };
}

/** Switches of config/platform that must be off in a store package. Returns the problems, none = fine */
export function switchProblems(cfg) {
  const out = [];
  // `storeRelease` is what the game reads (Boot.ts); games made before 2026-12-25 call it `release`
  const flag = Object.hasOwn(cfg, 'storeRelease') ? 'storeRelease' : 'release';
  if (cfg[flag] !== true) out.push(`config/platform ${flag} = ${cfg[flag]}: test mode, level lab and robot play are in this package`);
  if (cfg.testMode === true) out.push('config/platform testMode = true');
  if (cfg.testCheats === true) out.push('config/platform testCheats = true (test-only coin cheats)');
  if (cfg.testOpen === true) out.push('config/platform testOpen = true (the hidden switch that opens every level)');
  return out;
}
