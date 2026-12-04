// 充值和付费去广告（core/meta/iap.ts、wallet.ts）：发货、不重复发、去广告以后不出插屏横幅、云存档合并不丢也不凭空多出钱。
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import * as Iap from '../assets/scripts/core/meta/iap';
import * as Meta from '../assets/scripts/core/meta/meta';
import * as Skills from '../assets/scripts/core/meta/skills';
import * as Wallet from '../assets/scripts/core/meta/wallet';
import { Save, type CloudStore, type SaveStore } from '../assets/scripts/services/save';
import { ads, eco, fresh } from './helpers';

const ECO = eco();
const coinsOf = (id: string) => Iap.find(ECO, id)!.coins!;
const noAdsId = () => Iap.products(ECO).find((p) => p.noAds)!.id;

class Store implements SaveStore {
  disk = new Map<string, string>();
  broken = false;
  loadData(key: string): string {
    return this.disk.get(key) ?? '';
  }
  saveData(key: string, value: string): void {
    if (this.broken) throw new Error('存储写不进去');
    this.disk.set(key, value);
  }
}

class Cloud implements CloudStore {
  pushed: { level: number; coins: number; noAds: boolean; iapAll: string[] }[] = [];
  send: (data: unknown) => void = () => undefined;
  cloudWatch(onData: (text: string) => void): void {
    this.send = (data) => onData(JSON.stringify(data));
  }
  cloudSave(text: string): void {
    this.pushed.push(JSON.parse(text));
  }
}

function device(level: number, coins: number, savedAt = 0): { store: Store; save: Save } {
  const store = new Store();
  const save = new Save(store);
  save.load(ECO, { boost: false, level: 0 });
  save.data.level = level;
  save.data.coins = coins;
  save.data.savedAt = savedAt;
  return { store, save };
}

/** 到账一笔（和 Boot 里一样：发货、写本机） */
function buy(save: Save, id: string, token: string): void {
  Iap.deliver(save.realData, ECO, id, token);
  assert.ok(save.commit());
}

describe('充值', () => {
  it('商品表：编号不重样；有卖金币道具的，也有一件去广告；去广告不带金币道具（恢复购买会再交一次）', () => {
    const all = Iap.products(ECO);
    assert.equal(new Set(all.map((p) => p.id)).size, all.length);
    assert.equal(all.filter((p) => p.noAds).length, 1);
    assert.ok(all.some((p) => (p.coins ?? 0) > 0));
    for (const p of all) {
      const gives = (p.coins ?? 0) > 0 || Object.keys(p.skills ?? {}).length > 0;
      assert.equal(gives, !p.noAds, p.id);
      for (const skill of Object.keys(p.skills ?? {})) assert.ok(Skills.ids(ECO).includes(skill), `${p.id} 的道具 ${skill}`);
    }
    const coinsOnly = all.filter((p) => !p.once && p.coins && !p.skills).map((p) => p.coins! / Number(p.price.slice(1)));
    for (let i = 1; i < coinsOnly.length; i++) assert.ok(coinsOnly[i] > coinsOnly[i - 1], '越贵的一块钱买到的越多');
  });

  it('买到了发金币道具；同一笔单号只发一次；没有的商品不发；礼包只卖一次', () => {
    const s = fresh(ECO, 30);
    const pack = Iap.find(ECO, 'pack_starter')!;
    const before = Skills.count(s, 'undo');
    assert.ok(Iap.deliver(s, ECO, pack.id, 'T1'));
    assert.equal(Iap.deliver(s, ECO, pack.id, 'T1'), null);
    assert.equal(s.coins, pack.coins);
    assert.equal(Skills.count(s, 'undo'), before + pack.skills!.undo);
    assert.equal(Iap.deliver(s, ECO, 'nope', 'T2'), null);
    assert.ok(!Iap.forSale(s, ECO).some((p) => p.id === pack.id));
    for (let i = 0; i < 100; i++) Iap.deliver(s, ECO, 'coins_s', `M${i}`);
    assert.ok(s.iap.length <= 60 && s.iap.includes('M99'));
  });

  it('去广告：买了以后不弹插屏、不出横幅、不再摆出来卖；商店再交一次（换单号、恢复购买）不当新买的', () => {
    const s = fresh(ECO, 30);
    const a = ads();
    assert.ok(Meta.shouldShowInterstitial(s, a, 30, 100000));
    assert.ok(Meta.shouldShowBanner(s, a, 30));
    assert.ok(Iap.deliver(s, ECO, noAdsId(), 'N1'));
    assert.equal(s.noAds, true);
    assert.equal(Meta.shouldShowInterstitial(s, a, 30, 100000), false);
    assert.equal(Meta.shouldShowBanner(s, a, 30), false);
    assert.ok(!Iap.forSale(s, ECO).some((p) => p.noAds));
    assert.equal(Iap.deliver(s, ECO, noAdsId(), 'N2'), null);
    assert.deepEqual(s.iap, [], '去广告不占单号记录');
  });
});

