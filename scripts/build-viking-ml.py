#!/usr/bin/env python3
"""Three Viking Data Platform ML diagrams: SVG plus a widescreen PPTX."""

from pathlib import Path
from xml.sax.saxutils import escape

from docx import Document
from docx.oxml.ns import qn as docx_qn
from docx.shared import Pt, RGBColor as DocxRGB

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
GOLD = "C8A15A"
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


def stage_bar(slide, y=128, h=72):
    slide.text("SEVEN SALES STAGES   ·   11 TOUCHPOINTS   ·   78 TOUCHPOINT EVENTS (53 DEVELOPED)", 40, y - 20, 1700, 16, 12, MUTED, bold=True)
    gap = 8
    bw = (W - 80 - gap * 6) / 7
    for i, (code, name, fill) in enumerate(STAGES):
        x = 40 + i * (bw + gap)
        slide.rect(x, y, bw, h, fill)
        slide.text(code, x + 14, y + 8, bw - 24, 24, 16, GOLD, bold=True)
        label = "Cancellation\n& churn" if i == 6 else name.replace(" & ", " &\n")
        slide.text(label, x + 14, y + 34, bw - 24, 32, 12, WHITE)


def footer(slide, note):
    slide.text(note, 40, 1046, 1840, 22, 12, MUTED)


def slide_one():
    s = Slide("01-oneid-clean.svg")
    chrome(
        s,
        "VIKING DATA PLATFORM   ·   后台  ·  一个人，三类标签",
        "OneID 后台名单：先合成一个人，再写三类标签",
        "电话、UnionID、企微外部 ID、护照、设备收成一个 VikingID，再写个人/身份、运营、营销 Lead。这一行就是 CRM 要管的这个人。8 个叶在下一页。",
        "01  /  03",
    )
    y, bh = 132, 896
    s.rect(40, y, 456, bh, WHITE, LINE, 1, 8)
    s.rect(512, y, 980, bh, WHITE, LINE, 1, 8)
    s.rect(1508, y, 372, bh, WHITE, LINE, 1, 8)

    s.text("清洗四步", 56, y + 16, 420, 26, 16, INK, bold=True)
    steps = [
        ("1", "认人", "手机、UnionID、企微外部 ID、护照、设备，\n收成一个 VikingID。表是 dim_vikingid_mapping。"),
        ("2", "冲突", "两个 VikingID 抢同一个手机：留更早的那条，\n另一条并入。不留两个主人。"),
        ("3", "挂起", "只有设备号，没有手机也没有护照：先挂起。\n不因为一台设备新建第二个人。"),
        ("4", "每天重刷", "全量合并。冲突没写完的行，模型不读。\n不在这一页做梯度提升。"),
    ]
    sy = y + 54
    for num, title, body in steps:
        s.rect(56, sy, 424, 118, PAPER, rx=6)
        s.rect(56, sy, 4, 118, INK)
        s.text(num, 72, sy + 12, 28, 24, 16, GOLD, bold=True)
        s.text(title, 104, sy + 12, 360, 24, 16, INK, bold=True)
        s.text(body, 72, sy + 44, 392, 62, 14, INK, valign="top")
        sy += 130
    s.text("使用：数据组每天跑这一页。营销不打开它。", 56, sy + 8, 424, 44, 13, MUTED, valign="top")

    s.text("后台列表  ·  一行一个来源键", 528, y + 16, 620, 26, 16, INK, bold=True)
    s.text("已掩码", 1280, y + 18, 190, 22, 13, MUTED, align="right")
    cols = [88, 168, 118, 200, 168, 130, 76]
    headers = ["来源", "原值", "VikingID", "冲突", "清洗", "三类标签", "阶段"]
    tx, ty = 528, y + 52
    tw = sum(cols)
    s.rect(tx, ty, tw, 34, INK)
    x = tx
    for header, w in zip(headers, cols):
        s.text(header, x + 8, ty, w - 10, 34, 13, WHITE, bold=True)
        x += w
    rows = [
        ("手机", "138****6210", "V-10482", "无", "直接并入", "营销 Lead", "S4", "0A2240"),
        ("UnionID", "oAb***9k", "V-10482", "与手机同一人", "并入，不新建", "营销 Lead", "S4", "0A2240"),
        ("护照", "E****8821", "V-07730", "对上已有家庭", "归入原 ID", "个人 / 身份", "S1", "1B3A5C"),
        ("企微", "wm***31", "V-22811", "无护照", "先挂在手机上", "营销 Lead", "S2", "0A2240"),
        ("设备", "d8***c2", "V-19004", "同一人三台设备", "只留最近一台", "运营", "S6", "37587C"),
        ("手机", "186****0933", "—", "两个 ID 在抢", "挂起，不进模型", "—", "—", ALERT),
        ("企微", "wm***08", "V-44190", "取消后仍同一人", "不另开新人", "营销 Lead", "S7", "0A2240"),
    ]
    rh = 92
    for i, row in enumerate(rows):
        ry = ty + 34 + i * rh
        fill = "FBF4F2" if row[7] == ALERT else (WHITE if i % 2 == 0 else "F7F9FB")
        s.rect(tx, ry, tw, rh, fill)
        s.line(tx, ry + rh, tx + tw, ry + rh, LINE, 1)
        s.rect(tx, ry, 4, rh, row[7])
        x = tx
        for cell, w in zip(row[:7], cols):
            color = ALERT if row[7] == ALERT and cell in ("挂起，不进模型", "两个 ID 在抢") else INK
            s.text(cell, x + 8, ry, w - 12, rh, 14, color, bold=(cell.startswith("V-") or cell in ("营销 Lead", "个人 / 身份", "运营", "挂起，不进模型")))
            x += w

    s.text("三类标签写在行上", 1524, y + 16, 340, 26, 16, INK, bold=True)
    tags = [
        ("0A2240", "营销 Lead", "还在获客到报价，或沉默，或取消后要挽回。"),
        ("1B3A5C", "个人 / 身份", "已经能对上历史客人或家庭。不新建档。"),
        ("37587C", "运营", "已订、在付、在走、在投诉。\n交给履约，不交给拉新。"),
    ]
    ty2 = y + 56
    for color, name, body in tags:
        s.rect(1524, ty2, 340, 118, PAPER, rx=6)
        s.rect(1524, ty2, 4, 118, color)
        s.text(name, 1540, ty2 + 12, 308, 24, 15, color, bold=True)
        s.text(body, 1540, ty2 + 42, 308, 64, 14, INK, valign="top")
        ty2 += 132
    s.rect(1524, ty2 + 8, 340, 250, INK, rx=6)
    s.text("模型怎么用这一页", 1540, ty2 + 22, 308, 24, 14, GOLD, bold=True)
    s.text("训练行 = 状态为已合并的一行。\n\n特征先只有：身份键齐不齐、\n三类标签、当前阶段。\n\n挂起行不进样本。\n8 个叶不在这里算。", 1540, ty2 + 54, 308, 180, 14, WHITE, valign="top")
    footer(s, "示例值已掩码。身份字段来自用例里的 dim_vikingid_mapping：电话、UnionID、企微外部 ID、设备，护照用于按证件找人。每天全量合并。")
    return s


