# Firebase config files go here (not committed)

Set `firebase.enabled` in game.json to `true`, then put the two files downloaded from the Firebase console in this folder:

| File | Where to download | Must match game.json |
|---|---|---|
| `google-services.json` | Project settings -> Your apps -> Android app | `android.packageName` |
| `GoogleService-Info.plist` | Project settings -> Your apps -> Apple app | `ios.bundleId` |

At build time `tools/native/apply.mjs` checks the package name, then copies the file into the native project. With only one file present, only that platform gets Firebase.
Both files are in `.gitignore`: building on another machine needs them again (or, in a private repo, delete those two `.gitignore` lines and commit them).

Details: `docs/10-scaffold.md` §5.1.
