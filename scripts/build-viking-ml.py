#!/usr/bin/env python3
"""Three Viking Data Platform ML diagrams: SVG plus a widescreen PPTX."""

from pathlib import Path
from xml.sax.saxutils import escape

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Pt

W, H = 1920, 1080
EMU = 6350  # 1920px -> 13.333in, 1080px -> 7.5in
FONT = "Microsoft YaHei"
OUT = Path("docs/viking-ml")

STAGES = [
    ("S1", "Lead acquisition", "0A2240"),
    ("S2", "Engagement", "12304F"),
    ("S3", "Qualification", "1B3A5C"),
    ("S4", "Quotation", "2A4C70"),
    ("S5", "Booking & payment", "37587C"),
    ("S6", "Fulfilment & travel", "4E6F90"),
    ("S7", "Cancellation & churn", "6B89A8"),
]

INK = "0A2240"
MUTED = "5C6B7A"
LINE = "D5DDE6"
PAPER = "F4F6F8"
WHITE = "FFFFFF"
GOLD = "C6A15B"
ALERT = "8C3A32"
AMBER = "8A5A12"
WASH = "E7EEF5"


def rgb(hex_color):
    h = hex_color.lstrip("#")
    return RGBColor(int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def set_run(run, text, size, color, bold=False):
    run.text = text
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = rgb(color)
    run.font.name = FONT
    rpr = run._r.get_or_add_rPr()
    for tag in ("a:latin", "a:ea", "a:cs"):
        el = rpr.find(qn(tag))
        if el is None:
            el = rpr.makeelement(qn(tag), {})
            rpr.append(el)
        el.set("typeface", FONT)


class Slide:
    def __init__(self, title_file):
        self.file = title_file
        self.ops = []

    def rect(self, x, y, w, h, fill, stroke=None, sw=1, rx=0):
        self.ops.append(("rect", x, y, w, h, fill, stroke, sw, rx))

    def text(self, s, x, y, w, h, size, color=INK, bold=False, align="left", valign="middle"):
        self.ops.append(("text", s, x, y, w, h, size, color, bold, align, valign))

    def line(self, x1, y1, x2, y2, color, sw=1.25):
        self.ops.append(("line", x1, y1, x2, y2, color, sw))

    def svg(self):
        parts = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" role="img">',
            f'<rect width="{W}" height="{H}" fill="#{PAPER}"/>',
            f'<style>text {{ font-family: "{FONT}", "PingFang SC", "Noto Sans SC", "WenQuanYi Micro Hei", sans-serif; }}</style>',
        ]
        anchor = {"left": "start", "middle": "middle", "right": "end"}
        for op in self.ops:
            if op[0] == "rect":
                _, x, y, w, h, fill, stroke, sw, rx = op
                stroke_attr = f' stroke="#{stroke}" stroke-width="{sw}"' if stroke else ""
                parts.append(
                    f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="#{fill}"{stroke_attr}/>'
                )
            elif op[0] == "line":
                _, x1, y1, x2, y2, color, sw = op
                parts.append(
                    f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="#{color}" stroke-width="{sw}"/>'
                )
            else:
                _, s, x, y, w, h, size, color, bold, align, valign = op
                weight = ' font-weight="700"' if bold else ""
                if align == "left":
                    tx = x
                elif align == "right":
                    tx = x + w
                else:
                    tx = x + w / 2
                if valign == "middle":
                    ty = y + h / 2
                    base = ' dominant-baseline="middle"'
                elif valign == "bottom":
                    ty = y + h - 2
                    base = ' dominant-baseline="auto"'
                else:
                    ty = y + size
                    base = ' dominant-baseline="auto"'
                lines = str(s).split("\n")
                if len(lines) == 1:
                    parts.append(
                        f'<text x="{tx}" y="{ty}" fill="#{color}" font-size="{size}" text-anchor="{anchor[align]}"{base}{weight}>{escape(lines[0])}</text>'
                    )
                else:
                    leading = size + 4
                    if valign == "middle":
                        start = y + h / 2 - leading * (len(lines) - 1) / 2
                    else:
                        start = y + size
                    bits = []
                    for i, line in enumerate(lines):
                        dy = 0 if i == 0 else leading
                        bits.append(f'<tspan x="{tx}" dy="{dy}">{escape(line)}</tspan>')
                    parts.append(
                        f'<text x="{tx}" y="{start}" fill="#{color}" font-size="{size}" text-anchor="{anchor[align]}"{weight}>{"".join(bits)}</text>'
                    )
        parts.append("</svg>")
        return "\n".join(parts)

    def paint(self, ppt_slide):
        for op in self.ops:
            if op[0] == "rect":
                _, x, y, w, h, fill, stroke, sw, rx = op
                shape = ppt_slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE if rx else MSO_SHAPE.RECTANGLE, Emu(x * EMU), Emu(y * EMU), Emu(w * EMU), Emu(h * EMU))
                shape.fill.solid()
                shape.fill.fore_color.rgb = rgb(fill)
                if stroke:
                    shape.line.color.rgb = rgb(stroke)
                    shape.line.width = Pt(sw * 0.75)
                else:
                    shape.line.fill.background()
                if rx:
                    shape.adjustments[0] = min(0.5, rx / max(w, h) * 2)
            elif op[0] == "line":
                _, x1, y1, x2, y2, color, sw = op
                shape = ppt_slide.shapes.add_connector(1, Emu(x1 * EMU), Emu(y1 * EMU), Emu(x2 * EMU), Emu(y2 * EMU))
                shape.line.color.rgb = rgb(color)
                shape.line.width = Pt(sw * 0.75)
            else:
                _, s, x, y, w, h, size, color, bold, align, valign = op
                box = ppt_slide.shapes.add_textbox(Emu(x * EMU), Emu(y * EMU), Emu(max(w, 4) * EMU), Emu(max(h, 4) * EMU))
                tf = box.text_frame
                tf.word_wrap = True
                tf.auto_size = None
                tf.margin_left = Emu(0)
                tf.margin_right = Emu(0)
                tf.margin_top = Emu(0)
                tf.margin_bottom = Emu(0)
                tf.vertical_anchor = {"middle": MSO_ANCHOR.MIDDLE, "top": MSO_ANCHOR.TOP, "bottom": MSO_ANCHOR.BOTTOM}[valign]
                align_enum = {"left": PP_ALIGN.LEFT, "middle": PP_ALIGN.CENTER, "right": PP_ALIGN.RIGHT}[align]
                lines = str(s).split("\n")
                for i, line in enumerate(lines):
                    p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
                    p.alignment = align_enum
                    p.space_before = Pt(0)
                    p.space_after = Pt(0)
                    set_run(p.add_run(), line, size * 0.75, color, bold)