def slide_two():
    s = Slide("02-crm.svg")
    chrome(
        s,
        "VIKING DATA PLATFORM   ·   营销 CRM",
        "8 个动态叶，一行一个要联系的人",
        "梯度提升每天重算。左边是叶。上面是 S1 到 S7。中间给营销：电话、邮件、地址、分类、状态和警示。",
        "02  /  03",
    )
    stage_bar(s, 136, 64)
    y, bh = 216, 808
    s.rect(40, y, 392, bh, WHITE, LINE, 1, 8)
    s.rect(448, y, 1432, bh, WHITE, LINE, 1, 8)

    s.text("梯度提升", 56, y + 14, 200, 24, 16, INK, bold=True)
    s.text("多棵浅树投票，每天重算", 200, y + 16, 210, 22, 12, MUTED, align="right")
    s.rect(56, y + 46, 360, 36, INK, rx=4)
    s.text("一个人  ·  VikingID", 56, y + 46, 360, 36, 14, WHITE, bold=True, align="middle")
    s.line(236, y + 82, 236, y + 108, "8FA0B3", 1.25)

    groups = [
        ("个人 / 身份", "0A2240", [("1", "复购家庭"), ("2", "首航客人")]),
        ("运营", "1B3A5C", [("3", "履约在途"), ("4", "付款风险"), ("5", "服务异常")]),
        ("营销 Lead", "37587C", [("6", "高意向"), ("7", "沉默 ≥ 30 天"), ("8", "取消挽回")]),
    ]
    gy = y + 108
    for name, color, leaves in groups:
        s.line(56, gy + 14, 236, gy + 14, "8FA0B3", 1.25)
        s.rect(56, gy, 8, 28, color)
        s.text(name, 72, gy, 300, 28, 14, color, bold=True)
        gy += 34
        for num, leaf in leaves:
            s.rect(72, gy, 328, 40, WASH, rx=4)
            s.rect(72, gy, 4, 40, color)
            s.text(num, 86, gy, 22, 40, 14, color, bold=True)
            s.text(leaf, 112, gy, 270, 40, 15, INK, bold=True)
            gy += 46
        gy += 8
    s.text("叶会移动。人还是同一个 VikingID。", 56, y + bh - 42, 360, 28, 13, MUTED)

    s.text("今天要联系的人", 464, y + 14, 400, 26, 16, INK, bold=True)
    s.text("按警示列打，不按平均数打", 1200, y + 16, 656, 22, 13, MUTED, align="right")
    cols = [118, 148, 210, 150, 168, 148, 168, 270]
    headers = ["VikingID", "电话", "邮件", "地址", "分类", "阶段", "状态", "警示"]
    tx, ty = 464, y + 48
    tw = sum(cols)
    s.rect(tx, ty, tw, 34, INK)
    x = tx
    for header, w in zip(headers, cols):
        s.text(header, x + 8, ty, w - 10, 34, 13, WHITE, bold=True)
        x += w
    people = [
        ("V-10482", "138****6210", "l.***@mail.com", "上海 · 徐汇", "6  高意向", "S4  Quotation", "报价已读", "48 小时后失效", ALERT),
        ("V-22811", "186****0933", "—", "北京 · 朝阳", "7  沉默", "S2  Engagement", "31 天未接", "空窗超过 30 天", ALERT),
        ("V-08873", "159****4418", "c.***@mail.com", "广州 · 天河", "4  付款风险", "S5  Booking", "订金已付", "尾款未付", AMBER),
        ("V-44190", "137****2201", "—", "成都 · 锦江", "8  取消挽回", "S7  Churn", "已取消", "舱位已释放", ALERT),
        ("V-19004", "150****7782", "w.***@mail.com", "杭州 · 西湖", "3  履约在途", "S6  Travel", "9 天后出发", "护照页未回", AMBER),
        ("V-05521", "131****9056", "a.***@mail.com", "南京 · 鼓楼", "2  首航客人", "S3  Qualification", "资格已过", "还没有报价", "1B3A5C"),
        ("V-07730", "139****1184", "h.***@mail.com", "上海 · 浦东", "1  复购家庭", "S1  Lead", "今日留资", "老客问新航线，不新建档", "0A2240"),
    ]
    rh = 86
    for i, row in enumerate(people):
        ry = ty + 34 + i * rh
        fill = "FBF4F2" if row[8] == ALERT else ("FBF7EF" if row[8] == AMBER else (WHITE if i % 2 == 0 else "F7F9FB"))
        s.rect(tx, ry, tw, rh, fill)
        s.line(tx, ry + rh, tx + tw, ry + rh, LINE, 1)
        s.rect(tx, ry, 4, rh, row[8])
        x = tx
        for j, (cell, w) in enumerate(zip(row[:8], cols)):
            color = row[8] if j == 7 else INK
            s.text(cell, x + 8, ry, w - 12, rh, 14, color, bold=(j in (0, 7)))
            x += w
    footer(s, "使用：营销打开这一行，按警示联系。模型读第 1 页已合并的 VikingID，加上 fact_customer_journey 的阶段和天数，每天把人放进 8 叶。邮件和地址来自合并后的客人资料，示例已掩码。")
    return s


