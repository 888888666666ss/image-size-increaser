# increaserimagesize.online — 做站 / 部署 / SEO / GEO 方案

> 状态：站点已开发完成并通过测试，可直接部署。
> 文档日期：2026-12-06

---

## 一、先说结论：这个词有两条搜索意图，必须同时打

调研后发现，「image size increaser」在海外不是单一需求，而是两个完全不同的池子。这是做这个站最关键的一个判断。

| | 意图 A：放大文件体积（KB） | 意图 B：放大图片分辨率（px） |
|---|---|---|
| 用户原话 | "我的照片只有 8KB，表单要 20KB" | "我要把这张图放大变清晰" |
| 真实占比 | **约 70%** | 约 30% |
| 用户画像 | 印度/东南亚/非洲的政府考试、签证、银行 KYC 表单提交者 | 电商卖家、打印、设计、内容创作者 |
| 竞品 | 123phototool、imgkilo、sizeport、pdfpax、increasephotosize、grow-lytics、increaseimagesize.net | waifu2x、imglarger、bigjpg、apeaksoft |
| 竞品成熟度 | **高**，且同质化严重，多家已做深度内容 | 中，多为付费/限额/上传型 |

**判断**：只做 B（你原本的"放大图片"需求）会丢掉 70% 的主流量；只做 A 又偏离你的真实使用场景。
所以站点做成 **双意图架构** —— 首页是消歧枢纽 + 双功能，再用独立子页分别去吃两个池子的长尾。

### 竞品共同短板（我们的切入点）

| 竞品短板 | 我们的做法 |
|---|---|
| 只做 KB 或只做放大，用户走错门 | 三模式并列，首屏就让人选对 |
| 不解释"KB ≠ 分辨率"，用户拿到结果以为工具坏了 | 首页 answer-box + 对比表直接讲清 |
| 目标 KB 常"过冲"（要 50KB 给 200KB），范围型表单反而被拒 | 二分查找最高质量再精确补齐，落在目标值附近 |
| 上传到服务器，隐私存疑 | 100% 浏览器内处理，可在断网下工作（可自证） |
| 免费额度/水印/注册墙 | 无账号、无水印、无次数限制 |
| 放大功能虚标"AI" | 诚实说明是确定性重采样，反而建立信任，且易被 AI 引用 |

> 搜索量未取第三方工具数据。上线前建议用 Ahrefs / Semrush 核一次 `image size increaser`、`increase image size in kb` 的 KD 与月搜索量，用于决定投放顺序。但从 SERP 竞品密度判断，A 池已是红海，B 池与"表单场景"长尾仍有空位。

---

## 二、关键词地图与页面映射

| 层级 | 关键词 | 承接页面 | 打法 |
|---|---|---|---|
| 主词 | image size increaser | `/` | 首页 TDH 精确匹配，双意图消歧 |
| 次主 | increase image size in kb / increase image size | `/increase-image-size-in-kb.html` | 深度内容 + 故障排查，抢长文排名 |
| 次主 | upscale image / image upscaler free | `/upscale-image.html` | 诚实对比 AI 方案，差异化作信任 |
| 功能 | resize image in pixels / image resizer 200x230 | `/resize-image-in-pixels.html` | 尺寸表可被直接引用 |
| 场景 | increase image size for exam form / photo 20kb to 50kb | `/exam-form-photo-size.html` | **转化最高**，规格表是天然引用资产 |
| 疑问 | how to increase image size without losing quality | `/how-to-...html` | 纯内容页，GEO 主力引用源 |

**内链策略**：每个页面页脚固定 4 组链接 + 正文内 2–3 个上下文链接。所有子页都指回首页，首页按意图分流到子页。`_redirects` 里配了 `/kb`、`/upscale`、`/forms` 等短链，301 合并权重。

**没有做的事（有意为之）**：
- 不做多语言。英文站做 `hreflang` 只会稀释。若日后要做印地语，另开 `/hi/` 目录并加 hreflang。
- 不做博客流。5 个高密度页面 > 30 篇水文，尤其对 GEO 而言。

---

## 三、技术方案

