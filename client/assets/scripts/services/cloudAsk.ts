// Asks the player once to sign in for the cloud save (docs/04 §6), after a won level. On Android the Play Games sign-in used to come up
// over the very first start, before the player had seen the game, and many left; its own prompt is switched off in the manifest, and it
// comes here, when they have just won. Where they are signed in already, or need not be (iCloud), nothing shows.

/** asked: the sign-in screen came up now; ok: signed in now; before: this player was asked at an earlier time, never ask again */
export interface CloudAskReply {
  asked: boolean;
  ok: boolean;
  before?: boolean;
}

/** Local storage and sign-in (PlatformBase is one); a structural type, so tests need no engine */
export interface CloudAskHost {
  loadData(key: string): string;
  saveData(key: string, value: string): void;
  cloudSignIn(): Promise<CloudAskReply>;
}

/** Noted on the device, not in the save: after a reinstall it may be asked again */
const KEY = 'cloud_asked';
/** Hosts that said "signed in" in this run: no need to ask after every level */
const signedIn = new WeakSet<CloudAskHost>();

/**
 * Level `cleared` was won: from level `fromLevel` on (0 = never) the sign-in screen comes up once. ok / no = what the player did, null =
 * no screen came up now. The note is written first: killed while the screen is open, it does not come again. If the platform could not
 * show it (no net, automatic sign-in still running), the note goes and the next win tries again
 */
export async function askCloudSignIn(host: CloudAskHost, cleared: number, fromLevel: number): Promise<'ok' | 'no' | null> {
  if (fromLevel <= 0 || cleared < fromLevel || signedIn.has(host)) return null;
  if (host.loadData(KEY) !== '') return null;
  try {
    host.saveData(KEY, '1');
  } catch (e) {
    console.warn('Can not note that the sign-in was asked: not asking, it would come after every level', e);
    return null;
  }
  const r = await host.cloudSignIn();
  if (r.asked) return r.ok ? 'ok' : 'no';
  if (r.ok) signedIn.add(host);
  if (r.before) return null;
  try {
    host.saveData(KEY, '');
  } catch {
    // Counts as asked
  }
  return null;
}