def slide_three():
    s = Slide("03-closed-loop.svg")
    chrome(
        s,
        "VIKING DATA PLATFORM   ·   NCR / AI   ·   闭合",
        "新客转化、老客留存、客单价，交回五个部门",
        "XGBoost、贝叶斯、分类聚类、回归各算一份。新客看 30/60/90 天转化。老客看 30/60/90/180 天留存。客单价和成本用示例口径，净贡献仍读 rep_ncr_by_pax。",
        "03  /  03",
    )
    methods = [
        ("XGBoost", "新客这个窗口会不会转化"),
        ("贝叶斯", "老客再联系，留存概率更新多少"),
        ("分类聚类", "人落在 8 叶里的哪一个"),
        ("回归", "客单价和 NCR 由什么组成"),
    ]
    mw = (W - 80 - 12 * 3) / 4
    for i, (name, job) in enumerate(methods):
        x = 40 + i * (mw + 12)
        s.rect(x, 126, mw, 50, WHITE, LINE, 1, 6)
        s.rect(x, 126, 4, 50, STAGES[i + 2][2])
        s.text(name, x + 16, 126, mw - 28, 24, 14, INK, bold=True)
        s.text(job, x + 16, 148, mw - 28, 24, 12, MUTED)

    s.text("新客示例  ·  S1 leads 的转化", 40, 186, 560, 22, 15, INK, bold=True)
    s.text("第一次进入 S1 的人。人数在三个窗口里不变。", 40, 208, 880, 18, 12, MUTED)
    cols = [88, 110, 88, 634]
    headers = ["窗口", "转化率", "样本", "这一窗在看什么"]
    tx, ty, tw = 40, 230, 920
    s.rect(tx, ty, tw, 28, INK)
    x = tx
    for header, w in zip(headers, cols):
        s.text(header, x + 8, ty, w - 10, 28, 13, WHITE, bold=True)
        x += w
    tenure = [
        ("30 天", "18%", "420", "有没有从 S1 进入 S2"),
        ("60 天", "27%", "420", "有没有发出报价"),
        ("90 天", "31%", "420", "有没有付订金"),
    ]
    for i, row in enumerate(tenure):
        ry = ty + 28 + i * 53
        s.rect(tx, ry, tw, 53, WHITE if i % 2 == 0 else "F7F9FB")
        s.line(tx, ry + 53, tx + tw, ry + 53, LINE, 1)
        x = tx
        for j, (cell, w) in enumerate(zip(row, cols)):
            s.text(cell, x + 8, ry, w - 12, 53, 14, INK, bold=(j == 1))
            x += w

    s.text("老客示例  ·  留存", 980, 186, 400, 22, 15, INK, bold=True)
    s.text("已经出航过的人。到点仍保持有效接触。", 1280, 208, 600, 18, 12, MUTED, align="right")
    c2 = [88, 110, 88, 614]
    h2 = ["窗口", "留存率", "样本", "这一窗在看什么"]
    tx2, tw2 = 980, 900
    s.rect(tx2, ty, tw2, 28, "1B3A5C")
    x = tx2
    for header, w in zip(h2, c2):
        s.text(header, x + 8, ty, w - 10, 28, 13, WHITE, bold=True)
        x += w
    kept = [
        ("30 天", "94%", "280", "出航后仍有有效接触"),
        ("60 天", "88%", "280", "仍回应同一坐席"),
        ("90 天", "81%", "280", "没有取消，也没有沉默"),
        ("180 天", "67%", "280", "半年后仍可联系"),
    ]
    for i, row in enumerate(kept):
        ry = ty + 28 + i * 40
        s.rect(tx2, ry, tw2, 40, WHITE if i % 2 == 0 else "F7F9FB")
        s.line(tx2, ry + 40, tx2 + tw2, ry + 40, LINE, 1)
        x = tx2
        for j, (cell, w) in enumerate(zip(row, c2)):
            s.text(cell, x + 8, ry, w - 12, 40, 14, "1B3A5C" if j == 1 else INK, bold=(j == 1))
            x += w

    money = [
        ("客单价", "新客首单、老客复购分开算。\n非取消订单的票价均值。稿里没有这条现成数。"),
        ("成本", "每条有效线索的成本，和它带来的收入一起看。\n稿里建议两个都留。数字还没签。"),
        ("盈利", "净贡献读 rep_ncr_by_pax。\n尾款未付的单列，不写成已实现利润。"),
    ]
    ew = (W - 80 - 12 * 2) / 3
    for i, (name, body) in enumerate(money):
        x = 40 + i * (ew + 12)
        s.rect(x, 430, ew, 78, WHITE, LINE, 1, 6)
        s.rect(x, 430, 4, 78, GOLD)
        s.text(name, x + 16, 436, 120, 24, 14, INK, bold=True)
        s.text("示例口径", x + 140, 438, ew - 170, 22, 12, MUTED, align="right")
        s.text(body, x + 16, 462, ew - 32, 40, 13, INK, valign="top")

    s.text("结果集是上面的率、客单价、成本和盈利。客户集是写回第 2 页的那一批人。", 40, 518, 1600, 22, 14, INK, bold=True)
    depts = [
        ("技术部", "特征、切分、模型版本。\n挂起和冲突退回第 1 页。"),
        ("财务部", "回归解释 rep_ncr_by_pax。\n客单价、成本、未付尾款单列。"),
        ("运营部", "老客 30 到 180 天的留存。\nS5、S6：尾款、护照、投诉。"),
        ("营销部", "客户集写回第 2 页警示。\n今日必打、沉默、取消挽回。"),
        ("业务部", "新客 S1 的 30/60/90 转化。\n按渠道决定先打哪一批。"),
    ]
    dw = (W - 80 - 12 * 4) / 5
    for i, (name, body) in enumerate(depts):
        x = 40 + i * (dw + 12)
        s.rect(x, 548, dw, 112, WHITE, LINE, 1, 8)
        s.rect(x, 548, dw, 3, GOLD)
        s.text(name, x + 14, 556, dw - 28, 24, 15, INK, bold=True)
        s.text(body, x + 14, 584, dw - 28, 68, 13, INK, valign="top")

    s.rect(40, 674, 1840, 286, INK, rx=8)
    s.text("闭合", 64, 688, 200, 22, 13, GOLD, bold=True)
    s.text("五份结果写回名单。下一轮用写回后的新客和老客重算。", 64, 712, 1400, 24, 16, WHITE, bold=True)
    loop = [
        ("1", "标签", "已合并的一行"),
        ("2", "8 叶", "CRM 上的警示"),
        ("3", "样本", "新客与老客"),
        ("4", "五部门", "各自的结果集"),
        ("5", "回写", "标签、警示、名单"),
    ]
    for i, (n, a, b) in enumerate(loop):
        x = 64 + i * 360
        s.text(n, x, 752, 32, 28, 18, GOLD, bold=True)
        s.text(a, x + 36, 748, 250, 24, 16, WHITE, bold=True)
        s.text(b, x + 36, 774, 250, 20, 13, "C5D4E4")
        if i < 4:
            s.text("→", x + 300, 756, 40, 24, 18, GOLD, align="middle")
    s.text("回归行是：NCR、阶段、停留天数、渠道、舱、票价。口径用已有的 rep_ncr_by_pax。18%、94%、420 人、280 人都是示例，不是这套平台已经跑出来的生产数。", 64, 808, 1760, 24, 13, "D5DDE6")
    backs = [
        ("写回第 1 页", "三类标签和阶段写回已合并的行。挂起行仍不进样本。"),
        ("写回第 2 页", "营销部的客户集变成警示：今日必打、沉默、取消挽回。"),
        ("交给业务部", "新客转化按渠道拆开，用来决定这一周先打哪一批 leads。"),
    ]
    bw = (1840 - 64 - 16 * 2) / 3
    for i, (name, body) in enumerate(backs):
        x = 64 + i * (bw + 16)
        s.rect(x, 848, bw, 86, "12304F", rx=6)
        s.rect(x, 848, bw, 3, GOLD)
        s.text(name, x + 16, 858, bw - 32, 24, 15, GOLD, bold=True)
        s.text(body, x + 16, 886, bw - 32, 40, 13, WHITE, valign="top")
    footer(s, "使用：每月重算新客 30/60/90 和老客 30/60/90/180。客单价、成本等定义签完再填数。营销部的客户集回第 2 页，洗不干净的行回第 1 页。")
    return s


