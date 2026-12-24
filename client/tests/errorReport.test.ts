// 出错报统计（services/errorReport.ts，docs/05 第 7 节）：报上去的只有代码自己的信息，同一个错只报一次，一次运行不超过 5 条。
import assert from 'node:assert/strict';
import { it } from 'node:test';
import { ErrorReporter, describeError, scrub } from '../assets/scripts/services/errorReport';

it('路径、网址只留文件名；长数字、长串编号、邮箱、引号里的数据都换掉；属性名留着', () => {
  assert.equal(scrub('download failed: https://cdn.example.com/remote/u123456/0a1b2c3d-1111-2222-3333-444455556666.png, status: 404'), 'download failed: #.png, status: 404');
  assert.equal(scrub('ENOENT /data/user/0/com.example.mygame/files/save_9876543210.json'), 'ENOENT save_#.json');
  assert.equal(scrub("Cannot read properties of undefined (reading 'eco')\n    at x (a.js:1:2)"), "Cannot read properties of undefined (reading 'eco')");
  assert.equal(scrub(`Unexpected token 'h', "hello 张三 13800138000" is not valid JSON`), `Unexpected token 'h', "…" is not valid JSON`);
  assert.equal(scrub("can't reach someone@example.com, id fcmR3XADNLgJ1ByKhqcC5Z"), "can't reach # id #");
  assert.ok(scrub('x'.repeat(300)).length <= 100);
});

it('Error、原生给的三段文字：说明 + 调用栈最上面几层的 文件名:行:列', () => {
  const e = new TypeError('x is not a function');
  e.stack = 'TypeError: x is not a function\n    at Boot.boot (file:///data/app/~~Qx9/com.example.mygame-1/base.apk/assets/main/index.js:1:23456)\n    at async Promise.all (index 0)\n    at t (http://localhost:8080/cocos-js/cc.js?v=9:7:88)';
  assert.deepEqual(describeError(e), { reason: 'TypeError: x is not a function', at: 'index.js:1:23456<cc.js:7:88' });
  // 原生（jsb.onError）：没有栈时用位置那一段的第一行
  assert.deepEqual(describeError({ message: 'ReferenceError: y is not defined\n', stack: '', location: 'assets/main/index.js:3:14: \nvar a = y;\n        ^' }), { reason: 'ReferenceError: y is not defined', at: 'index.js:3:14' });
  assert.deepEqual(describeError('读不出来'), { reason: '读不出来', at: '' });
});

it('同一个错只报一次；一次运行最多 5 条；报的时候出错不往外抛', () => {
  const sent: Record<string, unknown>[] = [];
  const r = new ErrorReporter(() => ({ track: (event, params) => void sent.push({ event, ...params }) }));
  // 同一处出的同一个错（重试时每次都进来）
  const e = new Error('a');
  r.report('boot', e);
  r.report('boot', e);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].event, 'app_error');
  assert.equal(sent[0].stage, 'boot');
  assert.equal(sent[0].reason, 'Error: a');
  for (let i = 0; i < 9; i++) r.report('error', `e${i}`);
  assert.equal(sent.length, 5);
  assert.deepEqual(sent[1], { event: 'app_error', stage: 'error', reason: 'e0' });
  new ErrorReporter(() => {
    throw new Error('平台还没好');
  }).report('boot', 'x');
});