def chrome(slide, kicker, title, subtitle, page):
    slide.rect(0, 0, W, 6, GOLD)
    slide.text(kicker, 40, 18, 1400, 20, 13, MUTED, bold=True, valign="middle")
    slide.text(page, 1500, 18, 380, 20, 13, MUTED, align="right")
    slide.text(title, 40, 42, 1840, 40, 30, INK, bold=True, valign="middle")
    slide.text(subtitle, 40, 84, 1840, 44, 15, MUTED, valign="top")


def stage_bar(slide, y=136, h=78):
    slide.text("SEVEN SALES STAGES  ·  11 TOUCHPOINTS  ·  78 TOUCHPOINT EVENTS (53 DEVELOPED)", 40, y - 22, 1600, 18, 12, MUTED, bold=True)
    gap = 8
    x0 = 40
    bw = (W - 80 - gap * 6) / 7
    for i, (code, name, fill) in enumerate(STAGES):
        x = x0 + i * (bw + gap)
        slide.rect(x, y, bw, h, fill)
        slide.text(code, x + 12, y + 8, bw - 20, 28, 18, WHITE, bold=True, valign="middle")
        label = name.replace(" & ", " &\n") if "&" in name or i == 6 else name
        if i == 6:
            label = "Cancellation\n& churn"
        slide.text(label, x + 12, y + 36, bw - 20, 36, 12, WHITE, valign="middle")


def footer(slide, note):
    slide.text(note, 40, 1044, 1840, 24, 12, MUTED, valign="middle")


