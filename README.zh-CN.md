# gjc-superkit

[English](README.md) | [한국어](README.ko.md) | 简体中文

[GJC 0.22.3 native Astra/Sol extension: installation, scope and verification](gjc/AI-GUIDE.md). The OMP instructions below remain separate.

面向 [Oh My Pi (OMP)](https://github.com/can1357/oh-my-pi) 的模型提示词、代码模式和 SUPER 工作流扩展。工具、权限和执行仍由 OMP 管理；扩展适配模型的工作方式，并提供规划、研究及专业技能。

## 快速开始

安装 Git、Bun 和 OMP 后运行：

```bash
git clone --recurse-submodules https://github.com/snowykr/gjc-superkit.git
bun ./gjc-superkit/upstream/materialize-frontend-refs.mjs
omp -e ./gjc-superkit
```

在交互式 TUI 中输入 `/super <任务>` 或 `super <任务>`，即可启用 SUPER。自动续行未停止且没有需要保留的目标时，还会启动 OMP 原生目标。已有目标（包括暂停或达到预算限制的目标）保持不变。RPC 客户端须单独创建原生目标。

斜杠命令必须位于输入开头；`Explain /super` 等提及不会启用工作流。基础 SUPER 命令不会自动选择专用工作流，专用命令也不会另外启动基础原生目标。修改已安装的扩展后，请重启 OMP。

目标处于活动状态时，单个步骤失败并不意味着模型可以暂停整个目标或通过提问等待用户。只有用户明确要求该操作，或有证据表明外部障碍阻断了所有剩余工作，才允许中断。会话模型在不调用工具的情况下评估证据（消耗模型 token，不弹出确认框）。如果仍有工作可做，在相同证据下交替尝试 `pause` 和 `ask` 不会重复评估。新的用户指示或从新结果中引用的阻塞证据可以触发重新评估。如果用户明确要求停止整个目标，拒绝多余的提问并不会阻止 `pause`。用户直接控制目标和宿主中断的行为不变。

### 何时使用 `/super` 或 `/superstack`

- `/super 修复重复通知并验证重试路径` 使用 SUPER 的目标和自动续行机制，但不自动选择工作流。
- `/superstack 为什么重试时会发两次通知？先别改代码。` 把调查方法交给 Superkit，只解释原因，不修改文件。接着说 `现在修好它，并确认重试时只发一次通知。` 即可要求修复并验证，无需重复输入 `/superstack`。
- `/superstack Moonshot：保持功能和工作负载不变，把冷启动从 40 秒降到 4 秒。` 用于[实际推进一个高挑战目标](skills/moonshot/SKILL.md)。根据结果调整方法，并在证实达标或遇到实际限制时停止。
- 需要组合多个步骤时，可在 Superstack 模式下说 `在设置页面加上这个选项，再用窄窗口确认显示效果。` 它会为实现和界面验证分别选择合适的流程，无需指定技能名称。

用 `/skill:moonshot <任务>` 可直接使用 Moonshot Engineering，无需开启 Superstack。明确要求数量级性能提升、保持行为不变的大幅代码删减、将历史缺陷转为属性测试，或证明或证伪隐含不变量时，主代理也可自动选择它。仅要求计划或审计不代表授权实现。两种方式都不会创建原生目标，`--omo-ulw-workflows-disabled` 会关闭自动选择。

单独输入 `/superstack` 只开启模式，不启动任务。也可用 `/superstack <任务>`、位于输入开头的 `superstack <任务>` 或 OMP 的 `/skill:superstack <任务>` 开启模式并交代任务。模式会继续用于当前会话分支中的后续请求，压缩对话或恢复该分支后仍然有效；新会话和子任务不会继承它。要关闭，请输入 `/superstack off`，让 `off` 成为唯一参数。关闭此模式不会关闭 SUPER，也不会改变已有目标或其暂停状态。

包括 `refactor`、`skill-authoring` 和 `trace-forensics` 在内的 [pstack 派生技能](skills/superstack/references/pstack-catalog.md)须在 Superstack 开启时使用。关闭时，OMP 不会列出这些命令，并拒绝直接调用或读取这些技能。`/superstack`、SUPER 和 `moonshot` 等独立技能不受影响。这是 OMP 的访问规则，不是操作系统文件沙箱。

只想在当前回合使用时，可以在提示词中加入独立的小写词 `superstack`，例如 `super superstack orchestrate <任务>`。此扩展关键词遵守 OMP 的 `magicKeywords.enabled` 设置，不会持续启用模式、改变 OMP 内置关键词或覆盖已明确指定的工作流。仅提及关键词而不启用时，请用反引号括起来。

[Superstack](skills/superstack/SKILL.md) 只新增一个命令，不引入一套子命令。它不会自动配置外部机器人、定时任务或隧道；启用模式不等于授权安装工具、提交代码、创建 PR、部署或产生费用。

### Moonshot Engineering 任务代理

[Moonshot 技能](skills/moonshot/SKILL.md#delegate-a-bounded-slice)可以将四种模式中的一个明确子任务交给独立的 [`moonshot-task` 代理](agents/moonshot-task.md)。例如：`让 moonshot-task 按根因归纳过去六个月的导出缺陷，并提出可执行的属性。不要修改产品代码。` 子代理按模式返回证据，主代理决定是否采用并验证整合后的结果。

代理默认使用 OMP 的 **SLOW** 角色（`@slow`）。可用时推荐 **GPT‑6.2 Astra**：在 `/model` 的 Roles 中为 SLOW 指定它，或单次运行时将供应商的准确模型选择器传给 `--slow`。`moonshot-task` 是原生 `task` 代理，不是斜杠命令。

## 工作流与技能

| 命令 | 用途 | 默认 OMP 关键词 |
| --- | --- | --- |
| `/super` | 为当前会话启用 SUPER | — |
| `/superstack` | 为当前会话分支的请求选择工作流 | — |
| `/super-plan` | 创建经过审查的计划，不进行实现 | `ultrathink` |
| `/super-run` | 执行并跟踪计划 | `orchestrate` |
| `/super-loop` | 跟踪目标、依赖和证据 | `orchestrate` |
| `/super-graph` | 执行持久化依赖图 | `workflowz` |
| `/super-research` | 开展有来源和反证的研究 | `workflowz` |

表中的命令可以省略开头的 `/`。技能 ID 与表中的命令名一致。请使用 SUPER 名称替代已移除的 ULW 命令和技能别名。CLI 标志和已保存的会话、目标及工作流数据无需迁移。

`/stop-continuation` 暂停当前会话的 SUPER 自动续行，不删除计划或证据。`/resume-continuation` 重新允许符合条件的工作继续。这两个命令不会取消正在运行的子任务。在 TUI 中，它们还可以暂停当前会话通过基础 SUPER 命令创建的原生目标，但只会恢复由该命令暂停的同一目标，不会接管其他目标。如果 OMP 提示原生目标正忙，则仅停止了 SUPER 自动续行；要暂停该目标，请在当前回合结束后再次运行 `/stop-continuation`。RPC 客户端须通过 goal API 单独控制原生目标。

有默认关键词的命令会在尚未指定关键词时添加默认值，并遵守 OMP 的关键词设置与工具要求。RPC 请使用带相应 `streamingBehavior` 的 `prompt`；独立的 `steer` 和 `follow_up` 请求会跳过关键词处理。通过 `/skill:` 直接调用时仍使用已安装的技能 ID。对于使用关键词的工作流，如果直接调用或初始 CLI 文本绕过了输入钩子，请显式指定关键词。

其他入口：

- **代码与审查：** `/debugging`、`/programming`、`/review-work`、`/refactor`。结构搜索和语言服务器操作使用原生 `ast_grep`、`ast_edit` 和 `lsp` 工具。
- **UI 与评估：** `/frontend`、`/visual-qa`、`/visualize`、`/data-scientist`、`/eval-integrity`
- **浏览器与桌面：** `/web-browser` 使用 OMP 的原生浏览器 Eval API。桌面操作使用 OMP 原生的 `computer` 接口（`help://eval/computer`）。OMP 自带的 `/browser`、`/computer` 控制保持不变。遇到访问受限的来源、存档或平台内容，请参阅[来源证据](skills/browser/references/source-evidence.md)。
- **仓库指南：** 使用 OMP 自带的 `/init` 创建根目录的 `AGENTS.md`。更新现有指南前先阅读，并保留用户编写的规则。仅在子目录确有独立规则时添加 `AGENTS.md`，不要重复从上级继承的指南。核对文档中的命令和路径。
- **会话与记忆：** `/reflection`
- **pstack 工作技能：** 仍由 `/superstack` 选择[目录](skills/superstack/references/pstack-catalog.md)中的独立工作技能和判断原则，不另设 pstack 模式。

详细说明见 [skills/](skills/)。OMP 会话历史和摘要使用原生 Eval `archive`（`help://eval/archive`）查看。

## 提示词与代码模式

受支持的模型提示词会适配到 OMP，并分别应用于主会话和受支持的子会话。专业角色、项目指令、权限与完成协议保持不变。自定义模板和不受支持的模型保留原生行为。明确的调查或仅规划请求会暂时抑制 prewalk；转入实现时，只恢复本扩展拥有的 override。

只要显示名称、模型 ID 或逻辑模型 ID 的模型名称部分包含 `gemini`（不区分大小写），就使用共享的 [`gemini-4-argon` 预设](prompts/models/gemini.js)。仅提供商或网关名称包含该词不会选中预设。此预设将 Senpi 的 Argon 提示词和 OMO 的 Gemini 工作流指引适配到 Superkit，不改变实际请求的模型。

请求提供 Eval 时，Superkit 优先引导模型通过 Eval 执行普通桥接调用，包括单次调用，即使同一工具也可直接调用。没有 Eval 的请求保留原有路径。Google 格式的请求以当次请求实际提供的工具为准。基于 ACP 的 Antigravity CLI 自行管理工具传输，Superkit 只在会话提示词中添加有条件的 Eval 指引，不改写其工具声明。Superkit 不隐藏工具、不复制参数定义，也不授予权限。

- 默认使用 JavaScript。需要 Python 库、API、已有内核状态，或 JS 不可用时，使用 Python。通过 `await tool["name"](args)` 调用工具，通过 `tool.bash` 查询挂载命令的帮助。
- 按当前参数定义，通过 `tool.task` 启动普通异步子任务。阻塞式子任务直接调用 `task`，以保留用量统计。在 Windows 上，向子任务传递 Python 内核定义的工具时，先结束单元，再直接调用 `task`。Prewalk 模型切换、审批、等待、会话控制和附件交付沿用原生路径。挂载的 `propose`、`resolve`、`reject` 通过外层 `bash` 调用，不在 Eval 内执行。
- 独立的读取、搜索和查询可并行执行；修改、审批、等待和有依赖的调用顺序执行。

**代码模式是面向模型的调用指引，不是沙箱，也不是执行安全边界。**

仓库结构：[扩展入口](index.ts)、[请求处理与模型指引](src/request/)和[SUPER 工作流](src/workflows/)。OMP 资源位于 `prompts/`、`skills/` 和 `agents/`；`upstream/` 存放固定版本的前端源码和参考文件生成工具。Bun 测试位于 [`tests/unit/`](tests/unit/)，`tests/*-host-check.ts` 用于直接验证 OMP。

## 不包含 Google AI Ultra

本分支不包含 OMP Google AI Ultra 运行时 provider 及其独立扩展。上游源码注明该 OAuth 集成仅获 Google 对 pi 的批准；gjc-superkit 的单独授权尚未确认。这是尚未解决的授权问题，并不表示该集成已被禁止、被 Google 拒绝或已遭到入侵。完整上游历史（截至 [`710f1d6`](https://github.com/dbc-hbin/omp-superkit/commit/710f1d6726d1199f727734cc3db67fff3d6b06e0)）保留在本分支的 Git 历史中，其他 OMP 功能和原生 GJC 行为均不变；原生 GJC 仍只加载 `gjc/index.ts`。

## 更新与测试

OMP 的主交互式 TUI 启动时，Superkit 会在后台查询 [GitHub Releases](https://github.com/snowykr/gjc-superkit/releases)。它将最新稳定版本与已安装的 Superkit 版本进行比较；如果有更新，就显示该发布版本的链接。检查结果按 UTC 日期缓存。此过程不会运行 Git、询问用户、安装任何内容或自动更新。使用 `--offline` 启动 OMP，或将 `startup.checkUpdate` 设为 `false`，即可关闭检查和通知。

更新仓库后，从固定版本的子模块重新生成前端参考：

```bash
git submodule update --init --recursive
bun upstream/materialize-frontend-refs.mjs
```

GitHub 源码压缩包不包含子模块和生成的参考文件。无需 Git 的部署应复制生成后的完整 `skills/` 目录。初始化和上游更新需要网络；参考生成在本地完成。

所有模型模板（包括 [GPT‑6.2 Astra/Sol](prompts/models/gpt-6.2.ts)）都在 [prompts/models/](prompts/models/) 中直接编辑。[模型路由](prompts/models/model-routing.js) 识别模型别名，[presets.ts](src/request/presets.ts) 根据 OMP 的活动工具和会话组合提示。预设不再从 OMO 或 Senpi 下载或生成。

```bash
bun run check
bun run test:host
```

`test:host` 每次都会查找最新稳定版 OMP，验证官方二进制文件的 SHA-256，并在隔离状态下使用脚本化本地 provider 运行，不会改动已安装的 OMP。可用 `bun run test:host tests/super-host-check.ts --superstack-only` 单独运行一项检查。macOS 上的 `bun run test:host:release` 以同样方式选择最新版本，并在禁止 OMP 进程联网的情况下检查启动更新通知。这些检查验证集成与传输路径，而非外部模型是否遵循指令。

## 来源

预设的原始来源和 [MIT 许可证](prompts/models/LICENSE) 随[目录](prompts/models/catalog.js)保留。技能的来源和许可证记录在各自的 attribution 文件中，例如 [Superstack 的来源说明](skills/superstack/ATTRIBUTION.md)。
