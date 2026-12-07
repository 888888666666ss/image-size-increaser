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

## 5. 部署：GitHub → Cloudflare Pages（推荐，自动部署）

**是的，先推 GitHub，再让 Cloudflare 对接，之后每次 push 自动上线。**

### 5.1 推到 GitHub

```bash
cd image-size-increaser
git init
git add .
git commit -m "Initial site: image size increaser"
git branch -M main
git remote add origin https://github.com/<你的账号>/image-size-increaser.git
git push -u origin main
```

仓库可以是 Public 或 Private，Cloudflare Pages 两种都支持。

### 5.2 在 Cloudflare 接上仓库

1. 登录 <https://dash.cloudflare.com/> → 左侧 **Workers & Pages** → **Create** → **Pages** → **Connect to Git**
2. 授权 GitHub，选中刚才的仓库 → **Begin setup**
3. 填构建参数：

| 参数 | 值 |
|---|---|
| Project name | `image-size-increaser`（会得到 `image-size-increaser.pages.dev`） |
| Production branch | `main` |
| Framework preset | **None** |
| Build command | `node tools/build.mjs` |
| Build output directory | `dist` |

4. **Save and Deploy**。首次约 30 秒完成。

> 不想跑构建也可以：Build command 留空，输出目录填 `/`，此时根目录的 `.assetsignore` 负责把 `test/ tools/ README.md` 排除掉。但推荐上面的 `dist` 方式，产物更干净。

### 5.3 每次更新

```bash
git add .
git commit -m "update"
git push
```

Cloudflare 自动构建 + 全球 CDN 刷新，几十秒生效。PR 还会自动生成预览域名。

### 5.4 备选：wrangler 直传（不走 Git）

```bash
node tools/build.mjs
npx wrangler pages deploy dist --project-name image-size-increaser
```

首次会要求浏览器登录 Cloudflare 账号。

## 6. 绑定自定义域名

1. Pages 项目 → **Custom domains** → **Set up a custom domain**
2. 输入你的域名（如 `increaserimagesize.online`）
3. 域名 DNS 已在 Cloudflare 托管 → 自动写入 CNAME，1–2 分钟生效；在别处注册 → 按提示把 CNAME 指到 `<项目名>.pages.dev`
4. 同时添加 `www` 子域，Cloudflare 会自动做 301 到主域
5. **SSL 自动签发**，无需操作。建议在 SSL/TLS 里把加密模式设为 **Full (strict)**

**域名替换务必在绑定之前做完**（见第 4 节），否则 canonical 指向错误域名会影响收录。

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