def card_title(slide, x, y, w, title):
    slide.text(title, x, y, w, 26, 16, INK, bold=True, valign="middle")


def slide_one():
    s = Slide("01-oneid-crm.svg")
    chrome(
        s,
        "VIKING DATA PLATFORM  ·  ONEID",
        "一个人一个 VikingID，梯度提升分成 8 类，再交给营销打电话",
        "电话、UnionID、企微外部 ID、护照、设备，每天合并成一个 VikingID。梯度提升用阶段、沉默天数、是否复购家庭、尾款、行前材料，把这个人分进 8 个叶。叶会随每天重算移动。叶再归到三类标签：个人/身份、运营、营销 Lead。",
        "01  /  03",
    )
    stage_bar(s)
    # columns
    y, h = 232, 796
    s.rect(40, y, 392, h, WHITE, LINE, 1, 8)
    s.rect(448, y, 1064, h, WHITE, LINE, 1, 8)
    s.rect(1528, y, 352, h, WHITE, LINE, 1, 8)

    s.text("梯度提升 · 8 个动态叶", 56, y + 12, 360, 26, 16, INK, bold=True)
    s.text("多棵浅树一起投票。下面是今天的叶，不是写死的名单。", 56, y + 40, 360, 36, 13, MUTED, valign="top")

    groups = [
        ("个人 / 身份", "0A2240", [("1", "复购家庭", "同一家庭编号至少两人，且有过出航"), ("2", "首航客人", "第一次进入旅程，还没有家庭同行")]),
        ("运营", "1B3A5C", [("3", "履约在途", "已付款，出发前材料或行中服务"), ("4", "付款风险", "已订舱，订金或尾款未齐"), ("5", "服务异常", "投诉、未接、满意度低")]),
        ("营销 Lead", "37587C", [("6", "高意向", "报价已看、窗口内可能成交"), ("7", "沉默超过 30 天", "空窗，不等于丢失"), ("8", "取消挽回", "S7，舱位已释放")]),
    ]
    gy = y + 84
    for name, color, leaves in groups:
        s.rect(56, gy, 8, 22, color)
        s.text(name, 72, gy, 300, 22, 14, color, bold=True)
        gy += 28
        for num, leaf, desc in leaves:
            s.rect(56, gy, 344, 46, WASH, rx=4)
            s.rect(56, gy, 4, 46, color)
            s.text(num, 70, gy, 22, 46, 14, color, bold=True)
            s.text(leaf, 96, gy + 4, 290, 20, 14, INK, bold=True, valign="middle")
            s.text(desc, 96, gy + 22, 290, 20, 12, MUTED, valign="middle")
            gy += 52
        gy += 6

    s.text("今天要打的人", 464, y + 12, 400, 26, 16, INK, bold=True)
    s.text("警示写在这一行上。坐席按行联系，不按平均数。", 860, y + 14, 630, 22, 13, MUTED, align="right")

    cols = [150, 168, 150, 210, 270, 84]
    headers = ["VikingID", "阶段", "标签", "最近接触", "警示", "坐席"]
    tx, ty = 464, y + 48
    s.rect(tx, ty, sum(cols), 36, INK)
    x = tx
    for header, w in zip(headers, cols):
        s.text(header, x + 8, ty, w - 12, 36, 13, WHITE, bold=True)
        x += w
    rows = [
        ("V-10482", "S4  Quotation", "6  高意向", "报价已读  2 天", "报价 48 小时后失效", "坐席 12", ALERT),
        ("V-22811", "S2  Engagement", "7  沉默 30 天", "未接  31 天", "空窗超过 30 天", "坐席 07", ALERT),
        ("V-08873", "S5  Booking", "4  付款风险", "订金已付", "尾款未付", "坐席 03", AMBER),
        ("V-44190", "S7  Churn", "8  取消挽回", "取消  12 天", "舱位已释放", "坐席 12", ALERT),
        ("V-19004", "S6  Fulfilment", "3  履约在途", "9 天后出发", "护照页未回传", "坐席 03", AMBER),
        ("V-05521", "S3  Qualification", "2  首航客人", "昨天完成资格", "还没有报价", "坐席 07", "1B3A5C"),
        ("V-07730", "S1  Lead", "1  复购家庭", "今天网站留资", "老客人问新航线", "坐席 15", "0A2240"),
    ]
    rh = 78
    for i, row in enumerate(rows):
        ry = ty + 36 + i * rh
        fill = "FBF8F4" if row[5] == "坐席 12" and i == 0 else (WHITE if i % 2 == 0 else "F7F9FB")
        if row[6] == ALERT:
            fill = "FBF4F2"
        elif row[6] == AMBER:
            fill = "FBF7EF"
        s.rect(tx, ry, sum(cols), rh, fill)
        s.line(tx, ry + rh, tx + sum(cols), ry + rh, LINE, 1)
        s.rect(tx, ry, 4, rh, row[6])
        x = tx
        for j, (cell, w) in enumerate(zip(row[:6], cols)):
            weight = j in (0, 4)
            color = row[6] if j == 4 else INK
            s.text(cell, x + 8, ry, w - 12, rh, 14 if j != 4 else 14, color, bold=weight)
            x += w

    s.text("行上的警示", 1544, y + 12, 320, 26, 16, INK, bold=True)
    alerts = [
        (ALERT, "空窗超过 30 天", "转化前的沉默不等于丢失。先于新线索回拨。"),
        (ALERT, "报价即将失效", "S4。48 小时内没有下一通，倾向分会掉。"),
        (AMBER, "尾款未付", "S5。订金在，舱位还不稳。"),
        (AMBER, "行前材料缺", "S6。出发日前仍缺护照页。"),
        ("0A2240", "复购问新航线", "不要当成全新线索。沿用家庭和等级。"),
    ]
    ay = y + 52
    for color, title, body in alerts:
        s.rect(1544, ay, 320, 92, PAPER, rx=6)
        s.rect(1544, ay, 4, 92, color)
        s.text(title, 1560, ay + 8, 292, 24, 14, color, bold=True)
        s.text(body, 1560, ay + 34, 292, 50, 13, INK, valign="top")
        ay += 104
    s.text("标签变了，这一行的警示跟着变。不另建一张客人主表。", 1544, ay + 8, 320, 64, 13, MUTED, valign="top")
    footer(s, "示例行，不是在册客人。身份：dim_vikingid_mapping，每天全量合并。行为：fact_customer_journey，一次动作一行。")
    return s


