#!/usr/bin/env python3
"""
InkPress 本地预览与开发服务器（零第三方依赖，直接用 macOS 自带 Python 3 启动）
提供静态资源 + 完整模拟 Vercel /api/* 接口，数据保存在 .local-data/store.json。
"""

import json
import mimetypes
import os
import secrets
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / ".local-data"
STORE_FILE = DATA_DIR / "store.json"
PORT = int(os.environ.get("PORT", "4321"))

DEFAULT_SETTINGS = {
    "siteName": "墨笺专栏",
    "authorName": "安影",
    "bio": "独立思考，认真写作。一个完全属于自己的中文长文空间，安静、自由、长期留存。",
    "avatarText": "墨",
    "avatarColor": "#07c160",
    "avatarUrl": "",
    "defaultTheme": "wechat-classic",
    "footerNote": "本文首发于个人独立专栏，欢迎分享链接，转载请注明出处。",
    "collections": ["随笔与思考", "方法与工具", "阅读札记"],
}


def now_iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def initial_store():
    t1 = datetime.fromtimestamp(time.time() - 3600 * 18, tz=timezone.utc).isoformat().replace("+00:00", "Z")
    t2 = datetime.fromtimestamp(time.time() - 3600 * 36, tz=timezone.utc).isoformat().replace("+00:00", "Z")
    t3 = datetime.fromtimestamp(time.time() - 3600 * 72, tz=timezone.utc).isoformat().replace("+00:00", "Z")
    return {
        "settings": dict(DEFAULT_SETTINGS),
        "articles": [
            {
                "id": "welcome-independent-writing",
                "title": "为什么我决定告别公众号，搭建一个完全属于自己的写作平台",
                "summary": "当我们把每一篇认真写下的文字交托给封闭平台，也就交出了排版自由、修改权和长期存档权。这篇文章记录我搬回独立网页专栏的初衷。",
                "author": "安影",
                "collection": "随笔与思考",
                "tags": ["写作", "独立博客", "数字花园"],
                "coverUrl": "",
                "coverPreset": 0,
                "theme": "wechat-classic",
                "status": "published",
                "isOriginal": True,
                "pinned": True,
                "allowComments": True,
                "views": 128,
                "likes": 24,
                "comments": [
                    {
                        "id": "c-demo-1",
                        "author": "林澈",
                        "content": "这个排版阅读起来太舒服了，比公众号清爽很多，没有底部杂乱的广告和推荐。",
                        "createdAt": t1,
                        "pinned": True,
                    }
                ],
                "createdAt": t2,
                "updatedAt": t1,
                "publishedAt": t2,
                "contentHtml": (
                    "<p>写文章这件事，原本应该非常单纯：打开一张干净的纸，把脑子里反复打磨过的念头落成句子，再发给愿意静下心来读完的人。</p>"
                    "<p>过去几年里，微信公众号确实培养了一代中文读者的长文阅读习惯——居中的 <strong>677px 黄金栏宽</strong>、克制的留白、舒适的行距，让手机和电脑上的阅读都像翻开一本精致的小册子。</p>"
                    "<blockquote><p>真正让人留恋的从来不是平台本身，而是那种「写得顺手、读得舒服」的排版质感。</p></blockquote>"
                    "<h2>一、为什么想要一个自己的写作空间？</h2>"
                    "<p>随着文章越写越多，封闭平台的束缚也越来越明显：</p>"
                    "<ul><li><strong>随时修改的自由</strong>：发出去之后发现一个错别字、想补充一段新思考，不应该被限制只能改几个字。</li>"
                    "<li><strong>链接开放与长期留存</strong>：每一篇文章都应该有一个干净、永久、任何浏览器都能直接打开的网址。</li>"
                    "<li><strong>更安静的阅读体验</strong>：没有弹窗广告、没有强制跳转，读者打开页面就是纯粹的文字。</li></ul>"
                    '<div class="wx-callout"><div class="wx-callout-title">写作台小贴士</div>'
                    "<p>点击页面右上角的「创作后台」，你可以像在公众号后台一样编辑这篇文章：支持直接粘贴图片、输入 <code>/</code> 呼出排版菜单、一键切换 6 套公众号风排版主题，还能实时在手机预览框里查看最终效果。</p></div>"
                    "<h2>二、把工具握在自己手里</h2>"
                    "<p>源码托管在 GitHub，网站部署在 Vercel，数据存放在你自己的云端数据库里。它轻巧到不需要任何复杂的运维，却完整保留了你最熟悉的图文创作体验。</p>"
                    "<hr /><p>愿这里成为你长期写作、沉淀思考的安静角落。现在就可以进入创作后台，写下你的第一篇正式文章。</p>"
                ),
            },
            {
                "id": "typography-guide-wechat-style",
                "title": "让中文长文读起来像杂志一样舒服：我的 5 条排版习惯",
                "summary": "好内容配好排版，读者的完读率会提高一倍。分享五个在公众号和独立专栏里都屡试不爽的中文排版细节。",
                "author": "安影",
                "collection": "方法与工具",
                "tags": ["排版", "写作技巧"],
                "coverUrl": "",
                "coverPreset": 1,
                "theme": "ink-serif",
                "status": "published",
                "isOriginal": True,
                "pinned": False,
                "allowComments": True,
                "views": 86,
                "likes": 15,
                "comments": [],
                "createdAt": t3,
                "updatedAt": t3,
                "publishedAt": t3,
                "contentHtml": (
                    "<p>很多人以为排版就是堆砌花哨的模板和动图，其实恰恰相反——<strong>真正高级的中文排版，是让格式退居幕后，让文字自然呼吸。</strong></p>"
                    '<div class="wx-section-badge">01 · 控制每段长度，手机屏幕不超过 4 行</div>'
                    "<p>在手机上阅读时，一段超过 150 字的文字会变成密不透风的「文字墙」。每表达完一个小意思就果断分段，段与段之间留出舒适间距，读起来会轻松得多。</p>"
                    '<div class="wx-section-badge">02 · 善用二级标题建立阅读节奏</div>'
                    "<p>长文每隔 400 到 600 字设置一个清晰的小标题，不仅能帮读者快速扫读，右侧也会自动生成文章目录，方便回顾与跳转。</p>"
                    "<blockquote><p>排版不是装饰，而是作者替读者提前做好的视觉导航。</p></blockquote>"
                    '<div class="wx-section-badge">03 · 中英文之间留一个空格</div>'
                    "<p>像「使用 GitHub 与 Vercel 部署」这样在中英文与数字之间保留空格，视觉上会立刻精致很多。在创作后台点击工具栏里的「一键排版」，系统会自动帮你处理这些细节。</p>"
                ),
            },
        ],
    }


