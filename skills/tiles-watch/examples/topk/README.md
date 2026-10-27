# TopK：沿着一次执行看懂算法

[index.html](index.html) 是可直接在浏览器打开的独立页面，不需要构建、网络、NPU 或聊天客户端。它对应导入时的 TopK 原型，保留其深色、紧凑的展示设计，并附带源码出处与许可声明。

## 展示设计

- **单一执行时间线**：从预热到最终输出，概览、候选池、阈值、解释文字和源码跟随同一个执行位置。
- **多算法阶段**：预热与初选、读取、比较过滤、压紧追加、条件判断、必要时的 Radix 重选、索引还原与输出。
- **按步骤展开细节**：在当前步骤展开 SIMD 比较掩码、压紧前缀、分桶累计和相等项配额；放大观察窗口不改变执行步骤。
- **可追踪、可编辑的数据**：选择一个元素查看 BF16 编码和拆分索引，修改后重算模型，并与独立的全量排序参考核对。
- **真实条件分支**：没有触发重选的批次会直接继续读取，不为了展示而虚构一次 Radix 过程。

这个用例适合参考如何把整体 kernel 流程和局部 SIMD/Radix 细节放在同一条叙事中，以及如何在切换观察层级时保留上下文。

## 范围与出处

固定示例为一行 65,536 个有限 BF16 输入、K=512、每页 2,048 项。页面模拟算法状态，不模拟设备调度周期，也不重现所有 dtype、K、短行、NaN 或索引排序模式。

源码快照来自本地 TileLang Git commit `519344a2240bcfc0f43b017b790496dcdf4d0b19`：

- `tilelang/ascend/algorithm/topk.py`
- `tilelang/ascend/algorithm/_topk_simd.py`

[source-manifest.json](source-manifest.json) 保存原始代码片段、完整源文件 SHA256，以及导入页面的 SHA256。两份源文件的哈希已与该 Git 对象核对；不假定这个本地 commit 已能通过公共远程链接访问。构建使用仓库内的冻结快照，不读取用户机器上的 TileLang checkout。

该实现的 DeepSeek DeepSelect 来源及 Tile-AI、DeepSeek 原始许可见 [NOTICE.txt](NOTICE.txt)，也保留在导出的页面中。这里的验证不包含 Huawei Ascend 设备执行或性能测量。

## 维护与构建

直接查看用 `index.html`；修改时编辑模板、样式、模型、控制器或视图脚本，再重新构建。构建需要 Python 3.9+，从仓库根目录运行：

```sh
python3 skills/tiles-watch/examples/topk/build.py --output dist/topk.html
python3 skills/tiles-watch/examples/topk/build.py --check
```

重复构建已有输出时添加 `--force`。更新本目录内随仓库提供的页面：

```sh
python3 skills/tiles-watch/examples/topk/build.py \
  --output skills/tiles-watch/examples/topk/index.html --force
```

只安装了 skill 时，可从 `tiles-watch/` 目录运行同样命令，去掉路径中的 `skills/tiles-watch/` 前缀。

## 验证

纯模型与时间线控制器检查需要 Node.js 18+，从仓库根目录运行：

```sh
node skills/tiles-watch/examples/topk/verify-model.cjs
node skills/tiles-watch/examples/topk/verify-timeline-controller.cjs
```

它们验证 BF16 舍入、独立全量排序、分桶选择与 tie 配额、分页与索引还原、33 个执行状态、编辑回滚，以及观察窗口与时间线之间的状态一致性。

浏览器回归使用仓库的 Node.js 20+ / Playwright 开发环境：

```sh
npm ci
npx playwright install chromium
npm run test:browser:topk
```

页面保留原型中的局部横向滚动区域，用于窄屏浏览完整流程图和 SIMD 向量；检查整个文档不横向溢出，且展开详情、编辑、播放与源码切换没有运行异常。`npm run test:browser` 会运行两个案例的浏览器回归。

## 文件

- [template.html](template.html)、[explorer.css](explorer.css)、[explorer.js](explorer.js)：页面结构、样式与视图。
- [timeline-model.js](timeline-model.js)：独立的 BF16 TopK 教学模型。
- [timeline-controller.js](timeline-controller.js)：不自行启动计时器的纯时间线控制器。
- [build.py](build.py)：从冻结快照重建单文件页面。
- [verify-model.cjs](verify-model.cjs)、[verify-timeline-controller.cjs](verify-timeline-controller.cjs)、[check-interactions.cjs](check-interactions.cjs)：模型、控制器及浏览器回归。