def slide_two():
    s = Slide("02-ncr-models.svg")
    chrome(
        s,
        "VIKING DATA PLATFORM  ·  NCR / AI",
        "四个模型各交一份分，落点是客户集，不是另一张报表",
        "同一 VikingID 上并行四条：XGBoost 看会不会订，贝叶斯看下一通该不该打，分类聚类给出第 1 张图的 8 个叶，回归解释这位客人的 NCR。分数进结果集。结果集按规则落进客户集，呼叫中心只领客户集。",
        "02  /  03",
    )
    stage_bar(s, y=132, h=64)
    models = [
        ("XGBoost", "转化倾向", "窗口内会不会订成", "输出 0–1 的分数，并给出抬高分数的两三个原因。对应「先打哪条线索」。", "例  V-10482   0.81", "原因：报价已读、两通有效通话"),
        ("贝叶斯", "下一通的后验", "打了会不会有回应", "用最近一次接触更新接通和成交的概率。太疏会忘，太密会烦。", "例  V-22811   0.18", "31 天没有接通，后验已经很低"),
        ("分类聚类", "8 个动态叶", "今天这个人是谁", "和第一张是同一套叶。聚类不合并身份，只决定标签。叶每天重算。", "例  V-07730   叶 1", "复购家庭，新询价不另开一人"),
        ("回归", "NCR / 每位客人", "这位客人值多少", "报表层已有 rep_ncr_by_pax。回归把 NCR 拆回航次、舱和历史，不新造口径。", "例  V-08873   高 NCR", "尾款未付，所以还不能算稳住"),
    ]
    gap = 14
    mw = (W - 80 - gap * 3) / 4
    my = 214
    for i, (name, job, question, body, ex, why) in enumerate(models):
        x = 40 + i * (mw + gap)
        s.rect(x, my, mw, 214, WHITE, LINE, 1, 8)
        s.rect(x, my, mw, 6, STAGES[i + 1][2])
        s.text(name, x + 14, my + 14, mw - 28, 26, 16, INK, bold=True)
        s.text(job, x + 14, my + 40, mw - 28, 22, 14, "1B3A5C", bold=True)
        s.text(question, x + 14, my + 62, mw - 28, 20, 13, MUTED)
        s.text(body, x + 14, my + 88, mw - 28, 64, 13, INK, valign="top")
        s.text(ex, x + 14, my + 158, mw - 28, 22, 13, INK, bold=True)
        s.text(why, x + 14, my + 180, mw - 28, 24, 12, MUTED)

    s.text("结果集  ·  一行一个人，一行一个模型", 40, 442, 900, 26, 16, INK, bold=True)
    s.text("落在右边的客户集之后，才进坐席名单", 1100, 442, 780, 26, 14, MUTED, align="right")
    cols = [150, 160, 120, 430, 280]
    headers = ["VikingID", "模型", "分数", "抬高或压低分数的原因", "落在"]
    tx, ty = 40, 474
    table_w = 1288
    # recompute cols to table_w
    cols = [140, 150, 110, 520, 368]
    s.rect(tx, ty, table_w, 32, INK)
    x = tx
    for header, w in zip(headers, cols):
        s.text(header, x + 8, ty, w - 12, 32, 13, WHITE, bold=True)
        x += w
    result_rows = [
        ("V-10482", "XGBoost", "0.81", "报价已读，两通有效通话", "今日必打", "0A2240"),
        ("V-22811", "贝叶斯", "0.18", "31 天未接通，再密打会更低", "沉默唤醒", ALERT),
        ("V-08873", "回归", "高 NCR", "舱位高，尾款仍开着", "高 NCR · 资深坐席", AMBER),
        ("V-44190", "XGBoost", "0.74 取消", "S7，取消后 12 天无新接触", "取消挽回", ALERT),
        ("V-19004", "聚类 叶 3", "—", "9 天后出发，护照页未回", "履约跟进", "1B3A5C"),
        ("V-05521", "贝叶斯", "0.46", "资格已过，还没有报价", "待报价", "37587C"),
        ("V-07730", "聚类 叶 1", "—", "家庭已有出航，今天新留资", "复购，不新建档", "0A2240"),
    ]
    rh = 58
    for i, row in enumerate(result_rows):
        ry = ty + 32 + i * rh
        fill = "FBF4F2" if row[5] == ALERT else ("FBF7EF" if row[5] == AMBER else (WHITE if i % 2 == 0 else "F7F9FB"))
        s.rect(tx, ry, table_w, rh, fill)
        s.line(tx, ry + rh, tx + table_w, ry + rh, LINE, 1)
        s.rect(tx, ry, 4, rh, row[5])
        x = tx
        for j, (cell, w) in enumerate(zip(row[:5], cols)):
            color = row[5] if j == 4 else INK
            s.text(cell, x + 8, ry, w - 12, rh, 14, color, bold=(j in (0, 4)))
            x += w

    s.rect(1348, 474, 532, 438, WHITE, LINE, 1, 8)
    s.text("客户集", 1368, 488, 492, 26, 16, INK, bold=True)
    s.text("坐席不看模型名，只看自己领到的集。", 1368, 516, 492, 22, 13, MUTED)
    sets = [
        ("0A2240", "今日必打", "倾向分高，且停在 S3 或 S4"),
        (ALERT, "沉默唤醒", "空窗 ≥ 30 天，后验已低"),
        (AMBER, "高 NCR · 资深坐席", "回归把高客单和未付尾款分开"),
        (ALERT, "取消挽回", "S7，舱位释放后的固定天数"),
        ("1B3A5C", "履约跟进", "叶 3，材料或行中服务"),
        ("37587C", "待报价", "资格已过，报价还没有发出"),
        ("0A2240", "复购，不新建档", "叶 1。沿用原来的 VikingID"),
    ]
    sy = 548
    for color, name, rule in sets:
        s.rect(1368, sy, 492, 48, PAPER, rx=4)
        s.rect(1368, sy, 4, 48, color)
        s.text(name, 1384, sy + 4, 468, 22, 14, color, bold=True)
        s.text(rule, 1384, sy + 24, 468, 20, 12, MUTED)
        sy += 52
    footer(s, "示例分数。NCR 用报表层 rep_ncr_by_pax 的口径，回归不另起定义。Track C 的模型计划是十周，这些分数还不是已上线的生产分。")
    return s


