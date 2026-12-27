# 三棱镜台（GitHub / Vercel 仓库名：`prism-desk`）

> 认知公式化，决策诗歌化，执行格式化。

一个温润米纸棕墨风格、微信公众号体验的个人独立写作与发布平台。  
纯原生前端 + 零依赖 Vercel Serverless API，支持触控板/手机双指捏合缩放字号，直接推送到 **GitHub + Vercel** 上线。

## 核心特点

- **微信公众号同款创作体验（`/studio`）**
  - 居中 `677px` 黄金栏宽所见即所得富文本编辑器，写的时候就和读者看到的一模一样
  - 顶部完整排版工具栏：多级标题、加粗/斜体/下划线/荧光高亮/文字颜色、对齐、列表、引用块、**认知公式卡**、**决策诗节块**、**执行协议卡**、重点提示卡片、编号小标、分割线、一键排版（自动优化中英文间距与空段）
  - 支持 **Notion 风格 `/` 斜杠命令菜单** 与常见 Markdown 快捷输入（`# `、`## `、`> `、`- `、`1. `、`---`）
  - 支持**直接粘贴截图或拖拽图片**入文，自动压缩优化
  - 文末公众号式发布设置卡：2.35:1 封面上传/智能渐变文字封面生成、摘要自动提取、6 套公众号排版主题（经典微信绿、墨韵宋体、深海静蓝、暖茶纸感、赤陶人文、极简黑金）、置顶头条与读者留言管理
  - **真实手机端预览弹窗**（支持切换日间/夜间阅读）
  - 一键导出 **Markdown 备份**，或**复制带排版样式的图文**
- **清爽纯粹的阅读端（`/` 与 `/article`）**
  - 专栏主页：自定义专栏名、头像、简介、合集筛选、全文搜索、头条大卡 + 经典图文信息流
  - 文章阅读页：阅读进度条、自动生成右侧文章目录、字号与日间/护眼/夜间模式切换、图片灯箱放大、点赞、留言区、**生成分享长图卡片**
- **零外部 CDN 依赖**：所有字体栈、图标与排版样式均本地内置，加载极快。

---

## 本地试运行

只需 macOS / Linux 自带的 Python 3：

```bash
python3 dev_server.py
```

打开浏览器访问：
- 专栏首页：`http://127.0.0.1:4321/`
- 创作后台：`http://127.0.0.1:4321/studio`

---

## 部署到 GitHub + Vercel（约 3 分钟）

### 第 1 步：推送到 GitHub
在 GitHub 上新建一个空仓库 `prism-desk`，然后在本项目目录执行：

```bash
git remote add origin https://github.com/你的用户名/prism-desk.git
git branch -M main
git push -u origin main
```

### 第 2 步：导入到 Vercel
1. 登录 [Vercel Dashboard](https://vercel.com/new)，点击 **Import Git Repository** 选择 `prism-desk`。
2. **Framework Preset** 选 `Other`（默认即可，无需构建命令），点击 **Deploy**。

### 第 3 步：连接云端数据库与设置后台密码
1. 在 Vercel 项目页打开 **Storage**（或 **Integrations / Marketplace**）→ 添加 **Upstash Redis**（免费额度对个人写作非常充裕），连接到当前项目。Vercel 会自动写入 `UPSTASH_REDIS_REST_URL` 和 `UPSTASH_REDIS_REST_TOKEN`。
2. 打开项目 **Settings → Environment Variables**，新增管理员密码：
   - Key: `ADMIN_PASSWORD`
   - Value: 你自己设定的强密码（用于保护 `/studio` 创作后台，访客无需密码即可阅读公开文章）
3. *（可选）* 如果打算在文章里放大量高清大图，也可以在 Vercel Storage 中顺手创建一个 **Blob** 存储（会自动写入 `BLOB_READ_WRITE_TOKEN`），系统会自动将上传的图片存入 Vercel Blob CDN；不配置也完全可用（会自动压缩图片并安全保存）。
4. 在 Vercel 的 **Deployments** 页面点击一次 **Redeploy** 让环境变量生效。

> **小提示（给国内朋友看文章）**：Vercel 默认的 `*.vercel.app` 域名在国内有时访问不稳定。如果希望国内朋友也能顺畅直连阅读，在 Vercel 项目 **Settings → Domains** 里绑定一个自己的自定义域名即可大幅提升可访问性。
