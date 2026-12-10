// Cocos 构建器注入的模块；官方 npm 引擎声明不含项目的环境模块。
// 这里只声明本项目使用的类型，不改变 Cocos 运行时。
declare module 'cc/env' {
  export const DEBUG: boolean;
}