def write_html():
    html = """<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Viking Data Platform · 三张机器学习图</title>
  <style>
    :root { color-scheme: light; }
    body { margin: 0; background: #f4f6f8; color: #0a2240; font: 16px/1.55 "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif; }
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
    <h1>Viking Data Platform · 三页</h1>
    <p>第一页把多条身份收成一个 VikingID，写上个人/身份、运营、营销 Lead。这一行就是 CRM 要管的这个人。第二页给营销：梯度提升的 8 个叶，上面是 S1 到 S7，中间是电话、邮件、地址和警示。第三页把新客 30/60/90 天转化、老客 30/60/90/180 天留存、客单价和成本，交给技术、财务、运营、营销、业务，再写回前两页。</p>
    <div class="bar">
      <a class="dl" href="viking-ml-three-diagrams.pptx" download>下载 PPT（3 页）</a>
      <a class="dl" href="viking-journey-brief.docx" download>下载其余页说明（Word）</a>
      <a href="01-oneid-clean.svg">第 1 张 SVG</a>
      <a href="02-crm.svg">第 2 张 SVG</a>
      <a href="03-closed-loop.svg">第 3 张 SVG</a>
    </div>
  </header>
  <main>
    <figure>
      <img src="01-oneid-clean.svg" alt="OneID 后台清洗名单" />
      <figcaption>1 · 先合成一个人，再写三类标签。这一行就是 CRM 要管的这个人。</figcaption>
    </figure>
    <figure>
      <img src="02-crm.svg" alt="CRM 工作台，8 个动态叶和客人明细" />
      <figcaption>2 · 营销 CRM。左边 8 叶，上面 S1 到 S7，中间是要联系的人。</figcaption>
    </figure>
    <figure>
      <img src="03-closed-loop.svg" alt="转化、退化和五个部门的闭合" />
      <figcaption>3 · 新客转化、老客留存、客单价和成本。五份结果写回前两页。</figcaption>
    </figure>
  </main>
</body>
</html>
"""
    (OUT / "index.html").write_text(html, encoding="utf-8")

