# Image Size Increaser

英文独立站。核心工具：把图片文件体积放大到指定 KB（像素不变），以及像素放大 2×–8×。
纯静态、零后端、零依赖，全部在浏览器内完成，图片不上传。

> 站点内容为英文，面向 `imagesizeincreaser` / `increase image size in kb` 等海外搜索词。

---

## 1. 项目结构

```
image-size-increaser/
├── index.html                     首页（三模式工具 + 双意图消歧）
├── increase-image-size-in-kb.html 核心流量页：KB 增大
├── upscale-image.html             像素放大
├── resize-image-in-pixels.html    精确像素尺寸
├── exam-form-photo-size.html      考试/签证表单规格（高转化长尾）
├── how-to-increase-image-size-without-losing-quality.html  长文指南（GEO 引用资产）
├── about.html / privacy.html / terms.html / 404.html
├── css/style.css                  全站样式（单文件）
├── js/engine.js                   处理引擎：JPEG COM 填充 / PNG tEXt 填充 / 多步放大
├── js/tool.js                     UI 控制器
├── robots.txt / sitemap.xml / llms.txt
├── _headers / _redirects          Cloudflare Pages 配置
├── .assetsignore                  （仅根目录部署时需要）
├── og.png                         1200×630 社交分享图
├── test/pad.test.mjs              字节级算法测试（Node，无需浏览器）
├── test/browser-check.html        真实浏览器自检页
└── tools/                         build / validate / bcheck / make-og / set-domain
```

## 2. 本地运行

任意静态服务器即可，**必须走 HTTP**（ES module 不能用 file:// 加载）：

```bash
cd image-size-increaser
python -m http.server 8899
# 打开 http://127.0.0.1:8899/
```

## 3. 开发命令

```bash
node test/pad.test.mjs      # 字节级算法测试（60 项）
node tools/validate.mjs     # 站点校验：H1/Title/Canonical/JSON-LD/死链
node tools/build.mjs        # 生成干净的 dist/（部署用）
node tools/make-og.mjs      # 重新生成 og.png

# 真实浏览器自检（需先启动 Edge 调试端口）
# 1) 启浏览器
"/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
  --headless=new --remote-debugging-port=9222 \
  --user-data-dir=/tmp/edgeprof about:blank &
# 2) 跑自检
node tools/bcheck.mjs
```

## 4. 域名配置

**当前域名：`increaserimagesize.online`**（已在全站 14 个文件、70 处完成替换，含 canonical / og:url / JSON-LD `@id` / sitemap / robots / llms.txt）。

日后若再换域名，一条命令全量替换（脚本会自动读取当前域名，无需改代码）：

```bash
node tools/set-domain.mjs 新域名.com
```

替换后跑 `node tools/validate.mjs`，它会校验 canonical 与 sitemap 的域名是否一致。

## 5. 部署：GitHub Actions → Cloudflare Pages（已配置完成）

**实际架构（已验证跑通）：**

```
git push → GitHub Actions → node tools/build.mjs → wrangler pages deploy → Cloudflare Pages (production)
```

一次 push，22 秒后全站上线。工作流在 `.github/workflows/deploy.yml`，密钥在 GitHub 仓库 Secrets 里。

### 5.1 为什么不用 Cloudflare 原生 Git 集成

踩过的坑，记下来免得重复试：

- Cloudflare Pages 项目分两种类型：**Direct Upload** 和 **Git 集成**。类型在创建时确定。
- **Direct Upload 项目无法转换成 Git 集成项目**，API 会返回 `8000069: You cannot update the source object in a Direct Uploads project`。
- 因此：项目最初是用 wrangler 上传创建的，就永久只能用 wrangler 推送。

要改成 CF 原生 Git 集成（push 后由 CF 自己构建），必须**删除项目后重新用 "Connect to Git" 创建** —— 这会丢失现有的部署历史和域名绑定。当前方案用 GitHub Actions 达到同样效果，且额外带来一个好处：**部署前自动跑站点校验和算法测试**，坏提交不会上线。

### 5.2 已配置的密钥

仓库 → Settings → Secrets and variables → Actions：

| Secret | 用途 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare 账户级 API Token（Pages:Edit + Zone:Edit + DNS:Edit） |
| `CLOUDFLARE_ACCOUNT_ID` | 账户 ID |