describe('试玩模式的存档、充值到账', () => {
  it('试玩模式另放一个键：加满的金币只进试玩那份，换回正式包读到的还是真存档', () => {
    const { store, save } = device(12, 100);
    assert.ok(save.write());
    const play = new Save(store);
    play.load(ECO, { boost: true, level: 0 });
    assert.deepEqual([play.data.level, play.data.coins], [12, 99999]);
    play.data.level = 30;
    assert.ok(play.write());
    const back = new Save(store);
    back.load(ECO, { boost: false, level: 0 });
    assert.deepEqual([back.data.level, back.data.coins], [12, 100]);
  });

  it('临时存档开着时到账：马上写真存档，回主页后还在', () => {
    const { save } = device(12, 100);
    save.sandbox();
    save.data.coins = 99999;
    save.realData.coins += 500;
    assert.ok(save.commit());
    save.leaveSandbox();
    assert.equal(save.data.coins, 600);
  });

  it('写不进去时 commit 返回 false（平台就不结束这一笔，下次再交）', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const { store, save } = device(12, 100);
      store.broken = true;
      assert.equal(save.commit(), false);
    } finally {
      mock.timers.reset();
    }
  });
});

describe('云存档：充过的钱不能被另一份盖掉', () => {
  it('进度低的设备刚充了值、买了去广告，收到进度高的旧云档：换上它，钱和去广告都在，推回云端', () => {
    const { save } = device(12, 100);
    buy(save, 'coins_s', 'T1');
    buy(save, noAdsId(), 'N1');
    const cloud = new Cloud();
    save.attachCloud(cloud);
    cloud.send(device(20, 40, 1000).save.data);
    const want = 40 + coinsOf('coins_s');
    assert.deepEqual([save.data.level, save.data.coins, save.data.noAds], [20, want, true]);
    const pushed = cloud.pushed[cloud.pushed.length - 1];
    assert.deepEqual([pushed.level, pushed.coins, pushed.noAds], [20, want, true]);
  });

  it('别的设备买过去广告、进度比本机低：本机补上，推上去', () => {
    const { save } = device(12, 100);
    const cloud = new Cloud();
    let carried = 0;
    save.onCarry = () => carried++;
    save.attachCloud(cloud);
    const other = device(3, 0, 1000).save;
    buy(other, noAdsId(), 'N1');
    cloud.send(other.data);
    cloud.send(other.data);
    assert.deepEqual([save.data.level, save.data.noAds, carried], [12, true, 1]);
    assert.equal(cloud.pushed[cloud.pushed.length - 1].noAds, true);
  });

  it('充的钱花掉了一部分：只带剩下的；两边共有的旧余额不算充值剩下的', () => {
    const m = coinsOf('coins_m');
    for (const [spent, want] of [[m, 2000], [m - 200, 2200]]) {
      const { save } = device(12, 2000);
      buy(save, 'coins_m', 'T9');
      Wallet.spendCoins(save.data, spent);
      save.write();
      const cloud = new Cloud();
      save.attachCloud(cloud);
      cloud.send(device(20, 2000, 1000).save.data);
      assert.deepEqual([save.data.level, save.data.coins], [20, want]);
      assert.ok(save.data.iap.includes('T9'));
    }
  });

  it('充的道具用掉了：只带没用的', () => {
    const { save } = device(12, 0);
    save.data.tools.undo = 2;
    buy(save, 'pack_tools', 'T7');
    Wallet.spendTool(save.data, 'undo', Iap.find(ECO, 'pack_tools')!.skills!.undo);
    save.write();
    const other = device(20, 0, 1000).save.data;
    other.tools.undo = 2;
    const cloud = new Cloud();
    save.attachCloud(cloud);
    cloud.send(other);
    assert.equal(save.data.tools.undo, 2);
  });
});

