# tilesWatch

Source-backed, interactive visual explanations for infrastructure code.

将 infra 领域的算子、底层操作与算法源码，转化成可以交互、逐步观察、对照源码的 HTML 动态页面。

## 定位

`tiles-watch` 是遵循 [Agent Skills](https://agentskills.io/specification) 约定的 skill。AI 阅读 skill 后，理解实际算法，建立可以验证的语义模型，再围绕数据流、内存形状和执行分工组织可视化。

- 输入：本地源码、固定版本的 PR/文件，或明确的算法说明。
- 输出：浏览器直接打开的独立 HTML、源码出处，以及与任务风险相称的验证材料。
- 重点：算法阶段、数据流、逻辑与物理布局，以及不同执行层级之间的关系。
- 边界：教学动画不等于真实硬件时序，模型测试不等于设备运行或性能验证。

## 设计理念

- **动态显示**：通过可控制的动画和状态变化，让数据如何移动、重排、计算和复用变得可见。
- **图与代码对照**：在适合的阅读宽度下左右分屏展示图形与源码，让视觉变化能对应到具体代码，并保持源码阅读稳定。
- **颜色追踪**：用一致的颜色标识元素、数据块或线程分组，在不同视图和算法阶段之间保留身份，配合标签解释其含义。
- **多层级展示**：从整个 kernel 的组织与数据流，深入到 tile、线程组、单个 lane，必要时继续展开 byte/bit 等局部细节。
- **多算法阶段展示**：把加载、计算、重排、归约、写回等实际阶段串联起来，呈现阶段之间的数据依赖和状态变化。
- **按语义优化布局**：根据算法、数据流和内存形状选择图形比例、排列方式与信息密度，保留有助于理解的空间关系，兼顾整体与细节。

这些设计方法可以按任务组合。可参考的是如何组织和解释算法；具体页面应围绕实际问题设计。

## 使用 skill

Skill 入口是 [`skills/tiles-watch/SKILL.md`](skills/tiles-watch/SKILL.md)。将整个 `skills/tiles-watch/` 目录放入所用 agent 支持的 skill 目录；具体发现与安装方式由该 agent 决定。也可以让 AI 直接读取入口文件及其引用的资源。

例如：

> 使用 tiles-watch，阅读这个 kernel 的固定版本，把整体数据流、执行分工和各算法阶段做成可交互的 HTML。根据实际算法选择展示层级与布局，并提供源码对照。

## 典型用例

参见 [用例集合](skills/tiles-watch/examples/README.md)。各用例的设计说明、源码、模型、构建与验证方式均放在对应目录中，后续会持续补充更多案例。

每个用例都针对其实际算法、数据流和内存形状做了优化。阅读时可以借鉴动态演示、图码对照、颜色追踪、多层级与多阶段展示的设计思路。

## 开发与验证

通用的建模、交互与验证方法见 [`references/`](skills/tiles-watch/references/)，HTML 打包与浏览器检查工具位于 [`scripts/`](skills/tiles-watch/scripts/)。具体用例的构建和交互回归命令见各自说明。

仓库级检查：

```sh
node --test tests/*.test.cjs
python3 -m unittest discover -s tests -p 'test_*.py'
```

默认交付可直接在浏览器打开的独立 HTML；浏览页面不需要 AI 客户端或设备运行时。构建和验证工具的依赖由对应说明列出。

## 结构

```text
skills/tiles-watch/
├── SKILL.md
├── agents/openai.yaml        # 可选的产品适配元数据
├── references/               # 按任务读取的建模、设计与验证方法
├── assets/                   # 可复用的本地样式与页面资源
├── scripts/                  # HTML 打包与浏览器检查
└── examples/                 # 用例集合与各自的设计、构建、验证说明
tests/                       # 仓库维护用回归测试
```

## 许可证与出处

仓库自身的整体许可证尚未选择。第三方源码与素材的出处、许可声明见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)，并随相关用例保留。