def slide_three():
    s = Slide("03-score-to-call.svg")
    chrome(
        s,
        "VIKING DATA PLATFORM  ·  TRACK C",
        "分数进坐席的一天，不进另一张报表",
        "第一张解决「这个人是谁」。第二张解决「模型把这个人放进哪个集」。这一张是呼叫中心怎么用：先打谁、好坐席在做什么、隔多久打一通、一个人一天分到几条新线索和几条老线索。",
        "03  /  03",
    )
    stage_bar(s, y=132, h=58)
    questions = [
        (
            "C1",
            "先打哪条线索",
            "XGBoost",
            "每个 Lead 一个窗口内成交概率，并写出抬分的原因。没有原因的分数不进名单。",
            "坐席打开的是排好的名单\n不是一个 0.81 的黑盒",
        ),
        (
            "C2",
            "好坐席多做了什么",
            "同一批线索里比",
            "先按线索质量分组，再在组内排坐席。抽出他们的节奏、渠道和时间，写成可以照做的步骤，同时写明不要做的事。",
            "一份步骤，加一份不要做的清单\n不按原始成交数给坐席排名",
        ),
        (
            "C3",
            "隔多久打一通",
            "贝叶斯 · 订舱前回看",
            "以订舱当天为锚，往前看 1 到 60 天。太疏的一侧是被忘掉，太密的一侧是被打烦。按阶段给一个区间。",
            "每个阶段一个接触区间\n超过区间上沿，亮沉默警示",
        ),
        (
            "C4",
            "一天几条新、几条老",
            "回归 · 每分钟的边际",
            "一天的产能按有效接触计。每类线索用模型估价。在接通率地板之上，按每分钟的边际价值分配。",
            "每位坐席当天：新线索条数、库内线索条数\n以及预期成交，不是人头",
        ),
    ]
    y = 208
    rh = 168
    for i, (code, question, method, body, output) in enumerate(questions):
        fill = STAGES[i][2]
        s.rect(40, y, 1840, rh - 12, WHITE, LINE, 1, 8)
        s.rect(40, y, 8, rh - 12, fill)
        s.text(code, 64, y + 16, 80, 28, 18, fill, bold=True)
        s.text(question, 150, y + 16, 520, 28, 20, INK, bold=True)
        s.rect(150, y + 52, 150, 26, WASH, rx=4)
        s.text(method, 150, y + 52, 150, 26, 12, "1B3A5C", bold=True, align="middle")
        s.text(body, 64, y + 88, 1120, 60, 15, INK, valign="top")
        s.rect(1224, y + 18, 632, rh - 48, PAPER, rx=6)
        s.text("交出去的东西", 1244, y + 28, 592, 22, 12, MUTED, bold=True)
        s.text(output, 1244, y + 52, 592, 80, 16, INK, bold=True, valign="top")
        y += rh
    s.rect(40, 892, 1840, 136, INK, rx=8)
    steps = [
        ("1", "OneID", "合成一个人"),
        ("2", "8 个叶", "身份 / 运营 / Lead"),
        ("3", "四个模型", "分和原因"),
        ("4", "客户集", "今日必打、沉默、挽回"),
        ("5", "当天名单", "坐席只看这一列"),
    ]
    for i, (n, a, b) in enumerate(steps):
        x = 64 + i * 360
        s.text(n, x, 908, 36, 36, 18, GOLD, bold=True)
        s.text(a, x + 40, 906, 280, 28, 16, WHITE, bold=True)
        s.text(b, x + 40, 934, 280, 24, 13, "C5D4E4")
        if i < 4:
            s.text("→", x + 300, 916, 40, 28, 18, GOLD, align="middle")
    footer(s, "来源是这套平台上的 Track C：线索倾向、坐席步骤、接触间隔、产能分配。图中的人数和分数仍是示例。比较坐席时要先按线索质量分组，否则排名会吵，步骤也会错。")
    return s


