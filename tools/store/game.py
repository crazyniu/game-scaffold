"""What the store scripts know about this game, and where the private part of it lives.

In a public repository game.json carries only test and placeholder values. Real ids are read from two places outside git:
  game.local.json       beside game.json, merged over it key by key (the same rule as tools/native/game.cjs). The store
                        scripts read there:
                          ios.bundleId, ios.appStoreId, android.packageName
                          store.copyright           the copyright line of the App Store version
                          store.reviewContactFrom   bundle id of the app whose App Review contact is copied (asc.py setup)
  ~/.config/littlejoy/  key files (key_file below)
A script that needs a value which is missing, or still a placeholder, stops and says which one and where it belongs. Nothing here prints one.
"""
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
KEYS = Path.home() / '.config' / 'littlejoy'
PLACEHOLDER = 'com.example'


def read(name: str):
    """A JSON file of the repository"""
    try:
        return json.loads((ROOT / name).read_text(encoding='utf-8'))
    except FileNotFoundError:
        sys.exit(f'{name} is missing')
    except json.JSONDecodeError as e:
        sys.exit(f'{name} is not valid JSON: {e}')


def merge(base: dict, over: dict) -> dict:
    out = dict(base)
    for k, v in over.items():
        out[k] = merge(base[k], v) if isinstance(v, dict) and isinstance(base.get(k), dict) else v
    return out


def game() -> dict:
    base = read('game.json')
    return merge(base, read('game.local.json')) if (ROOT / 'game.local.json').exists() else base


def economy() -> dict:
    return read('client/assets/resources/config/economy.json')


def need(path: str, what: str) -> str:
    """The value at a dotted path of the merged game.json; stops when it is missing, empty or a placeholder"""
    v = game()
    for k in path.split('.'):
        v = v.get(k) if isinstance(v, dict) else None
    v = str(v or '').strip()
    if not v:
        sys.exit(f'{path} is missing ({what}): write it into the untracked game.local.json')
    if v.startswith(PLACEHOLDER) or 'TODO' in v:
        sys.exit(f'{path} is still a placeholder ({what}): write the real one into the untracked game.local.json')
    return v


def bundle_id() -> str:
    return need('ios.bundleId', 'the bundle id of the iOS app')


def package_name() -> str:
    return need('android.packageName', 'the package name of the Android app')


def website() -> str:
    """The studio's site: the origin of the privacy policy"""
    return '/'.join(need('privacyPolicy', 'the address of the privacy policy').split('/')[:3])


def key_file(env: str, name: str, what: str, *others: Path) -> Path:
    """A key file outside every repository: $<env>, else ~/.config/littlejoy/<name>, else one of the other usual places"""
    if os.environ.get(env):
        places = [Path(os.environ[env]).expanduser()]
    else:
        places = [KEYS / name, *others]
    found = next((p for p in places if p.is_file()), None)
    if not found:
        home = str(Path.home())
        sys.exit(f'{what} not found, looked at: ' + ', '.join(str(p).replace(home, '~') for p in places)
                 + f' (another place: ${env}). It never goes into a repository')
    if ROOT in found.resolve().parents:
        sys.exit(f'{what} lies inside this repository: move it to ~/.config/littlejoy/')
    return found