def doc_run(paragraph, text, size=11, bold=False, color=None):
    run = paragraph.add_run(text)
    run.bold = bold
    run.font.size = Pt(size)
    run.font.name = FONT
    if color:
        run.font.color.rgb = DocxRGB(*color)
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(docx_qn("w:rFonts"))
    if rfonts is None:
        rfonts = rpr.makeelement(docx_qn("w:rFonts"), {})
        rpr.append(rfonts)
    for attr in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
        rfonts.set(docx_qn(attr), FONT)
    return run


def doc_heading(document, text, level=1):
    p = document.add_paragraph()
    p.paragraph_format.space_before = Pt(16 if level == 1 else 12)
    p.paragraph_format.space_after = Pt(4)
    doc_run(p, text, 16 if level == 1 else 13, bold=True, color=(10, 34, 64))
    return p


def doc_body(document, text):
    p = document.add_paragraph()
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.line_spacing = 1.15
    doc_run(p, text, 11, color=(26, 42, 64))
    return p


def write_docx():
    document = Document()
    section = document.sections[0]
    section.page_width = Pt(595)
    section.page_height = Pt(842)
    section.left_margin = Pt(64)
    section.right_margin = Pt(64)
    section.top_margin = Pt(56)
    section.bottom_margin = Pt(56)
    normal = document.styles["Normal"]
    normal.font.name = FONT
    normal.font.size = Pt(11)

    title = document.add_paragraph()
    doc_run(title, "Viking 客户旅程数据稿说明", 22, bold=True, color=(10, 34, 64))
    sub = document.add_paragraph()
    doc_run(sub, "对照《Viking China Customer Journey Data Project》，稿面日期 2026 年 10 月 27 日。三张机器学习图是接在这份底座上的用法，不在原稿 24 页里。", 11, color=(92, 107, 122))

    doc_heading(document, "先看这几条")
    doc_body(document, "原稿是讨论稿。Track C 的机器学习是 10 周计划，基线要在该轨道的前两周才建立。稿里没有渠道对比的现成名次，也没有已经跑出来的转化率、留存率或客单价。三张图上的 18%、94%、420 人、280 人是示例，用来把口径摆出来。")
    doc_body(document, "稿里出现了三个签字日期，不要合成一个。第 7 页写 UAT 签字目标是 10 月 23 日。第 24 页写交付组确认的签字日是 10 月 30 日。第 6 页写 10 月 31 日签字。以交付组当时的确认为准。")
    doc_body(document, "NCR 在稿里是报表层的 rep_ncr_by_pax，也是业务架构上的一个应用名。这里不另起一个 NCR 定义。邮件和街道地址没有出现在身份字段列表里；三张图上的邮件和地址，是合并后客人资料里的掩码示例。")

    doc_heading(document, "平台长什么样（第 2 到第 4 页）")
    doc_body(document, "第 2 页是目录：系统介绍，以及数据怎么流。第 3 页是一张通用的大数据平台图，不是 Viking 已经买齐的清单。它把平台分成存储、服务、治理、运维，下面是接入、计算、数据湖、元数据和质量，上面是报表、销售预测、经营指标，再往上是业务场景。旁边标了 DevOps、DataOps、MLOps。对这三张图有用的是最后一项：模型要有版本、训练切分和验证，不能只交一个分数。")
    doc_body(document, "第 4 页是业务架构，从下往上是接入、整理、分析、服务，旁边是人和流程。分析层写的是用 AI/ML 做高级分析，并给业务自助工具。服务层的应用名里已经有 NCR、呼叫中心、客户旅程、数据 API、可视化和虚拟坐席。统一出口的意思是：同一条客人，不在每个系统里各算一遍。")

    doc_heading(document, "项目走到哪（第 5 到第 8 页）")
    doc_body(document, "第 5 页只有两个标题：项目进度，UAT 已完成。第 6 页把“完成后能多做什么”说清楚。六类来源、192 张表已经进了 UAT，其中有一块专给呼叫中心。两个能力改变用法：通话可以在分钟级落地，不必等到第二天；Customer Lifetime Journey 把每个触点收到同一个人身上。由此排出四条轨道：A 运营报表 3 周，A′ 管理看板已经交付，D 临时分析每个问题 2 到 3 周，B 自然语言 8 周，C 倾向模型和话术 10 周。")
    doc_body(document, "第 7 页是验收怎么退出。构建和 SIT 已完成，当时停在 UAT，移交从签字日开始，运行由自己的团队接。域 A 是接入，20 个案例，覆盖 Salesforce 增量、MDS 日和月、CDP、函数批处理、实时流、阿里云呼叫中心、企微和微伴、元数据。域 B 是加工，31 个案例，覆盖维度、事实、旅程、VikingID、报表层、端到端、质量、血缘，外加 7 个呼叫中心运营案例。退出条件是：P1 全过，P2 通过率至少 90%，S1 和 S2 缺陷清掉，S3 有约定的临时办法，抽样对账没有解释不了的差异，文档和移交清单确认，业务在 UAT 报告上签字。签字后有文档包、系统和权限移交、七次培训（其中三次要动手通过）和 30 天支持。")
    doc_body(document, "第 8 页把呼叫中心那 7 个案例写开了，轨道 A 和轨道 C 都靠它们。B-25 按日和通话类型对上阿里云控制台的话务量。B-26 是 10 秒、20 秒、30 秒等待带上的应答率和放弃归因。B-27 是坐席和技能组的处理时长、满意度。B-28 是 IVR 路径和转接链，用 callId 串起来。B-29 是坐席在线、忙碌、小休，并和 Salesforce 当日状态对上。B-30 是外呼名单进度、接通率、放弃和失败归因。B-31 是 rep_contacts 里的三个旗标：IsGuestCall、IsAgentCall、IsWeComCall。稿里的结论是：坐席状态、排队、IVR、满意度和外呼结果正在被核对，轨道 A 不用再铺新的数据地基，签字次日就能做报表。")

    doc_heading(document, "一个人的旅程（第 9、第 10 页）")
    doc_body(document, "第 9 页进入用例讨论。第 10 页是三张图的数据底座。身份层把电话、UnionID、企微外部 ID、设备收成一个 VikingID，每天全量合并，冲突要处理掉。护照没有写在这四项里，但第 16 页的 SQL 用护照号查人，所以护照是对人的键，不是第 10 页身份列表漏写后可以忽略的字段。")
    doc_body(document, "上面一条是七个销售阶段、11 个触点、78 个触点事件，其中 53 个已开发。阶段是 S1 Lead acquisition、S2 Engagement、S3 Qualification、S4 Quotation、S5 Booking and payment、S6 Fulfilment and travel、S7 Cancellation and churn。第 2 张图顶部的色条就是这一条。")
    doc_body(document, "这一页还规定了三条分析方式，模型应该照着做，而不是只看汇总数。每一行是某个人在某一刻的一个动作，所以能看顺序和时间。每次互动带坐席，所以能算到人，而不是只算到组。每条线索带渠道，所以能看线索质量，而不是只看线索条数。")

    doc_heading(document, "四条轨道怎么排（第 11 到第 15 页）")
    doc_body(document, "第 11 页是 13 周的并排。A 和 D 先做，因为不用新地基，也最快有结果，而且它们把 B 和 C 要用的指标定下来。B 从第 1 周就做，时间主要耗在教模型业务语言，不耗在等数据。C 从第 4 周做，它要等结果定义先被验证；前两周可以和前面的轨道重叠。A 计划在 11 月 13 日落地。A′ 看板已经在跑。")
    doc_body(document, "第 12 页是轨道 A，三周做出五个运营视图：按坐席和技能组的实时状态；实时进线、应答率和队列深度；当前负荷对所需人数；外呼进度和接通率；按坐席的处理时长和满意度。预期是高峰放弃可以当天管，排班从第二天变成同一小时，谈绩效有一份客观数。三周能完成，是因为重活已在 UAT 里，剩下主要是报表怎么摆。第 1 周定指标，第 2 周用 Databricks SQL 和 Power BI 做，第 3 周做报表级 UAT 并移交。已经交付的管理看板看当日销售和任务，地址写的是 http://mds.vikingcruises.cn/ccdashboard。")
    doc_body(document, "第 13 页是轨道 B。用口语问报表层，范围是呼叫中心、旅程和渠道，只读。八周里五周在定义和训练：语义层和指标 2 周，选表和对上口径 1.5 周，训练 3 周，评估 1 周，权限、审计和界面 0.5 周。这份指标目录后面各条轨道共用。风险也写了：不许发明指标，只查已经整理过的目录；准确率按问题类型公布；权限沿用现有规则。成功线是整理过的问题集上至少 90% 正确，中位响应短于 30 秒，采用目标和管理层一起定。旁边标了 Sandbox，表示先在沙箱里问。")
    doc_body(document, "第 14 页是轨道 C，回答四个管理问题。这是计划，不是已经上线的模型。C1：先打哪条线索。给每条线索一个窗口内的转化概率，并写出是哪些因素把它推高的，输出是坐席工作流里的排序名单。C2：好坐席做了什么不一样的事。先在线索质量相近的组里比坐席，再抽出他们的联系节奏、渠道组合和时机，写成可测试的话术，并附一份不要做的清单。比的时候必须控制线索质量，否则名次会吵，话术也会错。这一点在第 20 页被单列成一项待拍板的方法。C3：多久联系一次。以预订发生的时刻为锚，往回看 1 到 60 天，找出太疏和太密的两边。太疏是被忘掉，太密是把人推开。输出是按阶段的联系间隔，外加一条沉默警示。C4：人和线索怎么配。用有效触达量衡量每天的产能，用模型给每类线索定价，在服务底线之内按每分钟的边际价值分配。输出是每个坐席每天的新线索和库内线索条数，以及预期转化。")
    doc_body(document, "第 15 页是轨道 D，签字次日就开始，不停。当时管线里有四个问题。D1：首响时间能不能预测转化。稿里的初步结果是，更快的响应和更高的接触率一起出现，和预订率的关系很弱。D2：哪些渠道带来的是收入而不只是线索。初步分析做完了，指标定义还在做。D3：线索是不是由第一个被分到的坐席转化的。有初步发现，还要按改派原因把增益和损失算完。D4 是空位，由销售和呼叫中心一起补。D1 的那句初步结果，不要当成 C1 的模型结论。")

    doc_heading(document, "怎么查到这个人（第 16 页）")
    doc_body(document, "第 16 页给了一条星型模型的 SQL。主表是 prepared.fact.fact_customer_journey，取出 VikingId、EventId、Event、EventTime。微伴聊天 prepared.fact.fact_weiban_chat_message 用 EventId 对上，取出文本。企微动作 prepared.fact.fact_wecom_customer_action 同样按 EventId 接上。线索维 prepared.dim.dim_lead 按 LeadId 和当天的 EtlDate 接上。人从 prepared.dim.dim_vikingid 里查：IdValue 等于手机号，或者等于护照号，两边的 VikingId 并起来。最后按 EventTime 排序。")
    doc_body(document, "这条 SQL 说明三张图里的“一个人”怎么落地：先用手机或护照找到 VikingID，再按时间拉他的动作。它不负责算 8 个叶，也不负责算转化率。")

    doc_heading(document, "第 17 到第 19 页")
    doc_body(document, "第 17 页是正文结束。第 18 页只有页码。第 19 页是附录封面，后面三块是平台事实、UAT 覆盖和来源。")

    doc_heading(document, "要拍的五件事（第 20 页）")
    doc_body(document, "稿里写，五件事里多数是定义，不是预算。当天要定的是第 1 项和第 3 项，其余两项方法加一项优先级可以在两周内跟着定。")
    doc_body(document, "1. 四条轨道的顺序。选项是按稿里的顺序全做、只做 A、或 B 优先。建议全做：A 和 D 不用新地基，B 再拖会把训练时间拖长。2. 渠道怎么评估。选项是只看每条线索的成本，或加上每条线索的收入。建议两个都要：成本用来盯日常，收入用来分预算。三张图第 3 页的“成本”就是这一条，数字等这项签字后再填。3. 什么叫有效线索，什么叫未接通。业务和销售两周内确认。后面的转化率、留存率都靠这个定义。4. 坐席怎么比。选项是按原始成绩排名，或先把线索质量控制住再比。建议控制线索质量。5. 旅程缺口先补哪块。选项是复购客人属性，或转介绍关系。建议先补复购属性，因为它直接服务复购分析。来源写的是客户旅程诊断与行动建议 v1.2 第 9 节。")

    doc_heading(document, "附录里的事实（第 21 到第 24 页）")
    doc_body(document, "第 21 页是平台事实。环境是 Azure 中国的数据工厂，四层湖：landing、raw、prepared、reporting。计算用 Databricks，Synapse 和 Functions 做支持，三套环境。规模是 192 张表、六类接入：Salesforce 增量，MDS 日和月，CDP，阿里云呼叫中心，企微和微伴，微信流。旅程是 11 个触点上的 78 个事件，对到七个阶段；53 个在 UAT 范围内，25 个还没有，主要是网站和线下。身份表是 dim_vikingid_mapping。关键表还有 fact_customer_journey、fact_aliyun_cdr_detail、fact_aliyun_agent_status、fact_aliyun_ivr_tracking、fact_wechat_user_interaction、fact_wecom_customer_action，报表层是 rep_contacts 和 rep_ncr_by_pax。")
    doc_body(document, "第 22 页把 51 个 UAT 案例按子域摊开。域 A 共 20 个：Salesforce 增量 6，MDS 3，CDP 2，函数批处理 2，实时流 2，阿里云、企微和微伴 2，元数据和配置 3。域 B 共 31 个：维度和事实 5，客户旅程 6，OneID 2，报表层 3，端到端和质量 5，血缘和字典 3，呼叫中心运营 7。缺陷：S1 危急，24 小时内修，不过不能退出；S2 严重，两个工作日，不过不能退出；S3 一般，五天，要有临时办法和修复计划；S4 轻微，写进文档，可以延期。P1 是主链，必须过。B9 被标出来，因为轨道 A 和 C 直接靠它。")
    doc_body(document, "第 23 页说，客单价高、决策周期长的时候，过程指标信息很少，建议在现有报表旁边加这些，定义要业务签字后才算数。线索量改成看每条线索的收入，因为条数本身不产生价值。接通率改成看有效对话率，通一次说明不了长周期里的事。线索到预订的百分比，先怀疑覆盖够不够，而不是先怀疑话术，所以并列一个线索覆盖率。平均转化周期旁边加沉默线索挽回率：最终转化的客人里，有多少人曾经出现过 30 天或更长的沟通空档。这个数回答销售该有多有耐心，也回答现在有多少收入停在空档里。今天没量的，补一个有效触点深度，因为长决策本来就要多次接触。第 2 张图上的“沉默 ≥ 30 天”用的就是这个 30 天空档，不是另起一个沉默定义。")
    doc_body(document, "第 24 页列了依据。文档有 UAT 计划 v1.1、51 个案例的用例库、客户旅程设计（OneID 和 fact_customer_journey）、11 个触点的现状评估、诊断与行动建议 v1.2。准备口径：轨道 C 十周、B 八周、A 三周已经确认；不展示渠道对比数字，因为名次还没排完；轨道 C 的基线在该轨道的前两周建立。来源是文档集 D-01 到 D-13，分析工作流的产出截止 2026 年 9 月 30 日。稿注写明：这是讨论稿，数字和日期在 UAT 签字时更新。")

    doc_heading(document, "三张图怎么接在这份稿上")
    doc_body(document, "第 1 张做第 10 页和第 16 页的事。多条身份收成一个 VikingID，冲突没写完的行挂起。挂起行不进模型。写完的行打上三类标签：个人/身份、运营、营销 Lead。这一行就是后面 CRM 要管的这个人。模型从这里拿走的特征，先只有身份键齐不齐、三类标签和当前阶段。")
    doc_body(document, "第 2 张把这个人放进营销每天能打开的名单。左边 8 个叶由梯度提升每天重算，叶会动，VikingID 不动。上面是第 10 页的 S1 到 S7。中间是电话、邮件、地址、分类、阶段、状态和警示。营销按警示联系。邮件和地址来自合并后的客人资料，图上是掩码。")
    doc_body(document, "第 3 张用四类模型各算一份。XGBoost 看新客在窗口里会不会转化。贝叶斯在老客再次被联系后更新留存概率。分类聚类决定人落在 8 叶的哪一个。回归解释客单价和 rep_ncr_by_pax 的净贡献，样本行是 NCR、阶段、停留天数、渠道、舱和票价。新客样本是第一次进入 S1 的人，看 30、60、90 天有没有往后面的阶段走。老客样本是已经出航过的人，看 30、60、90、180 天是否仍保持有效接触。客单价把新客首单和老客复购分开。成本按第 20 页的建议，同时看每条线索的成本和它带来的收入，数字等定义签字。盈利不把未付尾款写成已实现。")
    doc_body(document, "结果集是这些率和口径。客户集是写回第 2 张图的那一批人。技术部拿特征、切分和模型版本，并把挂起、冲突退回第 1 张图。财务部拿回归、客单价、成本和未付尾款。运营部拿老客留存，以及 S5、S6 上的尾款、护照和投诉。营销部把客户集写成警示。业务部拿按渠道拆开的新客转化，决定这一周先打哪一批。下一轮用写回后的人重算。这是闭合，不是再做一份独立的报表。")

    path = OUT / "viking-journey-brief.docx"
    document.save(path)
    return path


def write_pptx(slides):
    prs = Presentation()
    prs.slide_width = Emu(W * EMU)
    prs.slide_height = Emu(H * EMU)
    prs.core_properties.title = "Viking Data Platform · 三页"
    prs.core_properties.subject = "OneID 标签、CRM 八叶、新客转化与老客留存"
    blank = prs.slide_layouts[6]
    for slide in slides:
        paint = prs.slides.add_slide(blank)
        bg = paint.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, prs.slide_height)
        bg.fill.solid()
        bg.fill.fore_color.rgb = rgb(PAPER)
        bg.line.fill.background()
        slide.paint(paint)
    path = OUT / "viking-ml-three-diagrams.pptx"
    prs.save(path)
    return path


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    slides = [slide_one(), slide_two(), slide_three()]
    for slide in slides:
        (OUT / slide.file).write_text(slide.svg(), encoding="utf-8")
        print("svg", slide.file)
    for old in ["01-oneid-crm.svg", "02-ncr-models.svg", "03-score-to-call.svg"]:
        p = OUT / old
        if p.exists():
            p.unlink()
            print("removed", old)
    print(write_pptx(slides))
    print(write_docx())
    write_html()


if __name__ == "__main__":
    main()