describe('充值单号：明细只留最近 60 笔，发过的一直认得（issue #7）', () => {
  const PAID = () => Iap.products(ECO).find((p) => (p.coins ?? 0) > 0 && !p.once && !p.noAds)!.id;

  it('第 61 笔挤掉第 1 笔的明细以后：商店再交第 1 笔不再发；真正新的一笔照常到账', () => {
    const { save } = device(12, 0);
    const id = PAID();
    buy(save, id, 'T1');
    for (let i = 0; i < 60; i++) buy(save, id, `N${i}`);
    assert.ok(!save.data.iap.includes('T1'), 'T1 的明细已经裁掉了');
    const before = save.data.coins;
    assert.equal(Iap.deliver(save.data, ECO, id, 'T1'), null);
    assert.equal(save.data.coins, before);
    buy(save, id, 'NEW');
    assert.equal(save.data.coins, before + coinsOf(id));
  });

  it('重启以后还认得；旧快照里还记着 T1 的明细，合并时也不再带', () => {
    const { store, save } = device(12, 0);
    const id = PAID();
    buy(save, id, 'T1');
    const old = JSON.parse(JSON.stringify(save.data));
    for (let i = 0; i < 60; i++) buy(save, id, `N${i}`);
    const again = new Save(store);
    again.load(ECO, { boost: false, level: 0 });
    assert.ok(Iap.has(again.data, 'T1'));
    assert.equal(Iap.deliver(again.data, ECO, id, 'T1'), null);
    const before = again.data.coins;
    old.level = 3;
    assert.equal(Iap.carry(again.data, old, ECO), false);
    assert.equal(again.data.coins, before);
  });

  it('换上云端那份：本机只剩指纹的旧单一起记下，之后带明细的旧快照、商店再交都不发，重启也认得', () => {
    const { store, save } = device(12, 0);
    const id = PAID();
    buy(save, id, 'T1');
    const early = JSON.parse(JSON.stringify(save.data));
    early.level = 13;
    for (let i = 0; i < 60; i++) buy(save, id, `N${i}`);
    const cloud = new Cloud();
    save.attachCloud(cloud);
    const { save: high } = device(20, 2000, 1000);
    cloud.send(high.data);
    assert.equal(save.data.level, 20, '换上了云端那份');
    const after = save.data.coins;
    assert.ok(Iap.has(save.data, 'T1'));
    cloud.send(early);
    assert.equal(save.data.coins, after, '旧快照里的 T1 不再发');
    assert.equal(Iap.deliver(save.data, ECO, id, 'T1'), null);
    assert.ok(cloud.pushed.some((d) => d.iapAll.includes(Iap.mark('T1'))), '指纹推回了云端');
    const again = new Save(store);
    again.load(ECO, { boost: false, level: 0 });
    assert.ok(Iap.has(again.data, 'T1'), '重启以后还认得');
  });

  it('云端来的那份只剩指纹的单不记成本机收过：有明细的那份到了补一次，只补一次', () => {
    const { save } = device(30, 0);
    const id = PAID();
    const { save: other } = device(5, 0, 500);
    buy(other, id, 'A');
    const early = JSON.parse(JSON.stringify(other.data));
    for (let i = 0; i < 60; i++) buy(other, id, `B${i}`);
    other.data.coins = 0;
    const cloud = new Cloud();
    save.attachCloud(cloud);
    cloud.send(other.data);
    assert.equal(save.data.level, 30, '留本机');
    assert.ok(!Iap.has(save.data, 'A'), '没收到 A 的钱，不能当成收过');
    const before = save.data.coins;
    cloud.send(early);
    assert.equal(save.data.coins, before + coinsOf(id), 'A 补回来');
    cloud.send(early);
    assert.equal(save.data.coins, before + coinsOf(id), '只补一次');
  });
});