def write_pptx(slides):
    prs = Presentation()
    prs.slide_width = Emu(W * EMU)
    prs.slide_height = Emu(H * EMU)
    prs.core_properties.title = "Viking Data Platform · 三张机器学习图"
    prs.core_properties.subject = "OneID 打标、NCR/AI 结果集、分数到通话"
    blank = prs.slide_layouts[6]
    for slide in slides:
        paint = prs.slides.add_slide(blank)
        # background
        bg = paint.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, prs.slide_height)
        bg.fill.solid()
        bg.fill.fore_color.rgb = rgb(PAPER)
        bg.line.fill.background()
        slide.paint(paint)
    path = OUT / "viking-ml-three-diagrams.pptx"
    prs.save(path)
    return path


def write_html():
    html = """<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Viking Data Platform · 三张机器学习图</title>
  <style>
    :root { color-scheme: light; }
    body { margin: 0; background: #f4f6f8; color: #0a2240; font: 16px/1.5 "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif; }
    header { padding: 28px 32px 8px; max-width: 1100px; margin: 0 auto; }
    h1 { margin: 0 0 8px; font-size: 28px; }
    p { margin: 0 0 10px; color: #5c6b7a; }
    .bar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-top: 14px; }
    a.dl { display: inline-block; background: #0a2240; color: #fff; text-decoration: none; padding: 10px 16px; border-radius: 4px; }
    a.dl:hover { background: #12304f; }
    main { max-width: 1100px; margin: 0 auto; padding: 8px 32px 48px; }
    figure { margin: 22px 0; background: #fff; border: 1px solid #d5dde6; }
    figcaption { padding: 10px 14px; color: #5c6b7a; font-size: 14px; }
    img { display: block; width: 100%; height: auto; }
  </style>
</head>
<body>
  <header>
    <h1>Viking Data Platform 上可以做的三张机器学习图</h1>
    <p>对照呼叫中心用例。第一张是 OneID 打成 8 类之后的个人工作台。第二张是 XGBoost、贝叶斯、分类聚类、回归交回的结果集和客户集。第三张是这些集怎么变成坐席当天的电话。图里的人和分数是示例。</p>
    <div class="bar">
      <a class="dl" href="viking-ml-three-diagrams.pptx" download>下载 PPT</a>
      <a href="01-oneid-crm.svg">第 1 张 SVG</a>
      <a href="02-ncr-models.svg">第 2 张 SVG</a>
      <a href="03-score-to-call.svg">第 3 张 SVG</a>
    </div>
  </header>
  <main>
    <figure>
      <img src="01-oneid-crm.svg" alt="OneID 八类标签和带警示的客人明细" />
      <figcaption>1 · 一个人一个 VikingID。梯度提升分成 8 个叶，归到个人/身份、运营、营销 Lead。中间是当天要联系的人。</figcaption>
    </figure>
    <figure>
      <img src="02-ncr-models.svg" alt="四个模型返回结果集和客户集" />
      <figcaption>2 · NCR / AI。四个模型各给一行结果。人落进今日必打、沉默唤醒、高 NCR、取消挽回这些客户集。</figcaption>
    </figure>
    <figure>
      <img src="03-score-to-call.svg" alt="分数进入坐席当天的名单" />
      <figcaption>3 · Track C。先打谁、好坐席的步骤、隔多久打、一天几条新线索和老线索。</figcaption>
    </figure>
  </main>
</body>
</html>
"""
    (OUT / "index.html").write_text(html, encoding="utf-8")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    slides = [slide_one(), slide_two(), slide_three()]
    for slide in slides:
        (OUT / slide.file).write_text(slide.svg(), encoding="utf-8")
        print("svg", slide.file)
    print(write_pptx(slides))
    write_html()


if __name__ == "__main__":
    main()
