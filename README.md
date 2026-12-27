# 三棱镜（GitHub / Vercel 仓库名：`prism-desk`）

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

### 第 3 步：连接国产云存储（阿里云 OSS 或 腾讯云 COS，推荐香港/新加坡免备案节点）

文章 JSON 与图片全部存入同一个对象存储桶（**完全不需要付费数据库或 Vercel Blob**，国内国外直连，成本低至每年几元人民币）。Bucket 保持默认的 **「私有」** 即可（`/api/media` 会自动为图片签发 1 小时直链，不消耗 Vercel 图片流量）。

在 Vercel 项目 **Settings → Environment Variables** 添加以下环境变量：

#### 方案 A：阿里云 OSS（香港 `oss-cn-hongkong` 或新加坡 `oss-ap-southeast-1`）
| Key | 示例值 | 说明 |
|---|---|---|
| `OSS_BUCKET` | `my-prism-desk` | 你的 OSS Bucket 名称 |
| `OSS_REGION` | `oss-cn-hongkong` | 香港填 `oss-cn-hongkong`，新加坡填 `oss-ap-southeast-1` |
| `OSS_ACCESS_KEY_ID` | `LTAI5t...` | RAM 子账号 AccessKey ID（仅授该 Bucket 读写权限） |
| `OSS_ACCESS_KEY_SECRET` | `...` | RAM 子账号 AccessKey Secret |
| `ADMIN_PASSWORD` | `你的后台密码` | 保护 `/studio` 创作后台 |

#### 方案 B：腾讯云 COS（香港 `ap-hongkong` 或新加坡 `ap-singapore`）
| Key | 示例值 | 说明 |
|---|---|---|
| `COS_BUCKET` | `prism-desk-125xxxxxxx` | 你的 COS 存储桶名称（带末尾 AppID） |
| `COS_REGION` | `ap-hongkong` | 香港填 `ap-hongkong`，新加坡填 `ap-singapore` |
| `COS_SECRET_ID` | `AKID...` | 腾讯云子账号 SecretId |
| `COS_SECRET_KEY` | `...` | 腾讯云子账号 SecretKey |
| `ADMIN_PASSWORD` | `你的后台密码` | 保护 `/studio` 创作后台 |

> *可选*：如果你给 Bucket 绑定了自己的免备案自定义域名，可再加 `OSS_PUBLIC_DOMAIN=https://img.你的域名.com`（或 `COS_PUBLIC_DOMAIN`）。同时仍兼容 Upstash Redis。

填完环境变量后，在 Vercel 的 **Deployments** 页面点击一次 **Redeploy** 即可正式切换为云端模式。

> **小提示（给国内朋友看文章）**：Vercel 默认的 `*.vercel.app` 域名在国内有时访问不稳定。如果希望国内朋友也能顺畅直连阅读，在 Vercel 项目 **Settings → Domains** 里绑定一个自己的自定义域名即可大幅提升可访问性。
