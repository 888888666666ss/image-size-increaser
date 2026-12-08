# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-12-07 · 后续继续任务时复用已经完成的调研、搜索评审、方案、定价、合规、产品与文案成果，只从尚未完成的工作继续，不重复执行已完成内容。 — owner's words: "你看看是否已经做了的有重复做了？不需要重复做" — examples, not rules: 恢复中断的流程时只继续女娲尚未完成的设计及后续建站工作 — why: 避免重复消耗时间和模型调用。 (from dijiang:turn_3ac3b1562243485fb14c)

## Never do
_(none yet)_

## Product decisions
- 2026-12-07 · 首页主任务只做“保持像素尺寸，按准确值或闭区间增大文件体积”；不再提供像素放大入口。 — why: 冻结策略明确排除像素编辑和画质修复，竞品虽混合两种意图，但本产品靠实际字节、真实格式与区间复核取胜。 (from run_f33e0c78-ea2)
- 2026-12-07 · 本项目是浏览器内处理图片文件体积的工具，不是商品商城；设计与页面应采用工具首屏和订阅定价，而非商品目录与商品详情。 — why: PRD 明确排除商品商城，首页任务是按指定 KB/MB 处理并核对文件；收费仅解锁批量、规格复用与打包。 (from run_7bc108e7-3e5-design)

## Open issues
- 2026-12-08 · QA keeps finding: real-use-run:increase-image-file-bytes: the tool showed its error state 0.1 s after the start with water-lilies.jpg (6.2 MB) ("请输入大于当前文件体积的目标大小"), in Chromium — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_b7514979-c3f-infra-qa)

## Lessons
_(none yet)_
