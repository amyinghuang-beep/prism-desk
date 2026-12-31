#!/usr/bin/env python3
"""
InkPress 本地预览与开发服务器（零第三方依赖，直接用 macOS 自带 Python 3 启动）
提供静态资源 + 完整模拟 Vercel /api/* 接口，数据保存在 .local-data/store.json。
"""

import base64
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
    "siteName": "三棱镜",
    "authorName": "ANYING",
    "bio": "认知公式化，决策诗歌化，执行格式化。",
    "avatarText": "△",
    "avatarColor": "#7d5233",
    "avatarUrl": "",
    "defaultTheme": "warm-paper",
    "footerNote": "三棱镜 · 认知公式化 · 决策诗歌化 · 执行格式化",
    "collections": [],
}


def now_iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def default_notes():
    t0 = datetime.fromtimestamp(time.time() - 2700, tz=timezone.utc).isoformat().replace("+00:00", "Z")
    return [
        {
            "id": "note-welcome-1",
            "content": "四面体是决策的地方，三棱镜是把复杂世界拆开、看见所有光谱颜色的地方。日常零散的念头，先落在这里。",
            "tag": "闪念",
            "pinned": True,
            "createdAt": t0,
        }
    ]


def initial_store():
    t1 = datetime.fromtimestamp(time.time() - 3600 * 12, tz=timezone.utc).isoformat().replace("+00:00", "Z")
    t2 = datetime.fromtimestamp(time.time() - 3600 * 24, tz=timezone.utc).isoformat().replace("+00:00", "Z")
    t3 = datetime.fromtimestamp(time.time() - 3600 * 60, tz=timezone.utc).isoformat().replace("+00:00", "Z")
    t4 = datetime.fromtimestamp(time.time() - 3600 * 96, tz=timezone.utc).isoformat().replace("+00:00", "Z")
    return {
        "settings": dict(DEFAULT_SETTINGS),
        "notes": default_notes(),
        "articles": [
            {
                "id": "anying-manifesto",
                "title": "认知公式化，决策诗歌化，执行格式化",
                "summary": "把混沌的世界压缩成可计算的公式，把关键的选择写进克制的诗行，再把日常的行动落入稳定的格式。这是三棱镜的写作坐标系。",
                "author": "ANYING",
                "collection": "认知公式化",
                "tags": ["认知公式化", "决策诗歌化", "执行格式化"],
                "coverUrl": "",
                "coverPreset": 0,
                "theme": "warm-paper",
                "status": "published",
                "isOriginal": True,
                "pinned": True,
                "allowComments": True,
                "views": 128,
                "likes": 24,
                "comments": [],
                "createdAt": t2,
                "updatedAt": t1,
                "publishedAt": t2,
                "contentHtml": (
                    "<p>大多数人的内耗，源于三件事混在了一起：用情绪去理解世界，用焦虑去做选择，用临时起意去执行。</p>"
                    "<p><strong>三棱镜</strong> 像一座思想三棱镜，试图把这三层彻底分光拆开，让每一层都回到它最锋利的形态。</p>"
                    "<h2>一、认知公式化</h2>"
                    "<p>复杂现象之所以让人疲惫，是因为我们总在逐个记忆特例。当你把经验提炼为变量之间的关系，世界便从「叙事」变成「结构」。</p>"
                    '<div class="wx-formula-card"><div class="wx-formula-label">认知公式 · FORMULA</div>'
                    '<div class="wx-formula-expr">清醒度 = 有效结构 ÷ 情绪噪音</div></div>'
                    "<p>公式不是为了冷冰冰地简化人生，而是让你在信息过载时，一眼看清真正起作用的那个因子。</p>"
                    "<h2>二、决策诗歌化</h2>"
                    "<p>当所有数据都算完之后，真正重要的决定依然面对不确定性。此时需要的不再是冗长的利弊表，而是直指本心、删繁就简的审美与定力——像一首极短的诗，容不得一个多余的字。</p>"
                    '<div class="wx-poem-block"><p>凡事问归处，</p><p>不与噪音争；</p><p>该舍一念断，</p><p>既行步步生。</p></div>'
                    "<h2>三、执行格式化</h2>"
                    "<p>灵感昂贵，意志力脆弱，唯独「格式」可以穿越状态的高低起伏。把正确动作写成可重复触发的协议，执行就不再消耗心力。</p>"
                    '<div class="wx-protocol-card"><div class="wx-protocol-title">执行协议 · PROTOCOL</div>'
                    "<ol><li><strong>定界</strong>：明确每次行动的唯一目标与截止边界；</li>"
                    "<li><strong>成模</strong>：把高频动作沉淀为固定模板与检查清单；</li>"
                    "<li><strong>复盘</strong>：用客观记录替代事后自责，反哺下一条公式。</li></ol></div>"
                    "<hr /><p>在创作后台输入 <code>/</code>，你可以随时调用「认知公式卡」「决策诗节块」「执行协议卡」，把每一篇长文写得清晰、克制、长久耐读。</p>"
                ),
            },
            {
                "id": "poetry-of-decisions",
                "title": "为什么越重大的决定，越应该写得像一首短诗",
                "summary": "冗长的论证往往是在给犹豫寻找借口。真正成熟的决策原则，总是简短、有韵律、能在风雨来临时一秒想起。",
                "author": "ANYING",
                "collection": "决策诗歌化",
                "tags": ["决策诗歌化", "心法", "判断力"],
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
                    "<p>人在平静时能写出三千字的分析，但在真正面临取舍的那三秒钟，脑海里留得下来的，往往只有一句极短的话。</p>"
                    '<div class="wx-poem-block"><p>宁可慢半拍，不走回头路；</p><p>宁可少一件事，不失一颗心。</p></div>'
                    "<p>诗歌的本质是高密度的删减。把你的决策准则打磨到无法再删去任何一个词，它就不再只是想法，而成为关键时刻的直觉。</p>"
                ),
            },
            {
                "id": "format-of-execution",
                "title": "把日常动作格式化：告别靠情绪启动的低效循环",
                "summary": "不要等待「状态好了再开始」。给写作、复盘与深度工作建立固定格式，让启动成本降到接近于零。",
                "author": "ANYING",
                "collection": "执行格式化",
                "tags": ["执行格式化", "协议", "行动系统"],
                "coverUrl": "",
                "coverPreset": 3,
                "theme": "warm-paper",
                "status": "published",
                "isOriginal": True,
                "pinned": False,
                "allowComments": True,
                "views": 64,
                "likes": 11,
                "comments": [],
                "createdAt": t4,
                "updatedAt": t4,
                "publishedAt": t4,
                "contentHtml": (
                    "<p>执行失败，很少是因为不知道怎么做，而是每一次开始都要重新决定「从哪里下手」。</p>"
                    '<div class="wx-protocol-card"><div class="wx-protocol-title">每日写作启动格式 · SOP</div>'
                    "<ol><li>打开三棱镜创作后台，新建一篇草稿并先定好所属合集；</li>"
                    "<li>只写三行：一个核心公式、一句关键判断、三条可执行动作；</li>"
                    "<li>围绕这三行展开 800 字，完成后点击一键排版与发布。</li></ol></div>"
                    "<p>当格式足够清晰，行动就会变得像呼吸一样自然。</p>"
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

        if path == "/api/notes":
            store = load_store()
            notes = store.get("notes")
            if not isinstance(notes, list):
                notes = default_notes()
                store["notes"] = notes
                save_store(store)
            notes.sort(key=lambda n: (bool(n.get("pinned")), n.get("createdAt") or ""), reverse=True)
            return self.send_json(200, {"notes": notes})

        if path == "/api/boards":
            store = load_store()
            boards_data = store.get("boardsData")
            if not isinstance(boards_data, dict):
                boards_data = {"activeBoardId": "", "boards": [], "updatedAt": ""}
            return self.send_json(200, boards_data)

        if path == "/api/articles":
            store = load_store()
            art_id = (qs.get("id") or [""])[0]
            scope = (qs.get("scope") or ["published"])[0]
            if art_id:
                found = next((a for a in store["articles"] if a["id"] == art_id), None)
                if not found:
                    return self.send_json(404, {"error": "文章不存在"})
                return self.send_json(200, {"article": found})
            if scope == "trash":
                trash = store.get("trash", [])
                trash.sort(key=lambda a: a.get("deletedAt") or "", reverse=True)
                return self.send_json(200, {"articles": trash})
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
        elif path == "/notes":
            target = ROOT / "notes.html"
        elif path == "/board":
            target = ROOT / "board.html"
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

        if path == "/api/local-image":
            raw_path = str(body.get("path") or "").strip().strip('"').strip("'")
            if raw_path.startswith("file://"):
                raw_path = raw_path[7:]
            target = Path(raw_path).expanduser()
            if not target.exists() or not target.is_file():
                return self.send_json(404, {"error": "找不到该本地图片文件"})
            ctype, _ = mimetypes.guess_type(str(target))
            if not ctype or not ctype.startswith("image/"):
                return self.send_json(400, {"error": "该路径不是图片文件"})
            if target.stat().st_size > 15 * 1024 * 1024:
                return self.send_json(400, {"error": "图片超过 15MB"})
            b64 = base64.b64encode(target.read_bytes()).decode("ascii")
            return self.send_json(200, {"ok": True, "dataUrl": f"data:{ctype};base64,{b64}"})

        if path == "/api/notes":
            store = load_store()
            notes = store.setdefault("notes", default_notes())
            if body.get("action") == "sync_merge" and isinstance(body.get("notes"), list):
                existing_ids = {n["id"] for n in notes}
                existing_sigs = {f"{str(n.get('content') or '').strip()}::{str(n.get('tag') or '').strip()}" for n in notes}
                merged_count = 0
                for raw in body["notes"]:
                    if not isinstance(raw, dict):
                        continue
                    content = str(raw.get("content") or "").strip()[:1000]
                    if not content:
                        continue
                    nid = str(raw.get("id") or "").strip() or f"note-{int(time.time())}-{secrets.token_hex(2)}"
                    if nid == "note-welcome-1":
                        continue
                    tag = str(raw.get("tag") or "").strip()[:20]
                    sig = f"{content}::{tag}"
                    if nid in existing_ids or sig in existing_sigs:
                        continue
                    notes.insert(
                        0,
                        {
                            "id": nid,
                            "content": content,
                            "tag": tag,
                            "pinned": bool(raw.get("pinned", False)),
                            "createdAt": str(raw.get("createdAt") or now_iso()),
                        },
                    )
                    existing_ids.add(nid)
                    existing_sigs.add(sig)
                    merged_count += 1
                notes.sort(key=lambda n: (bool(n.get("pinned")), n.get("createdAt") or ""), reverse=True)
                save_store(store)
                return self.send_json(200, {"ok": True, "mergedCount": merged_count, "notes": notes})
            elif body.get("action") == "toggle_pin" and body.get("id"):
                for n in notes:
                    if n["id"] == body["id"]:
                        n["pinned"] = not n.get("pinned", False)
            elif body.get("id") and body.get("action") != "create":
                for n in notes:
                    if n["id"] == body["id"]:
                        if "content" in body:
                            n["content"] = str(body["content"]).strip()[:1000]
                        if "tag" in body:
                            n["tag"] = str(body["tag"]).strip()[:20]
            else:
                content = str(body.get("content") or "").strip()[:1000]
                if not content:
                    return self.send_json(400, {"error": "想法内容不能为空"})
                nid = str(body.get("id") or "").strip() or f"note-{int(time.time())}-{secrets.token_hex(2)}"
                if not any(n["id"] == nid for n in notes):
                    note = {
                        "id": nid,
                        "content": content,
                        "tag": str(body.get("tag") or "").strip()[:20],
                        "pinned": False,
                        "createdAt": str(body.get("createdAt") or now_iso()),
                    }
                    notes.insert(0, note)
            notes.sort(key=lambda n: (bool(n.get("pinned")), n.get("createdAt") or ""), reverse=True)
            save_store(store)
            return self.send_json(200, {"ok": True, "notes": notes})

        if path == "/api/auth":
            return self.send_json(200, {"ok": True})

        if path == "/api/settings":
            store = load_store()
            store["settings"].update(body.get("settings") or {})
            save_store(store)
            return self.send_json(200, {"ok": True, "settings": store["settings"]})

        if path == "/api/boards":
            store = load_store()
            boards_data = {
                "activeBoardId": str(body.get("activeBoardId") or ""),
                "boards": body.get("boards") if isinstance(body.get("boards"), list) else [],
                "updatedAt": now_iso(),
            }
            store["boardsData"] = boards_data
            save_store(store)
            return self.send_json(200, {"ok": True, **boards_data})

        if path == "/api/articles":
            store = load_store()
            if body.get("action") == "restore_trash":
                rid = body.get("id")
                trash = store.setdefault("trash", [])
                found = next((a for a in trash if a["id"] == rid), None)
                if not found:
                    return self.send_json(404, {"error": "回收站中找不到该文章"})
                store["trash"] = [a for a in trash if a["id"] != rid]
                prev_status = found.get("previousStatus", "draft")
                target_status = body.get("targetStatus") or ("archived" if prev_status == "archived" else "draft")
                restored = {k: v for k, v in found.items() if k not in ("deletedAt", "previousStatus")}
                restored["status"] = target_status
                restored["updatedAt"] = now_iso()
                store["articles"] = [a for a in store["articles"] if a["id"] != rid]
                store["articles"].insert(0, restored)
                save_store(store)
                return self.send_json(200, {"ok": True, "article": restored})

            inp = body.get("article") or {}
            now = now_iso()
            art_id = inp.get("id") or f"post-{int(time.time())}-{secrets.token_hex(2)}"
            idx = next((i for i, a in enumerate(store["articles"]) if a["id"] == art_id), -1)
            existing = store["articles"][idx] if idx >= 0 else {}
            raw_status = inp.get("status")
            status = "published" if raw_status == "published" else "archived" if raw_status == "archived" else "draft"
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
        if parsed.path == "/api/notes":
            note_id = (qs.get("id") or [""])[0]
            store = load_store()
            notes = [n for n in store.get("notes", []) if n["id"] != note_id]
            store["notes"] = notes
            save_store(store)
            return self.send_json(200, {"ok": True, "notes": notes})
        if parsed.path == "/api/articles":
            art_id = (qs.get("id") or [""])[0]
            permanent = (qs.get("permanent") or [""])[0] == "1"
            scope = (qs.get("scope") or [""])[0]
            empty_flag = (qs.get("empty") or [""])[0] == "1"
            store = load_store()
            trash = store.setdefault("trash", [])
            if scope == "trash" and empty_flag:
                store["trash"] = []
                save_store(store)
                return self.send_json(200, {"ok": True})
            if permanent:
                store["trash"] = [a for a in trash if a["id"] != art_id]
                save_store(store)
                return self.send_json(200, {"ok": True, "permanent": True})
            target = next((a for a in store["articles"] if a["id"] == art_id), None)
            trashed = None
            if target:
                trashed = {**target, "previousStatus": target.get("status", "draft"), "deletedAt": now_iso()}
                store["trash"] = [trashed] + [a for a in trash if a["id"] != art_id]
            store["articles"] = [a for a in store["articles"] if a["id"] != art_id]
            save_store(store)
            return self.send_json(200, {"ok": True, "trashed": trashed})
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