def load_store():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if not STORE_FILE.exists():
        data = initial_store()
        save_store(data)
        return data
    with STORE_FILE.open("r", encoding="utf-8") as f:
        return json.load(f)


def save_store(data):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = STORE_FILE.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    tmp.replace(STORE_FILE)


class InkPressHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print(f"[{self.log_date_time_string()}] {fmt % args}")

    def send_json(self, code, payload):
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)

        if path == "/api/settings":
            store = load_store()
            return self.send_json(
                200,
                {
                    "storageMode": "local-file",
                    "authRequired": False,
                    "authenticated": True,
                    "blobEnabled": False,
                    "settings": store["settings"],
                },
            )

        if path == "/api/auth":
            return self.send_json(200, {"authRequired": False, "authenticated": True})

        if path == "/api/articles":
            store = load_store()
            art_id = (qs.get("id") or [""])[0]
            scope = (qs.get("scope") or ["published"])[0]
            if art_id:
                found = next((a for a in store["articles"] if a["id"] == art_id), None)
                if not found:
                    return self.send_json(404, {"error": "文章不存在"})
                return self.send_json(200, {"article": found})
            items = [a for a in store["articles"] if scope == "all" or a.get("status") == "published"]
            items.sort(
                key=lambda a: (bool(a.get("pinned")), a.get("publishedAt") or a.get("updatedAt") or ""),
                reverse=True,
            )
            return self.send_json(200, {"articles": items})

        # 路由重写（与 vercel.json 一致）
        if path == "/" or path == "":
            target = ROOT / "index.html"
        elif path == "/studio":
            target = ROOT / "studio.html"
        elif path == "/article" or path.startswith("/p/"):
            target = ROOT / "article.html"
        else:
            rel = path.lstrip("/")
            target = (ROOT / rel).resolve()
            if not str(target).startswith(str(ROOT)):
                self.send_error(403)
                return

        if not target.exists() or not target.is_file():
            self.send_error(404)
            return

        ctype, _ = mimetypes.guess_type(str(target))
        if target.suffix == ".js":
            ctype = "application/javascript; charset=utf-8"
        elif target.suffix == ".css":
            ctype = "text/css; charset=utf-8"
        elif target.suffix == ".html":
            ctype = "text/html; charset=utf-8"

        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path
        body = self.read_json()

        if path == "/api/auth":
            return self.send_json(200, {"ok": True})

        if path == "/api/settings":
            store = load_store()
            store["settings"].update(body.get("settings") or {})
            save_store(store)
            return self.send_json(200, {"ok": True, "settings": store["settings"]})

        if path == "/api/articles":
            store = load_store()
            inp = body.get("article") or {}
            now = now_iso()
            art_id = inp.get("id") or f"post-{int(time.time())}-{secrets.token_hex(2)}"
            idx = next((i for i, a in enumerate(store["articles"]) if a["id"] == art_id), -1)
            existing = store["articles"][idx] if idx >= 0 else {}
            status = "published" if inp.get("status") == "published" else "draft"
            merged = {
                "views": 0,
                "likes": 0,
                "comments": [],
                "createdAt": existing.get("createdAt") or now,
                **existing,
                **inp,
                "id": art_id,
                "status": status,
                "updatedAt": now,
            }
            if status == "published" and not merged.get("publishedAt"):
                merged["publishedAt"] = now
            if idx >= 0:
                store["articles"][idx] = merged
            else:
                store["articles"].insert(0, merged)
            save_store(store)
            return self.send_json(200, {"ok": True, "article": merged})

        if path == "/api/interact":
            store = load_store()
            art_id = body.get("articleId")
            action = body.get("action")
            art = next((a for a in store["articles"] if a["id"] == art_id), None)
            if not art:
                return self.send_json(404, {"error": "文章不存在"})
            if action == "view":
                art["views"] = int(art.get("views", 0)) + 1
            elif action == "like":
                delta = -1 if int(body.get("delta", 1)) < 0 else 1
                art["likes"] = max(0, int(art.get("likes", 0)) + delta)
            elif action == "comment":
                art.setdefault("comments", []).insert(
                    0,
                    {
                        "id": f"c-{int(time.time())}-{secrets.token_hex(2)}",
                        "author": str(body.get("author") or "热心读者")[:24],
                        "content": str(body.get("content") or "")[:500],
                        "createdAt": now_iso(),
                        "pinned": False,
                    },
                )
            elif action == "delete_comment":
                cid = body.get("commentId")
                art["comments"] = [c for c in art.get("comments", []) if c["id"] != cid]
            elif action == "pin_comment":
                cid = body.get("commentId")
                for c in art.get("comments", []):
                    if c["id"] == cid:
                        c["pinned"] = not c.get("pinned", False)
            save_store(store)
            return self.send_json(
                200,
                {"ok": True, "views": art["views"], "likes": art["likes"], "comments": art.get("comments", [])},
            )

        self.send_json(404, {"error": "Not found"})

    def do_DELETE(self):
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)
        if parsed.path == "/api/articles":
            art_id = (qs.get("id") or [""])[0]
            store = load_store()
            store["articles"] = [a for a in store["articles"] if a["id"] != art_id]
            save_store(store)
            return self.send_json(200, {"ok": True})
        self.send_json(404, {"error": "Not found"})


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), InkPressHandler)
    print(f"InkPress 本地服务器已启动: http://127.0.0.1:{PORT}")
    print(f"  专栏首页: http://127.0.0.1:{PORT}/")
    print(f"  创作后台: http://127.0.0.1:{PORT}/studio")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n服务器已停止。")
