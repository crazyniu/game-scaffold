// 排行榜的示例数据：测试包、调试平台不连平台的真榜（作弊键、跳关改出来的分数不能进正式的榜，docs/01 第 4.14 节），
// 榜单页用这一份写死的数据看版式——名字长短不一、各种文字都有，自己排在中间。交上来的分数只记在内存里。
import type { RankEntry, RankList } from './platformBase';

const NAMES = [
  'MooMaster', '小星星', 'SkyRunner', 'さくら', '橘子汽水', 'Hans Müller', 'MintWave', '달빛소녀', 'PixelKing', 'Алексей',
  '云朵朵', 'Luna', 'Farmer Joe', 'ひまわり畑', 'Camila S.', 'نور', 'Bessie_2026', '牧场一姐', 'Trần Minh', 'Élodie',
  'CowboyKen', 'สมชาย', 'Daydreamer', '小饼干', 'Zeynep', 'Budi', 'अर्जुन', 'Giulia', '奶牛快跑', 'Player 8842',
  'Sunny', '草莓牛奶', 'Otto', 'MilkTea', 'রাহুল', '田中', 'Nadia', 'Big Bull', '豆豆', 'Quinn',
  'Rosa', '阿牛', 'Theo', 'Yuki', 'Barnaby', '小满', 'Ines', 'Dmitri', 'Wren', '麦穗',
  'Kai', 'Pablo', '春天', 'Elif', 'Moo2U', 'Noor', 'Sora', 'Ivy', '石头', 'Jun',
];

/** 示例榜的分数：第一名多少、每往后一名少百分之几 */
const TOP: Record<string, number> = { level: 486, week: 9320 };
const DROP = 0.93;

/** 这次运行里交过的分数（榜名 → 最高的那个） */
const mine = new Map<string, number>();

export function demoSubmit(board: string, value: number): void {
  if (value > (mine.get(board) ?? 0)) mine.set(board, value);
}

/** 示例榜的前 top 名，自己按交过的分数插在里面（没交过就不在榜上） */
export function demoList(board: string, top: number, me: string): RankList {
  const first = TOP[board] ?? 1000;
  const all: RankEntry[] = NAMES.map((name, i) => ({ rank: 0, name, score: Math.max(1, Math.round(first * DROP ** i)), me: false }));
  const my = mine.get(board) ?? 0;
  if (my > 0) all.push({ rank: 0, name: me, score: my, me: true });
  all.sort((a, b) => b.score - a.score || Number(b.me) - Number(a.me));
  all.forEach((r, i) => (r.rank = i + 1));
  return { status: 'ok', rows: all.slice(0, top), me: all.find((r) => r.me) ?? null };
}
