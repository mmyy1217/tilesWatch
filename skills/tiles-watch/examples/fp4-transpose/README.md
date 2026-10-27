# Packed FP4 转置与 NZ 存储映射

本例解释 Huawei Ascend 路线中 packed FP4 的转置与 NZ 存储重排。源码固定在 `yangsichan/tilelang-asc` PR #9 的 `acda78bffca3fb2bb105837337930c9d771bf78b`；出处与原始语句见 [source-reference.json](source-reference.json)。

## 展示设计

- 整体视图：A[128,16]、逻辑 B[16,128] 与 NZ[32,64]，结合几何关系解释转置与存储展开。
- 分组视图：细格表示一次 lane 的 2×2 FP4 操作，四种颜色追踪当前 chunk 的四个 32-lane 索引组。
- 单 lane 视图：展示两字节中的四个 nibble 如何重组，可修改原始编码并查看结果。
- 源码对照：图形与代码左右分屏，点击或主动播放时切换片段，保持阅读稳定。

本例的图形比例与排列针对这段重排算法设计。B 是逻辑对照，不代表实际生成了一个中间矩阵；32-lane 索引分组也不意味着已证明硬件 warp 行为或跨 lane 通信。

## 构建与查看

构建需要 Python 3.9+。从仓库根目录运行：

```sh
python3 skills/tiles-watch/scripts/build_html.py \
  skills/tiles-watch/examples/fp4-transpose/view.html \
  dist/fp4-transpose.html \
  --title "FP4 transpose and NZ layout" \
  --style skills/tiles-watch/assets/base.css \
  --script skills/tiles-watch/examples/fp4-transpose/model.js \
  --script skills/tiles-watch/examples/fp4-transpose/view.js
```

打开生成的 `dist/fp4-transpose.html` 即可使用，浏览页面不需要 Node.js、网络、NPU 或 AI 产品专用接口。重复构建时添加 `--force`，仅覆盖明确指定的输出文件。

如果只安装了 skill，从 `tiles-watch/` 目录运行相同构建命令，并去掉输入路径中的 `skills/tiles-watch/` 前缀即可。

## 验证

模型检查需要 Node.js 18+，从仓库根目录运行：

```sh
node skills/tiles-watch/examples/fp4-transpose/verify-model.cjs
```

完整开发环境与浏览器回归需要 Node.js 20+、Playwright 和 Chromium：

```sh
npm ci
npx playwright install chromium
npm run test:browser
```

模型验证将地址分解和位打包与独立的逐元素转置、分块序列化参考进行比较。浏览器回归检查编码编辑、层级切换、源码对应关系、点击映射、动画落点及不同宽度下的布局。

页面默认使用确定性的示例编码；这里的模型与浏览器测试不包含 NPU 编译、设备执行、真实性能或硬件时序验证。

## 文件

- [model.js](model.js)：独立的地址、打包与显示几何模型。
- [view.html](view.html)、[view.js](view.js)：页面与交互实现。
- [verify-model.cjs](verify-model.cjs)：独立模型校验。
- [check-interactions.cjs](check-interactions.cjs)：浏览器交互回归。
- [第三方声明](../../THIRD_PARTY_NOTICES.md)：原始源码许可，亦保留在导出的页面中。
