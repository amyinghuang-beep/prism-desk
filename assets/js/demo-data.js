// ANYING 初始品牌配置与三大支柱开篇示例文章

export const DEFAULT_SETTINGS = {
  siteName: '三棱镜台 Prism Desk',
  authorName: 'ANYING',
  bio: '认知公式化，决策诗歌化，执行格式化。',
  avatarText: '△',
  avatarColor: '#7d5233',
  avatarUrl: '',
  defaultTheme: 'warm-paper',
  footerNote: '三棱镜台 Prism Desk · 认知公式化 · 决策诗歌化 · 执行格式化',
  collections: ['认知公式化', '决策诗歌化', '执行格式化'],
};

export const DEMO_ARTICLES = [
  {
    id: 'anying-manifesto',
    title: '认知公式化，决策诗歌化，执行格式化',
    summary: '把混沌的世界压缩成可计算的公式，把关键的选择写进克制的诗行，再把日常的行动落入稳定的格式。这是三棱镜台 Prism Desk 的写作坐标系。',
    author: 'ANYING',
    collection: '认知公式化',
    tags: ['认知公式化', '决策诗歌化', '执行格式化'],
    coverUrl: '',
    coverPreset: 0,
    theme: 'warm-paper',
    status: 'published',
    isOriginal: true,
    pinned: true,
    allowComments: true,
    views: 128,
    likes: 24,
    comments: [],
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 36).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString(),
    publishedAt: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
    contentHtml: `
      <p>大多数人的内耗，源于三件事混在了一起：用情绪去理解世界，用焦虑去做选择，用临时起意去执行。</p>
      <p><strong>三棱镜台 Prism Desk</strong> 像一座思想三棱镜，试图把这三层彻底分光拆开，让每一层都回到它最锋利的形态。</p>
      <h2>一、认知公式化</h2>
      <p>复杂现象之所以让人疲惫，是因为我们总在逐个记忆特例。当你把经验提炼为变量之间的关系，世界便从「叙事」变成「结构」。</p>
      <div class="wx-formula-card">
        <div class="wx-formula-label">认知公式 · FORMULA</div>
        <div class="wx-formula-expr">清醒度 = 有效结构 ÷ 情绪噪音</div>
      </div>
      <p>公式不是为了冷冰冰地简化人生，而是让你在信息过载时，一眼看清真正起作用的那个因子。</p>
      <h2>二、决策诗歌化</h2>
      <p>当所有数据都算完之后，真正重要的决定依然面对不确定性。此时需要的不再是冗长的利弊表，而是直指本心、删繁就简的审美与定力——像一首极短的诗，容不得一个多余的字。</p>
      <div class="wx-poem-block">
        <p>凡事问归处，</p>
        <p>不与噪音争；</p>
        <p>该舍一念断，</p>
        <p>既行步步生。</p>
      </div>
      <h2>三、执行格式化</h2>
      <p>灵感昂贵，意志力脆弱，唯独「格式」可以穿越状态的高低起伏。把正确动作写成可重复触发的协议，执行就不再消耗心力。</p>
      <div class="wx-protocol-card">
        <div class="wx-protocol-title">执行协议 · PROTOCOL</div>
        <ol>
          <li><strong>定界</strong>：明确每次行动的唯一目标与截止边界；</li>
          <li><strong>成模</strong>：把高频动作沉淀为固定模板与检查清单；</li>
          <li><strong>复盘</strong>：用客观记录替代事后自责，反哺下一条公式。</li>
        </ol>
      </div>
      <hr />
      <p>在创作后台输入 <code>/</code>，你可以随时调用「认知公式卡」「决策诗节块」「执行协议卡」，把每一篇长文写得清晰、克制、长久耐读。</p>
    `.trim(),
  },
  {
    id: 'poetry-of-decisions',
    title: '为什么越重大的决定，越应该写得像一首短诗',
    summary: '冗长的论证往往是在给犹豫寻找借口。真正成熟的决策原则，总是简短、有韵律、能在风雨来临时一秒想起。',
    author: 'ANYING',
    collection: '决策诗歌化',
    tags: ['决策诗歌化', '心法', '判断力'],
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
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 72).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 60).toISOString(),
    publishedAt: new Date(Date.now() - 1000 * 60 * 60 * 60).toISOString(),
    contentHtml: `
      <p>人在平静时能写出三千字的分析，但在真正面临取舍的那三秒钟，脑海里留得下来的，往往只有一句极短的话。</p>
      <div class="wx-poem-block">
        <p>宁可慢半拍，不走回头路；</p>
        <p>宁可少一件事，不失一颗心。</p>
      </div>
      <p>诗歌的本质是高密度的删减。把你的决策准则打磨到无法再删去任何一个词，它就不再只是想法，而成为关键时刻的直觉。</p>
    `.trim(),
  },
  {
    id: 'format-of-execution',
    title: '把日常动作格式化：告别靠情绪启动的低效循环',
    summary: '不要等待「状态好了再开始」。给写作、复盘与深度工作建立固定格式，让启动成本降到接近于零。',
    author: 'ANYING',
    collection: '执行格式化',
    tags: ['执行格式化', '协议', '行动系统'],
    coverUrl: '',
    coverPreset: 3,
    theme: 'warm-paper',
    status: 'published',
    isOriginal: true,
    pinned: false,
    allowComments: true,
    views: 64,
    likes: 11,
    comments: [],
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 108).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 96).toISOString(),
    publishedAt: new Date(Date.now() - 1000 * 60 * 60 * 96).toISOString(),
    contentHtml: `
      <p>执行失败，很少是因为不知道怎么做，而是每一次开始都要重新决定「从哪里下手」。</p>
      <div class="wx-protocol-card">
        <div class="wx-protocol-title">每日写作启动格式 · SOP</div>
        <ol>
          <li>打开三棱镜台 Prism Desk 创作后台，新建一篇草稿并先定好所属合集；</li>
          <li>只写三行：一个核心公式、一句关键判断、三条可执行动作；</li>
          <li>围绕这三行展开 800 字，完成后点击一键排版与发布。</li>
        </ol>
      </div>
      <p>当格式足够清晰，行动就会变得像呼吸一样自然。</p>
    `.trim(),
  },
];
