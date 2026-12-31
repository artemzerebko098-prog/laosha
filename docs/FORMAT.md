# Laosha autopost queue input format

A batch is a JSON file: {"posts": [ ... ]}. Media files are referenced by plain filename.

Each post:
- id: string, unique, e.g. "2026-12-31-0900"
- date: "YYYY-MM-DD" (Moscow date)
- slot: "09:00" | "13:00" | "17:00" | "21:00" (Moscow time, UTC+3)
- kind: "text" | "photo" | "video" | "quiz"
- rubric, topic: strings (metadata for the log)
- hanzi, pinyin: optional strings (metadata)
- video_source: optional string (metadata)
- text: HTML string used for both channels (required except quiz). Telegram HTML subset: b, i, u, s, code, pre, a, blockquote.
- text_max: optional HTML override for MAX (required for quiz)
- media: filename for photo (jpg/png) or video (mp4)
- app_button: boolean. Telegram -> inline button «Открыть Лаошу» https://t.me/Laosha_cn_bot/app ; MAX -> open_app button «Открыть Лаошу» as in publish_max.py.
- button: optional {text, url} custom link button for both channels
- quiz: for kind quiz {question, options: [3-4 strings], correct: 0-based index, explanation}

Unknown extra fields are ignored.
