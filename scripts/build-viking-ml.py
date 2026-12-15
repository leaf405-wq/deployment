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
        "VIKING DATA PLATFORM   ·   后台  ·  只做数据清洗",
        "OneID 后台名单：先合成一个人，再写三类标签",
        "这一页不给坐席看。电话、UnionID、企微外部 ID、护照、设备收成一个 VikingID。标签只有个人/身份、运营、营销 Lead。8 个叶在下一页。",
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
        "30 / 60 / 90 / 180 天的转化和退化，交回五个部门",
        "XGBoost、贝叶斯、分类聚类、回归各算一份。S1 的 tenure 是新开始的转化。退化是停住或失去接触。因子分析看原因，回归看 NCR。",
        "03  /  03",
    )
    methods = [
        ("XGBoost", "窗口内会不会进入下一阶段"),
        ("贝叶斯", "下一通打了，回应概率更新多少"),
        ("分类聚类", "人落在 8 叶里的哪一个"),
        ("回归", "这位客人的 NCR 由什么组成"),
    ]
    mw = (W - 80 - 12 * 3) / 4
    for i, (name, job) in enumerate(methods):
        x = 40 + i * (mw + 12)
        s.rect(x, 128, mw, 58, WHITE, LINE, 1, 6)
        s.rect(x, 128, 4, 58, STAGES[i + 2][2])
        s.text(name, x + 16, 128, mw - 28, 28, 14, INK, bold=True)
        s.text(job, x + 16, 154, mw - 28, 26, 12, MUTED)

    s.text("S1 示例  ·  tenure，新开始的转化", 40, 200, 700, 24, 15, INK, bold=True)
    s.text("进入 S1 的同一批人。人数固定，便于看时间拉开后的比例。", 760, 200, 700, 24, 13, MUTED, align="right")
    cols = [120, 180, 140, 480]
    headers = ["窗口", "转化到 S2 及以后", "样本人数", "因子分析里最大的一项"]
    tx, ty, tw = 40, 230, 920
    # fit cols to 920
    cols = [110, 200, 140, 470]
    s.rect(tx, ty, tw, 32, INK)
    x = tx
    for header, w in zip(headers, cols):
        s.text(header, x + 8, ty, w - 10, 32, 13, WHITE, bold=True)
        x += w
    tenure = [
        ("30 天", "18%", "420", "首响是否在 10 分钟内"),
        ("60 天", "27%", "420", "是否仍由第一次接通的坐席跟"),
        ("90 天", "31%", "420", "报价有没有发出"),
    ]
    for i, row in enumerate(tenure):
        ry = ty + 32 + i * 52
        s.rect(tx, ry, tw, 52, WHITE if i % 2 == 0 else "F7F9FB")
        s.line(tx, ry + 52, tx + tw, ry + 52, LINE, 1)
        x = tx
        for j, (cell, w) in enumerate(zip(row, cols)):
            s.text(cell, x + 8, ry, w - 12, 52, 15, INK, bold=(j == 1))
            x += w

    s.text("退化  ·  停住或失去接触", 980, 200, 500, 24, 15, INK, bold=True)
    s.text("同一批人里，到点仍停在进入时的阶段。", 1400, 200, 480, 24, 13, MUTED, align="right")
    c2 = [120, 140, 640]
    h2 = ["窗口", "退化率", "这一窗在说什么"]
    tx2, tw2 = 980, 900
    s.rect(tx2, ty, tw2, 32, "1B3A5C")
    x = tx2
    for header, w in zip(h2, c2):
        s.text(header, x + 8, ty, w - 10, 32, 13, WHITE, bold=True)
        x += w
    decay = [
        ("30 天", "22%", "进入后再无有效接触"),
        ("60 天", "35%", "没有报价，也没有第二次通话"),
        ("90 天", "41%", "仍停在 S1"),
        ("180 天", "48%", "半年来阶段没有向前"),
    ]
    for i, row in enumerate(decay):
        ry = ty + 32 + i * 52
        s.rect(tx2, ry, tw2, 52, "FBF4F2" if i == 3 else (WHITE if i % 2 == 0 else "F7F9FB"))
        s.line(tx2, ry + 52, tx2 + tw2, ry + 52, LINE, 1)
        x = tx2
        for j, (cell, w) in enumerate(zip(row, c2)):
            s.text(cell, x + 8, ry, w - 12, 52, 15, ALERT if j == 1 else INK, bold=(j == 1))
            x += w

    s.text("五个部门各拿自己的结果。样本是上面这批人，不是另一套客人。", 40, 492, 1400, 24, 15, INK, bold=True)
    depts = [
        ("市场部", "S1 的 30/60/90 转化，按渠道拆开。\n预算同时看每位线索带来的收入。"),
        ("财务部", "回归解释 rep_ncr_by_pax。\n高 NCR 且尾款未付，单独列出，不写成已实现。"),
        ("运营部", "S5、S6 的 30 天和 60 天退化：\n尾款、护照页、投诉。"),
        ("营销部", "客户集写回第 2 页的警示：\n今日必打、沉默、取消挽回。"),
        ("技术部", "特征、训练和验证怎么切、模型版本。\n挂起和冲突退回第 1 页重洗。"),
    ]
    dw = (W - 80 - 12 * 4) / 5
    for i, (name, body) in enumerate(depts):
        x = 40 + i * (dw + 12)
        s.rect(x, 526, dw, 176, WHITE, LINE, 1, 8)
        s.rect(x, 526, dw, 4, GOLD)
        s.text(name, x + 14, 540, dw - 28, 28, 16, INK, bold=True)
        s.text(body, x + 14, 574, dw - 28, 112, 14, INK, valign="top")

    s.rect(40, 720, 1840, 308, INK, rx=8)
    s.text("闭合", 64, 736, 200, 24, 13, GOLD, bold=True)
    s.text("部门的结果写回名单，下一轮样本用写回后的人重算。", 64, 762, 1200, 26, 16, WHITE, bold=True)
    loop = [
        ("1", "清洗", "已合并的一行"),
        ("2", "8 叶", "CRM 上的警示"),
        ("3", "样本", "30 到 180 天"),
        ("4", "五部门", "各自的模型结果"),
        ("5", "回写", "标签、警示、名单"),
    ]
    for i, (n, a, b) in enumerate(loop):
        x = 64 + i * 360
        s.text(n, x, 812, 32, 32, 18, GOLD, bold=True)
        s.text(a, x + 36, 808, 250, 26, 16, WHITE, bold=True)
        s.text(b, x + 36, 836, 250, 22, 13, "C5D4E4")
        if i < 4:
            s.text("→", x + 300, 816, 40, 28, 18, GOLD, align="middle")
    s.text("回归的样本行是：NCR、阶段、停留天数、渠道、舱。口径用报表层已有的 rep_ncr_by_pax，不另起一个 NCR。图中的 18%、420 人是示例，不是这套平台已经跑出来的生产数。", 64, 868, 1760, 28, 14, "D5DDE6", valign="top")
    backs = [
        ("写回第 1 页", "三类标签和阶段写回已合并的行。挂起行仍不进样本。"),
        ("写回第 2 页", "营销部的客户集变成警示：今日必打、沉默、取消挽回。"),
        ("退回重洗", "技术部标出的冲突和挂起，第二天回到第 1 页再并一次。"),
    ]
    bw = (1840 - 64 - 16 * 2) / 3
    for i, (name, body) in enumerate(backs):
        x = 64 + i * (bw + 16)
        s.rect(x, 908, bw, 96, "12304F", rx=6)
        s.rect(x, 908, bw, 3, GOLD)
        s.text(name, x + 16, 920, bw - 32, 26, 15, GOLD, bold=True)
        s.text(body, x + 16, 950, bw - 32, 42, 14, WHITE, valign="top")
    footer(s, "使用：每月用新的 30/60/90/180 窗口重算。营销部的客户集回到第 2 页。技术部把洗不干净的行退回第 1 页。")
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
    <p>第一页只给后台：把多条身份洗成一个 VikingID，写上个人/身份、运营、营销 Lead。第二页给营销：梯度提升的 8 个叶，上面是 S1 到 S7，中间是电话、邮件、地址和警示。第三页把 30、60、90、180 天的转化和退化交回市场、财务、运营、营销、技术，再写回前两页。</p>
    <div class="bar">
      <a class="dl" href="viking-ml-three-diagrams.pptx" download>下载 PPT（3 页）</a>
      <a href="01-oneid-clean.svg">第 1 张 SVG</a>
      <a href="02-crm.svg">第 2 张 SVG</a>
      <a href="03-closed-loop.svg">第 3 张 SVG</a>
    </div>
  </header>
  <main>
    <figure>
      <img src="01-oneid-clean.svg" alt="OneID 后台清洗名单" />
      <figcaption>1 · 后台清洗。冲突没写完的行不进模型。三类标签写在名单上。</figcaption>
    </figure>
    <figure>
      <img src="02-crm.svg" alt="CRM 工作台，8 个动态叶和客人明细" />
      <figcaption>2 · 营销 CRM。左边 8 叶，上面 S1 到 S7，中间是要联系的人。</figcaption>
    </figure>
    <figure>
      <img src="03-closed-loop.svg" alt="转化、退化和五个部门的闭合" />
      <figcaption>3 · tenure 与退化。五个部门各拿一份结果，再写回清洗名单和 CRM。</figcaption>
    </figure>
  </main>
</body>
</html>
"""
    (OUT / "index.html").write_text(html, encoding="utf-8")

def write_pptx(slides):
    prs = Presentation()
    prs.slide_width = Emu(W * EMU)
    prs.slide_height = Emu(H * EMU)
    prs.core_properties.title = "Viking Data Platform · 三页"
    prs.core_properties.subject = "OneID 清洗、CRM 八叶、转化与退化的闭合"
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
    write_html()


if __name__ == "__main__":
    main()
