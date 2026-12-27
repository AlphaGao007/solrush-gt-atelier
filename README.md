# SOLRUSH GT ATELIER

**[▶ 立即游玩 · 金镜湖计时赛](https://alphagao007.github.io/solrush-gt-atelier/)**

驾驶 AURORA V12，沿着金镜湖畔的 5.47 公里高山公路穿过松林、桥梁和隧道。挑战五段计时，或者让车自动巡游，坐在驾驶席看雪山。

[![金镜湖山路上的驾驶席实机画面](preview/atelier-alps.jpg)](https://alphagao007.github.io/solrush-gt-atelier/)

## 第一次上路

点上面的链接即可在浏览器中游玩，无需安装或登录。推荐使用开启硬件加速、支持 WebGL 2 的桌面浏览器。首次加载约 18 MB，手机请横屏操作。

- 按 **Enter** 开始计时赛，按住 **W** 加速。五段成绩和个人最佳保存在当前浏览器。
- 按 **T** 自动巡游，按 **N** 前往下一路段，按 **H** 隐藏界面。
- 按 **I** 近看仪表、风口和中控，拖动转头，滚轮变焦。在摄影模式中按 **Enter** 可保存高清照片。

| 按键 | 操作 |
| --- | --- |
| W / S / A / D 或方向键 | 加速、制动、左转、右转 |
| Shift / 空格 | 增压、漂移 |
| C | 切换驾驶席、追车、低机位和车头视角 |
| Q / E | 向左看、向右看 |
| V / H | 弯道投影、隐藏界面 |
| P / I | 自由摄影、座舱特写 |
| Esc / R | 暂停或返回、重新发车 |
| F / M | 全屏、静音 |

![AURORA V12 方向盘与仪表实机特写](preview/atelier-detail.jpg)

## 离线游玩与开发

下载仓库中的 `index.html`，在浏览器中打开即可离线游玩。模型、纹理、字体和音效均已内嵌。

如需修改游戏，请编辑 `src/`，在项目根目录用 Node.js 和 npm 重新构建。建议先安装 `cwebp`，以便压缩纹理。

```sh
npm ci
npm run build
npm test
```

安装 Chrome 后可运行 `npm run playcheck` 进行浏览器测试。发布后可用 `node qa/pages-live.mjs https://alphagao007.github.io/solrush-gt-atelier/` 比对线上与本地文件并验证驾驶操作。

[美术素材来源](assets/SOURCES.md) · [Three.js 与 Barlow 字体许可](licenses/)
