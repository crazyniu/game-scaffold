// 头像（core/meta/avatar.ts，docs/01 第 4.14 节）：一张张圆头像，玩家挑一个；交给平台的头像号是它在表里第几个。
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { describe, it } from 'node:test';
import { join } from 'node:path';
import * as Avatar from '../assets/scripts/core/meta/avatar';
import type { HomeConfig } from '../assets/scripts/core/config';
import * as PlayerData from '../assets/scripts/core/meta/playerData';
import { CONFIG, eco, fresh, readJson } from './helpers';

const cfg = (): HomeConfig => readJson<HomeConfig>(join(CONFIG, 'home.json'));

describe('头像：配置', () => {
  it('不重样、图都在', () => {
    const c = cfg();
    const list = c.avatars.list;
    assert.ok(list.length > 0);
    assert.equal(new Set(list).size, list.length);
    const pics = readdirSync(join(CONFIG, '..', 'ui/avatar'));
    for (const id of list) assert.ok(pics.includes(`${id}.png`), `没有头像 ui/avatar/${id}.png`);
  });

  it('头像号只往后加：已经交给平台的号不能换动物', () => {
    // 上线后这几个的号就定了（Game Center 的 context、Play 游戏服务的 scoreTag 里存的是号）。往后加新的可以，前面的不能挪。
    // 新游戏换成自己的头像时，上线前改这一行；上线后只往后加
    const fixed = ['cow', 'sheep', 'pig', 'duck', 'hen', 'rabbit', 'goat', 'deer', 'alpaca', 'lion', 'elephant', 'turtle'];
    assert.deepEqual(cfg().avatars.list.slice(0, fixed.length), fixed);
  });
});

describe('头像：挑、头像号', () => {
  it('没挑过用第一个；挑了就是它；表里没有的、本来就是它的不换', () => {
    const c = cfg().avatars;
    const s = fresh(eco(), 1);
    assert.equal(s.home.avatar, '');
    assert.equal(Avatar.current(c, s), 'cow');
    assert.equal(Avatar.choose(c, s, 'lion'), true);
    assert.equal(Avatar.current(c, s), 'lion');
    assert.equal(Avatar.choose(c, s, 'lion'), false);
    assert.equal(Avatar.choose(c, s, 'dragon'), false);
    assert.equal(Avatar.current(c, s), 'lion');
    // 存档里记的头像后来从表里拿掉了：用第一个
    s.home.avatar = 'dragon';
    assert.equal(Avatar.current(c, s), 'cow');
  });

  it('头像号从 1 起，来回认得出；认不出的号当没带', () => {
    const c = cfg().avatars;
    assert.equal(Avatar.numberOf(c, 'cow'), 1);
    assert.equal(Avatar.numberOf(c, 'sheep'), 2);
    assert.equal(Avatar.numberOf(c, 'dragon'), 0);
    for (const id of c.list) assert.equal(Avatar.byNumber(c, Avatar.numberOf(c, id)), id);
    for (const n of [0, -1, 1.5, c.list.length + 1, Number.NaN]) assert.equal(Avatar.byNumber(c, n), '');
  });

  it('榜上别人的：带了头像号用它，没带的按名字固定挑一个', () => {
    const c = cfg().avatars;
    assert.equal(Avatar.forEntry(c, 'Luna', 3), 'pig');
    const a = Avatar.forEntry(c, 'Luna');
    assert.ok(c.list.includes(a));
    assert.equal(Avatar.forEntry(c, 'Luna', 0), a);
    assert.equal(Avatar.forEntry(c, 'Luna', 999), a);
  });
});

describe('头像：存档', () => {
  it('老存档没有这一项补成空的；类型不对的改回空的', () => {
    const e = eco();
    const s = JSON.parse(JSON.stringify(fresh(e, 5))) as Record<string, Record<string, unknown>>;
    delete s.home.avatar;
    assert.equal(PlayerData.load(s, e).home.avatar, '');
    s.home.avatar = 7;
    const bad: string[] = [];
    assert.equal(PlayerData.load(s, e, bad).home.avatar, '');
    assert.ok(bad.includes('home.avatar'));
    s.home.avatar = 'turtle';
    assert.equal(PlayerData.load(s, e).home.avatar, 'turtle');
  });
});