> 这两个 Token 存在 GitHub Secrets 里，长期有效。**建议每 90 天在 Cloudflare 重新生成一次并更新**，旧的立即删除。

### 5.3 工作流做了什么

`.github/workflows/deploy.yml` 在 push 到 `main` 时触发：

1. `node tools/validate.mjs` —— 校验 H1/Title/Canonical/JSON-LD/死链
2. `node test/pad.test.mjs` —— 60 项字节级算法测试
3. `node tools/build.mjs` —— 生成 `dist/`
4. `wrangler pages deploy dist` —— 推送生产环境

**任何一步失败，部署中止，线上保持上一个正常版本。** 这就是把它放在 GitHub Actions 而不是 CF 原生构建里的实际收益 —— 原生构建只会构建，不会跑测试。

### 5.4 手动部署（应急）

CI 挂掉或要绕过流程时：

```bash
node tools/build.mjs
CLOUDFLARE_API_TOKEN=xxx CLOUDFLARE_ACCOUNT_ID=yyy \
  npx wrangler pages deploy dist --project-name=image-size-increaser --branch=main
```

也可以本地跑 `npx wrangler login` 走浏览器授权，但该路径在部分浏览器环境下会报 `request_forbidden`（CSRF cookie 问题），用 API Token 更稳。

## 6. 自定义域名

目标域名：`increaserimagesize.online`（裸域，无 `www`）。

**当前状态：尚未接入 Cloudflare（zone 还没有创建）。**

### 6.1 先把域名加进 Cloudflare

API Token 里的 `Zone:Edit` 只能改**已有**域名，不能新建。所以这一步要在 Dashboard 做：

1. https://dash.cloudflare.com/ → **Add a site**
2. 输入 `increaserimagesize.online` → 选 **Free** 计划
3. 记下页面给出的**两个 nameserver**（形如 `xxx.ns.cloudflare.com`）

### 6.2 到注册商替换 NS

在域名注册商后台找到 Nameserver / DNS 服务器设置，把原有两条替换成 Cloudflare 给的那两条。生效时间通常几分钟到几小时。

### 6.3 绑定到 Pages 项目

NS 生效、zone 状态变成 **Active** 之后：

- Dashboard：Pages 项目 → **Custom domains** → 添加 `increaserimagesize.online` 和 `www.increaserimagesize.online`
- 或用 API：

```bash
curl -X POST -H "Authorization: Bearer $CF_TOKEN" -H "Content-Type: application/json" \
  --data '{"name":"increaserimagesize.online"}' \
  "https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT/pages/projects/image-size-increaser/domains"
```

Cloudflare 会自动写入 CNAME、签发 SSL、并把 `www` 301 到主域。

### 6.4 裸域为什么不建议 CNAME

`increaserimagesize.online` 是 apex 域名。多数注册商不允许在裸域上设 CNAME（RFC 限制），只有 Namecheap 的 ALIAS、某些商的 ANAME 能绕过。迁 NS 到 Cloudflare 是最省事的路 —— 之后所有解析、证书、CDN 都由 Cloudflare 托管，不需要再回去改任何东西。

## 7. 上线后必做（按顺序）

- [ ] 访问 `https://你的域名/robots.txt` 和 `/sitemap.xml`，确认返回 200 且内容里的域名已替换
- [ ] Google Search Console 添加资源 → 验证 → 提交 sitemap
- [ ] Bing Webmaster Tools 同样提交（Bing 的数据也喂给 ChatGPT 搜索）
- [ ] Cloudflare → **Analytics & Logs → Web Analytics** 开启（无 cookie，隐私合规）
- [ ] 用 <https://search.google.com/test/rich-results> 验证首页与 KB 页的结构化数据
- [ ] 用 <https://pagespeed.web.dev/> 跑一次，确认 LCP/CLS 合格
- [ ] 在 `/llms.txt` 里确认域名已更新（AI 爬虫读这个文件）
- [ ] 手机实机打开一次，确认拖拽区、模式切换、下载都正常

## 8. 已知边界

- 单文件上限 60 MB，输出上限 32 MP（浏览器 canvas 内存限制）
- 像素放大是确定性重采样，不是生成式 AI，不会"无中生有"补细节 —— 文案里已明确说明，这是信任资产而非短板
- 站点无后端，所以没有服务端日志、没有用户数据，也不需要 cookie 同意横幅