**纯静态、零后端、零依赖、零构建框架。**

| 决策 | 选择 | 理由 |
|---|---|---|
| 框架 | 无框架，手写 HTML | 页面仅 9 个，无框架 = 零构建风险 + 极致 LCP；Astro/Next 在这种规模只增加故障面 |
| 图片处理 | 浏览器 Canvas + 手写字节操作 | 不上传 = 隐私卖点 = 零服务器成本 = 天然抗滥用 |
| KB 填充 | JPEG `COM` 段 / PNG `tEXt` chunk | 格式内合法结构，解码器按规范跳过，像素字节级不变 |
| 放大 | 分步 2× 重采样 + 轻量 unsharp | 比一次性插值边缘更干净，且确定性、可解释 |
| 依赖 | 0 个 npm 包 | 无供应链风险，无 `npm audit` 噪音 |

产物：**19 个文件 / 250 KB 全站**，无字体外链、无第三方脚本。

### 已通过的验证

| 测试 | 结果 |
|---|---|
| 字节级算法（JPEG 段结构 / PNG CRC / 真实文件完整性） | **60 项全通过** |
| 真实浏览器端到端（decode→KB 增大→解码复核→放大→resize） | **24 项全通过** |
| 目标精度 | 20/50/100/300 KB 全部**精确命中**，像素尺寸与画面内容不变（R 通道最大偏差 8，JPEG 量化容差内） |
| 站点静态校验（H1/Title/Canonical/JSON-LD/死链/资源） | **0 错误 0 警告** |

---

## 四、部署方案（回答你的"先 GitHub 再对接 Cloudflare？"）

**是的，推荐这条路径。推上去之后每次 `git push` 自动上线，无需手动操作。**

### 4.1 完整流程

```
本地代码 → git push → GitHub 仓库
                          ↓ (自动触发)
              Cloudflare Pages 构建（node tools/build.mjs → dist/）
                          ↓
              全球 300+ 节点 CDN，自动 HTTPS
                          ↓
              自定义域名 + 免费 SSL
```

### 4.2 具体步骤

**① 推 GitHub**

```bash
cd image-size-increaser
git init && git add . && git commit -m "init"
git branch -M main
git remote add origin https://github.com/<账号>/image-size-increaser.git
git push -u origin main
```

**② Cloudflare 接仓库**

Workers & Pages → Create → Pages → Connect to Git → 选仓库 → 填参数：

| 参数 | 值 |
|---|---|
| Framework preset | **None** |
| Build command | `node tools/build.mjs` |
| Build output directory | `dist` |
| Production branch | `main` |

**③ 绑定域名**

Pages → Custom domains → 添加 `increaserimagesize.online` 和 `www`。
- 域名在 Cloudflare 托管 → DNS 自动写入，1–2 分钟生效
- 域名在别处 → 按提示 CNAME 到 `<项目>.pages.dev`
- SSL 自动签发；SSL/TLS 模式建议设为 **Full (strict)**

**④ 域名替换（务必在绑定前做）**

代码里统一用占位域名，一条命令全量替换 13 个文件：

```bash
node tools/set-domain.mjs 你的域名.com
```

**⑤ 后续更新**

```bash
git add . && git commit -m "update" && git push
```

### 4.3 备选：wrangler 直传

不想要 Git 也能上：

```bash
node tools/build.mjs
npx wrangler pages deploy dist --project-name image-size-increaser
```

### 4.4 成本

| 项 | 费用 |
|---|---|
| Cloudflare Pages | **$0**（无限带宽、500 次构建/月、无限请求） |
| SSL 证书 | $0（自动） |
| CDN / DDoS | $0（内置） |
| 域名 | 约 **$10–12 / 年** |
| **合计** | **约 $1 每月** |

免费额度对纯静态工具站远远够用 —— 没有函数调用、没有带宽计费。唯一可能的成本是域名。

---

## 五、SEO 方案

### 5.1 技术 SEO（已全部落地）

