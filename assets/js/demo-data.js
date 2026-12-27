// 首次使用时的示例数据（可在创作后台自由编辑或删除）

export const DEFAULT_SETTINGS = {
  siteName: '墨笺专栏',
  authorName: '安影',
  bio: '独立思考，认真写作。一个完全属于自己的中文长文空间，安静、自由、长期留存。',
  avatarText: '墨',
  avatarColor: '#07c160',
  avatarUrl: '',
  defaultTheme: 'wechat-classic',
  footerNote: '本文首发于个人独立专栏，欢迎分享链接，转载请注明出处。',
  collections: ['随笔与思考', '方法与工具', '阅读札记'],
};

export const DEMO_ARTICLES = [
  {
    id: 'welcome-independent-writing',
    title: '为什么我决定告别公众号，搭建一个完全属于自己的写作平台',
    summary: '当我们把每一篇认真写下的文字交托给封闭平台，也就交出了排版自由、修改权和长期存档权。这篇文章记录我搬回独立网页专栏的初衷。',
    author: '安影',
    collection: '随笔与思考',
    tags: ['写作', '独立博客', '数字花园'],
    coverUrl: '',
    coverPreset: 0,
    theme: 'wechat-classic',
    status: 'published',
    isOriginal: true,
    pinned: true,
    allowComments: true,
    views: 128,
    likes: 24,
    comments: [
      {
        id: 'c-demo-1',
        author: '林澈',
        content: '这个排版阅读起来太舒服了，比公众号清爽很多，没有底部杂乱的广告和推荐。',
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString(),
        pinned: true,
      },
    ],
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString(),
    publishedAt: new Date(Date.now() - 1000 * 60 * 60 * 36).toISOString(),
    contentHtml: `
      <p>写文章这件事，原本应该非常单纯：打开一张干净的纸，把脑子里反复打磨过的念头落成句子，再发给愿意静下心来读完的人。</p>
      <p>过去几年里，微信公众号确实培养了一代中文读者的长文阅读习惯——居中的 <strong>677px 黄金栏宽</strong>、克制的留白、舒适的行距，让手机和电脑上的阅读都像翻开一本精致的小册子。</p>
      <blockquote><p>真正让人留恋的从来不是平台本身，而是那种「写得顺手、读得舒服」的排版质感。</p></blockquote>
      <h2>一、为什么想要一个自己的写作空间？</h2>
      <p>随着文章越写越多，封闭平台的束缚也越来越明显：</p>
      <ul>
        <li><strong>随时修改的自由</strong>：发出去之后发现一个错别字、想补充一段新思考，不应该被限制只能改几个字。</li>
        <li><strong>链接开放与长期留存</strong>：每一篇文章都应该有一个干净、永久、任何浏览器都能直接打开的网址。</li>
        <li><strong>更安静的阅读体验</strong>：没有弹窗广告、没有强制跳转，读者打开页面就是纯粹的文字。</li>
      </ul>
      <div class="wx-callout">
        <div class="wx-callout-title">写作台小贴士</div>
        <p>点击页面右上角的「创作后台」，你可以像在公众号后台一样编辑这篇文章：支持直接粘贴图片、输入 <code>/</code> 呼出排版菜单、一键切换 6 套公众号风排版主题，还能实时在手机预览框里查看最终效果。</p>
      </div>
      <h2>二、把工具握在自己手里</h2>
      <p>现在你看到的这个平台，源码托管在 GitHub，网站部署在 Vercel，数据存放在你自己的云端数据库里。它轻巧到不需要任何复杂的运维，却完整保留了你最熟悉的图文创作体验：</p>
      <ol>
        <li>支持所见即所得富文本排版，同时兼容 <code># 标题</code>、<code>&gt; 引用</code>、<code>- 列表</code> 等快捷语法；</li>
        <li>内置封面生成、摘要提取、草稿自动保存、合集归档与一键排版美化；</li>
        <li>写完一键发布即可生成独立文章链接，也可以一键导出 Markdown 备份，或复制带样式的图文直接备用。</li>
      </ol>
      <hr />
      <p>愿这里成为你长期写作、沉淀思考的安静角落。现在就可以进入创作后台，写下你的第一篇正式文章。</p>
    `.trim(),
  },
  {
    id: 'typography-guide-wechat-style',
    title: '让中文长文读起来像杂志一样舒服：我的 5 条排版习惯',
    summary: '好内容配好排版，读者的完读率会提高一倍。分享五个在公众号和独立专栏里都屡试不爽的中文排版细节。',
    author: '安影',
    collection: '方法与工具',
    tags: ['排版', '写作技巧'],
    coverUrl: '',
    coverPreset: 1,
    theme: 'ink-serif',
    status: 'published',
    isOriginal: true,
    pinned: false,
    allowComments: true,
    views: 86,
    likes: 15,
    comments: [],
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 96).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 72).toISOString(),
    publishedAt: new Date(Date.now() - 1000 * 60 * 60 * 72).toISOString(),
    contentHtml: `
      <p>很多人以为排版就是堆砌花哨的模板和动图，其实恰恰相反——<strong>真正高级的中文排版，是让格式退居幕后，让文字自然呼吸。</strong></p>
      <div class="wx-section-badge">01 · 控制每段长度，手机屏幕不超过 4 行</div>
      <p>在手机上阅读时，一段超过 150 字的文字会变成密不透风的「文字墙」。每表达完一个小意思就果断分段，段与段之间留出舒适间距，读起来会轻松得多。</p>
      <div class="wx-section-badge">02 · 善用二级标题建立阅读节奏</div>
      <p>长文每隔 400 到 600 字设置一个清晰的小标题，不仅能帮读者快速扫读，右侧也会自动生成文章目录，方便回顾与跳转。</p>
      <div class="wx-section-badge">03 · 全文主色调只用一种</div>
      <p>一篇文章里同时出现红、蓝、绿、紫四种高亮色会显得杂乱。选定一套主题色，重点句子用<strong>加粗</strong>或<mark>浅色荧光标记</mark>点到为止即可。</p>
      <blockquote><p>排版不是装饰，而是作者替读者提前做好的视觉导航。</p></blockquote>
      <div class="wx-section-badge">04 · 中英文之间留一个空格</div>
      <p>像「使用 GitHub 与 Vercel 部署」这样在中英文与数字之间保留空格，视觉上会立刻精致很多。在创作后台点击工具栏里的「一键排版」，系统会自动帮你处理这些细节。</p>
      <div class="wx-section-badge">05 · 用好引用块和重点卡片</div>
      <p>核心金句放进引用块，补充说明或步骤清单放进提示卡片，能让整篇文章层次分明、张弛有度。</p>
    `.trim(),
  },
];