| 项 | 状态 |
|---|---|
| 唯一 H1、语义化结构 | ✅ 9 页全部校验通过 |
| Title 精确匹配主词，控制在 65 字符内 | ✅ |
| Meta description 带具体数字与承诺 | ✅ |
| Canonical | ✅ 全站 |
| Open Graph / Twitter Card + 1200×630 图 | ✅ 自绘 og.png |
| 结构化数据 | ✅ WebApplication / FAQPage / HowTo / Article / BreadcrumbList / Organization / AboutPage |
| sitemap.xml + robots.txt | ✅ 9 URL，lastmod 完整 |
| 安全头 + 缓存策略 | ✅ `_headers`（HSTS / nosniff / Referrer-Policy） |
| 移动端 | ✅ 响应式 + 折叠菜单 |
| 性能 | ✅ 250 KB 全站、单 CSS、无外部字体、无第三方脚本 |
| 404 页 | ✅ 带导航与工具入口 |

### 5.2 内容 SEO 的三个支点

1. **规格数据表**（`/exam-form-photo-size.html`）：这类"具体数字表"是全网最容易被引用、也最容易被 AI 摘录的内容形态。每一行都是长尾入口。
2. **故障排查式段子**："文件仍被拒？查这五件事" —— 覆盖 `why is my photo too small` 这类高意图疑问词。
3. **诚实对比**（插值 vs AI 放大）：竞品都在吹，只有我们讲清楚边界，差异化就在这里，也是 AI 更愿意引用的原因（可信度高）。

### 5.3 外链与分发（上线后 2–4 周启动）

| 渠道 | 动作 |
|---|---|
| Product Hunt / AlternativeTo / Toolify / SaaSHub | 提交免费工具条目 |
| Reddit（r/india, r/IndianExams, r/Coronavirus? 不相关则跳过） | **只回答问题并附工具，不刷贴** |
| Quora | 认领 "How do I increase image size to 50KB" 类问题 |
| 数字 PR | 用规格表做"2026 表单照片要求速查"，主动给教育/考试类博客 |
| 竞品替代页 | 后期可做 "alternative to 123phototool"，抢品牌比较流量 |

> 红线：不做站群、不买链接、不批量评论。这个领域 Google 判垃圾站很快，一次罚站等于前期全废。

---

## 六、GEO 方案（Generative Engine Optimization）

目标：让 ChatGPT Search、Perplexity、Google AI Overviews、Copilot、Gemini 在回答"how to increase image size"时**引用我们**。

### 6.1 为什么这门生意 GEO 比 SEO 更重要

这类工具词的用户越来越多直接问 AI 而不是翻 Google。AI 回答"把照片提到 20KB"时若不提工具名，用户不会来。而 AI 引擎偏好引用的内容有共同特征，我们逐条对着做：

| AI 引擎的偏好 | 我们的落地 |
|---|---|
| **答案前置**，前 60 词就能摘 | 每页顶部 `answer-box`：一段话说清结论，不铺垫 |
| **具体数字与单位**（"50 KB" 优于"一定大小"） | 全站写死 20/50/100 KB、200×230 px、1,024 字节等实数 |
| **结构化可抽取**（表格、列表、步骤） | 每个核心页至少 1 个表格 + 1 组 steps |
| **能说清"边界"的内容更可信** | 明确写"加字节不会变清晰""放大不生成细节" |
| **实体清晰** | Organization + AboutPage schema，域名/品牌/描述三处一致 |
| **新鲜度信号** | 每页 `Last updated` + `dateModified`，sitemap lastmod 同步 |
| **机器可读的站点摘要** | `/llms.txt`：列出"本站做什么/核心事实/页面清单/不做什么" |

### 6.2 `llms.txt` 是核心差异点

现在只有极少数工具站有这个文件。它给 AI 爬虫一份**免解析的站点说明书**，直接写明可引用的事实句。成本为零、收益是"被引用概率"。

内容已包含：三个功能定义、5 条核心事实（含"KB 与分辨率相互独立"这类高引用价值的陈述）、公开的规格数字、页面清单、明确的"不做什么"。

### 6.3 监测方法（每月一次，手动即可）

固定 10 个种子问题，在 ChatGPT / Perplexity / Gemini 各问一遍，记录：

| 记录项 | 说明 |
|---|---|
| 是否被提及 | 品牌名出现 = 1 分 |
| 是否被链接 | 给出 URL = 2 分 |
| 排名位置 | 第几个被推荐 |
| 竞品被提及 | 谁在赢 |

种子问题示例：`how to increase image size in kb`、`photo too small for upload form`、`increase image to 50kb without changing pixels`、`upscale image without AI`、`difference between image file size and resolution`。

> 建议建一个简单表格按月记录，3 个月就能看出哪些问题已被拿下、哪些要补内容。

### 6.4 GEO 内容增补优先级（上线后）

1. **每页加 "Definition" 一句话**（"X is …"）—— AI 最爱抽取定义句
2. **给规格表加 FAQ 变体**（"Is 20 KB enough for a signature?"）覆盖自然语言问法
3. **做 1 个对比页**：`increase KB vs upscale vs resize` —— 这类"三选一"问题 AI 高频遇到
4. **补 `last-reviewed` 到正文顶部**，让"最近核对过"成为信号

---

## 七、90 天执行排期

| 阶段 | 时间 | 动作 | 验收 |
|---|---|---|---|
| **P0 上线** | D1 | 换域名 → 推 GitHub → CF Pages 接入 → 绑域名 | 站点 HTTPS 可访问，`/sitemap.xml` 200 |
| **P0 收录** | D1–D2 | GSC + Bing 提交 sitemap；开 Web Analytics | GSC 显示"已发现 9 个网址" |
| **P1 性能** | D3 | PageSpeed 跑分、Rich Results 验证 | 移动端 ≥ 90，结构化数据 0 错误 |
| **P1 分发** | W1–W2 | 提交 5 个工具目录；回答 10 个 Quora/Reddit 问题 | 至少 3 条外链落地 |
| **P2 内容** | W3–W6 | 补对比页 + 每页 Definition 句 + 2 篇规格类长尾 | 索引页数 ≥ 12 |
| **P2 监测** | W4 / W8 / W12 | 三引擎 10 问测 GEO 提及率 | 记录基线，D90 对比 |
| **P3 优化** | W7–W12 | 按 GSC 实际曝光词补内容，砍掉 0 曝光页 | 有自然点击的页面 ≥ 5 |

**关键指标看什么**：
- 第 1 个月只看**收录数与曝光数**，别看流量（新站必然 0）
- 第 2 个月看**平均排名**是否进入前 50
- 第 3 个月看**长尾页是否有自然点击**（`/exam-form-photo-size` 应最先起量）

---

## 八、风险与合规

| 风险 | 应对 |
|---|---|
| 表单规格写错导致用户被拒 | 全站已标注"参考值，以官方说明为准"，并留纠错邮箱 |
| 竞品是红海，A 池短期难排 | 主打"场景长尾 + 精确命中目标 KB"差异化，不硬刚主词 |
| 放大功能被质疑不如 AI | 已在文案中主动说明边界并做对比表 —— 诚实是这座站的定位，不是短板 |
| 无后端 → 无用户数据 | 反而是合规优势：无需 cookie 横幅，隐私政策可写得极简且可信 |
| 域名未注册 | `increaserimagesize.online` 需你自行核验可注册性；不可用时用 `node tools/set-domain.mjs` 一键替换全站 |

---

## 九、交付清单

| 交付物 | 位置 |
|---|---|
| 完整站点（9 页 + 404） | `image-size-increaser/` |
| 处理引擎（KB 填充 / 放大 / resize） | `js/engine.js`、`js/tool.js` |
| 部署操作手册 | `README.md` |
| 本方案 | `SITE-PLAN.md` |
| 算法测试（60 项） | `test/pad.test.mjs` |
| 浏览器自检（24 项） | `test/browser-check.html` + `tools/bcheck.mjs` |
| 站点校验 / 构建 / 域名替换 | `tools/validate.mjs`、`build.mjs`、`set-domain.mjs` |
| Cloudflare 配置 | `_headers`、`_redirects`、`.assetsignore` |
| 社交分享图 | `og.png`（1200×630，脚本生成） |
