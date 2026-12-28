#!/usr/bin/env python3
"""Widescreen deck: six data-platform modules mapped to the CDH AWS architecture."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Inches, Pt

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "docs" / "aws-cdh-modules"
ARCH = OUT_DIR / "architecture.png"
CROP_DIR = OUT_DIR / "crops"
PPTX = OUT_DIR / "六大功能模块-AWS架构解读.pptx"
BG = Path("/tmp/aws-cdh-bg.png")

FONT = "Microsoft YaHei"
W, H = 13.333333, 7.5

BG_HEX = "070B14"
CARD = "10192C"
CARD2 = "162238"
LINE = "2A3A55"
WHITE = "F5F8FC"
MUTED = "93A4BB"
ORANGE = "FF9900"
CYAN = "3EE0FF"
VIOLET = "A99BFF"
GREEN = "3DDC97"
GOLD = "F0C36A"
PINK = "FF7A9A"
BLUE = "5B8CFF"

MODULE_COLORS = {
    "01": CYAN,
    "02": ORANGE,
    "03": VIOLET,
    "04": GREEN,
    "05": GOLD,
    "06": BLUE,
}


def rgb(value):
    value = value.lstrip("#")
    return RGBColor(int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16))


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


def add_text(slide, text, x, y, w, h, size, color=WHITE, bold=False, align="left", valign="top", spacing=1.0):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = True
    tf.auto_size = None
    tf.margin_left = Emu(0)
    tf.margin_right = Emu(0)
    tf.margin_top = Emu(0)
    tf.margin_bottom = Emu(0)
    anchor = {"top": MSO_ANCHOR.TOP, "middle": MSO_ANCHOR.MIDDLE, "bottom": MSO_ANCHOR.BOTTOM}[valign]
    tf.paragraphs[0].alignment = {"left": PP_ALIGN.LEFT, "center": PP_ALIGN.CENTER, "right": PP_ALIGN.RIGHT}[align]
    # valign via anchor
    tf._txBody.bodyPr.set("anchor", {"top": "t", "middle": "ctr", "bottom": "b"}[valign])
    lines = str(text).split("\n")
    for i, line in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = {"left": PP_ALIGN.LEFT, "center": PP_ALIGN.CENTER, "right": PP_ALIGN.RIGHT}[align]
        p.line_spacing = spacing
        run = p.add_run()
        set_run(run, line, size, color, bold)
    return box


def rect(slide, x, y, w, h, fill, line=None, radius=False):
    shape = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE if radius else MSO_SHAPE.RECTANGLE,
        Inches(x),
        Inches(y),
        Inches(w),
        Inches(h),
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = rgb(fill)
    if line:
        shape.line.color.rgb = rgb(line)
        shape.line.width = Pt(1)
    else:
        shape.line.fill.background()
    if radius:
        # tighten corner
        try:
            shape.adjustments[0] = 0.08
        except Exception:
            pass
    # no shadow
    sppr = shape._element.spPr
    effect = sppr.find(qn("a:effectLst"))
    if effect is not None:
        sppr.remove(effect)
    return shape


def bg(slide):
    slide.shapes.add_picture(str(BG), Inches(0), Inches(0), Inches(W), Inches(H))
    rect(slide, 0, 0, W, 0.06, ORANGE)


def footer(slide, page, total, section):
    rect(slide, 0.48, 7.18, 12.38, 0.01, LINE)
    add_text(slide, section, 0.48, 7.22, 8.2, 0.24, 10, MUTED, valign="middle")
    add_text(slide, "讲稿见备注", 8.6, 7.22, 2.2, 0.24, 10, MUTED, align="right", valign="middle")
    add_text(slide, f"{page:02d}  /  {total:02d}", 10.9, 7.22, 1.95, 0.24, 10, ORANGE, align="right", valign="middle")


def notes(slide, text):
    frame = slide.notes_slide.notes_text_frame
    frame.text = text.strip()


def kicker(slide, text, color=ORANGE):
    add_text(slide, text, 0.48, 0.22, 10.5, 0.28, 11, color, bold=True, valign="middle")


def title(slide, text, y=0.48, size=28):
    add_text(slide, text, 0.48, y, 12.3, 0.5, size, WHITE, bold=True, valign="middle")


def subtitle(slide, text, y=1.02):
    add_text(slide, text, 0.48, y, 12.3, 0.36, 14, MUTED, valign="middle")


def chip(slide, text, x, y, w, fill, color=WHITE):
    rect(slide, x, y, w, 0.32, fill, radius=True)
    add_text(slide, text, x, y, w, 0.32, 11, color, bold=True, align="center", valign="middle")


def card(slide, x, y, w, h, fill=CARD, line=LINE):
    return rect(slide, x, y, w, h, fill, line, radius=True)


def make_background():
    img = Image.new("RGB", (1920, 1080), (7, 11, 20))
    glow = Image.new("RGB", (1920, 1080), (7, 11, 20))
    draw = ImageDraw.Draw(glow)
    draw.ellipse((1180, -280, 2100, 520), fill=(48, 28, 8))
    draw.ellipse((-260, 620, 620, 1280), fill=(8, 36, 52))
    glow = glow.filter(ImageFilter.GaussianBlur(90))
    img = Image.blend(img, glow, 0.55)
    overlay = ImageDraw.Draw(img, "RGBA")
    for x in range(0, 1920, 48):
        overlay.line((x, 0, x, 1080), fill=(255, 255, 255, 10))
    for y in range(0, 1080, 48):
        overlay.line((0, y, 1920, y), fill=(255, 255, 255, 8))
    img.save(BG, "PNG")


def blank(prs):
    return prs.slides.add_slide(prs.slide_layouts[6])


TOTAL = 20


def slide_cover(prs):
    s = blank(prs)
    bg(s)
    rect(s, 0, 0, 0.12, H, ORANGE)
    add_text(s, "AWS  DATA  PLATFORM    ·    25  MINUTES", 0.62, 1.35, 10, 0.32, 13, ORANGE, bold=True)
    add_text(s, "六大功能模块", 0.62, 1.85, 12, 0.85, 48, WHITE, bold=True)
    add_text(s, "对照现有 CDH 架构，按模块讲清能力落点、产品优势与技术含量", 0.62, 2.8, 11.5, 0.42, 18, "D5DEEA")
    items = [
        ("01", "数据集成"),
        ("02", "数仓规划与建模"),
        ("03", "数据开发"),
        ("04", "算法开发"),
        ("05", "数据服务与资产"),
        ("06", "公共底座"),
    ]
    for i, (num, name) in enumerate(items):
        x = 0.62 + (i % 3) * 4.05
        y = 3.7 + (i // 3) * 1.05
        card(s, x, y, 3.85, 0.88)
        rect(s, x, y, 0.08, 0.88, MODULE_COLORS[num])
        add_text(s, num, x + 0.28, y + 0.14, 0.7, 0.58, 20, MODULE_COLORS[num], bold=True, valign="middle")
        add_text(s, name, x + 1.05, y + 0.14, 2.5, 0.58, 18, WHITE, bold=True, valign="middle")
    add_text(s, "页面只保留要点。完整讲解、案例口径与时间分配写在每页备注。", 0.62, 6.05, 10, 0.32, 13, MUTED)
    add_text(s, "CDH  ·  SRC / PREP / SEM    ·    STREAM + BATCH    ·    GLUE / EMR    ·    S3 + REDSHIFT", 0.62, 6.55, 12, 0.28, 11, "7F90A8")
    notes(
        s,
        """【时间】约 40 秒。
【开场】各位好。接下来 25 分钟，按六大功能模块介绍这套数据平台。对照材料是当前这张 AWS 架构图。页面只放要点，完整讲稿在备注里。请打开「视图 → 备注」对照讲解。
【口径】已经现场演示过的界面，只指出它落在架构的哪一层、由哪个 AWS 产品承载，不重复操作。尚未展开的能力，用一条典型数据路径说明。
【图怎么读】先记住四个名字：CDH 是数据枢纽；SRC、Prep、SEM 是三层；Stream 与 Batch 是两条入湖通道；Glue 与 EMR 按算力分流，S3 湖与 Redshift 组成加速层。
【收一句】这套架构的技术含量，在于把接入、分层、算力、湖仓加速和血缘质量做成可复用蓝图，而不是一次性脚本。""",
    )


def slide_agenda(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "RUN OF SHOW")
    title(s, "25 分钟怎么讲")
    subtitle(s, "已演示的功能点到架构落点。其余能力用典型路径补齐，每块只讲判断标准。")
    rows = [
        ("04′", "开场与读图", "全图、两处放大，再收成五条主线", ORANGE),
        ("04′", "01  数据集成", "有界 / 无界接入，批量与增量，结构化与文件", CYAN),
        ("03.5′", "02  数仓规划与建模", "SRC / Prep / SEM，维度与指标，版本可追溯", ORANGE),
        ("03.5′", "03  数据开发", "蓝图、SQL 与 Python、分流计算、发布运维", VIOLET),
        ("03′", "04  算法开发", "特征来自 SEM，训练部署接在湖仓之上", GREEN),
        ("03′", "05  数据服务与资产", "目录、指标出口、服务入口、权限与配额", GOLD),
        ("03′", "06  公共底座", "血缘、质量、压缩、PII 分流、运维闭环", BLUE),
        ("01′", "收束", "一条案例把六块串起来", WHITE),
    ]
    for i, (mins, name, desc, color) in enumerate(rows):
        y = 1.52 + i * 0.66
        card(s, 0.48, y, 12.38, 0.58)
        add_text(s, mins, 0.68, y, 1.15, 0.58, 16, color, bold=True, valign="middle")
        add_text(s, name, 2.0, y, 3.3, 0.58, 15, WHITE, bold=True, valign="middle")
        add_text(s, desc, 5.4, y, 7.2, 0.58, 14, "C5D0DE", valign="middle")
    footer(s, 2, TOTAL, "讲解节奏")
    notes(
        s,
        """【时间】约 40 秒，用来对齐听众预期。开场含全图和两页放大，合计约 4 分钟。
【讲法】先报总时长 25 分钟，再说明页面和备注的分工：投屏看结构，备注给讲者。
【已演示】如果前面已经演示过接入控制台、作业列表或质量报告，这里只说「该能力落在数据集成 / 公共底座，由 Glue 蓝图承载」，随即进入架构判断。
【未演示】算法开发、指标 API 配额、行列权限，图上没有完整画出产品界面。讲解时明确说：数据底座已经在图中，服务化与机器学习按 AWS 承接能力补齐。
【评委常问】为什么有的模块图上组件少？答：这张图是 CDH 入湖与分层加工的运行架构。六大模块是平台能力视图。二者用「落点 + 承接」对齐，不把未画出的产品说成已经画在图上。
【时间纪律】每模块结束时用一句话收口，避免在单张图上展开全部组件名。""",
    )


def slide_architecture(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "CURRENT ARCHITECTURE")
    title(s, "现有 AWS 架构：先看全局，再拆模块", size=26)
    # Source diagram is 1439x885. Height is the constraint on a 16:9 slide.
    img_h = 5.72
    img_w = img_h * 1439 / 885
    img_x = (W - img_w) / 2
    rect(s, img_x - 0.06, 1.16, img_w + 0.12, img_h + 0.12, "0B1220", LINE)
    s.shapes.add_picture(str(ARCH), Inches(img_x), Inches(1.22), Inches(img_w), Inches(img_h))
    footer(s, 3, TOTAL, "架构全图")
    notes(
        s,
        """【时间】约 40 秒。此页建议全屏看图，不要逐个念组件名。
【指图顺序】
1. 顶部问题：「Which blueprint helps me to get my data into CDH?」平台用蓝图回答接入，而不是为每个源系统单独写一条链路。
2. 菱形 data type：左边 unbounded，例子是 Kafka、Kinesis、SNS；右边 bounded，例子是 Oracle、PostgreSQL、MySQL。
3. 中间三条蓝色横条：上 SRC，中 Prep，下 SEM，都落在 S3。右侧对应三层 Redshift，由 cdec-dataset-lakehouse 做 Sync Data。
4. 层间有两个菱形 cpu/memory demand：intermediate 走 Glue，high 走 EMR。
5. 左侧 Efficiency / Quality，以及贯穿各层的绿色 Data Lineage，是公共底座。
6. 右上图例：紫色 Terraform，黄色 python/java，绿色血缘；AMI URL 与 Functions Info Url 是平台入口。
【AWS 判断】存储与计算分离。S3 承担持久层，Glue 承担中等规模托管 Spark，EMR 承担高 CPU / 内存作业，Redshift 承担高并发语义查询。这是湖仓一体，而不是把所有查询都压在一个引擎上。
【提醒】原图字号较小。下一页放大接入区，再下一页放大三层、算力分流和 Redshift 加速。需要核对蓝图名称时，优先看这两页。""",
    )


def place_diagram(slide, path, top, max_h, max_w=12.36):
    with Image.open(path) as im:
        px_w, px_h = im.size
    aspect = px_w / px_h
    img_h = max_h
    img_w = img_h * aspect
    if img_w > max_w:
        img_w = max_w
        img_h = img_w / aspect
    img_x = (W - img_w) / 2
    img_y = top + (max_h - img_h) / 2
    rect(slide, img_x - 0.05, img_y - 0.05, img_w + 0.1, img_h + 0.1, "0B1220", LINE)
    slide.shapes.add_picture(str(path), Inches(img_x), Inches(img_y), Inches(img_w), Inches(img_h))


def save_crops():
    CROP_DIR.mkdir(parents=True, exist_ok=True)
    with Image.open(ARCH) as im:
        im.crop((0, 0, 1439, 412)).save(CROP_DIR / "ingest.png")
        im.crop((250, 300, 1439, 885)).save(CROP_DIR / "layers.png")


def slide_architecture_ingest(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "CURRENT ARCHITECTURE  ·  INGEST")
    title(s, "接入区放大：先分有界和无界，再进入 SRC", size=26)
    place_diagram(s, CROP_DIR / "ingest.png", 1.16, 4.55)
    chips = [
        (0.48, "无界", "Kafka、Kinesis 入湖，轻量事件走 Lambda", CYAN),
        (4.62, "有界", "库表 upsert、全量装载，文件单独入湖", ORANGE),
        (8.76, "终点", "各路径先落到 CDH SRC，并留下血缘", GREEN),
    ]
    for x, name, desc, color in chips:
        card(s, x, 5.86, 3.96, 1.12)
        rect(s, x, 5.86, 0.08, 1.12, color)
        add_text(s, name, x + 0.22, 5.96, 3.5, 0.32, 14, color, bold=True)
        add_text(s, desc, x + 0.22, 6.32, 3.55, 0.5, 12, "D5DEEA")
    footer(s, 4, TOTAL, "架构放大 · 接入")
    notes(
        s,
        """【时间】约 25 秒。此页只指路径，组件细节留到数据集成。
【指图】顶部问题仍是选哪条蓝图入湖。菱形左边是 unbounded：Kafka、Kinesis、SNS。右边是 bounded：Oracle、PostgreSQL、MySQL。
【无界】Kafka 侧能看到 streaming-kafka、realtime-kafka，以及 kafka importer。Kinesis 侧是 Kinesis-to-cdh，再由 kinesis forwarder 转发。轻量事件走 lambda blueprint。运行时图标分别是 ECS、Glue、Lambda。
【有界】库表四条蓝图并列：ecs-db-ingest、glue-db-ingest-upsert、glue-db-ingest、glue-file-ingest-ngpii。文件和文档走最后一条，不和库表增量混用。
【分级】箭头上写着 PII+ and PII。敏感库与 ngpii 库在入口分开，后续质量和血缘仍按同一张表追踪。
【落点】这些路径最终都落到 CDH SRC Layer。右上图例说明紫色是 Terraform，黄色是 python/java 库，绿色是 Data Lineage。
【过渡】接入完成只是第一跳。下一页看数据如何从 SRC 走到 SEM，并同步到 Redshift。""",
    )


def slide_architecture_layers(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "CURRENT ARCHITECTURE  ·  LAYERS")
    title(s, "分层放大：三层沉淀，双引擎加工，湖仓加速", size=26)
    place_diagram(s, CROP_DIR / "layers.png", 1.18, 5.78)
    footer(s, 5, TOTAL, "架构放大 · 分层")
    notes(
        s,
        """【时间】约 30 秒。建模、开发和湖仓加速都从这页指回去。
【三层】上 SRC，中 Prep，下 SEM，都在 S3。右侧同名三层在 Redshift。每一层旁边都有 cdec-dataset-lakehouse，箭头写着 Sync Data 和 acceleration。
【微批】SRC 到 Prep、Prep 到 SEM 的左侧，是 streaming blueprints 的 cdh-to-cdh，以及 json-to-parquet。Lambda 图标说明这条路径按短周期推进，适合流式和半结构化数据落成列式文件。
【算力】批量路径有 cpu/memory demand 菱形。intermediate 走 Glue：prepared 模块。high 走 EMR：Prep 用 emr-prepared，SEM 用 emr-semantic。同一层逻辑，两种运行时。
【加速】底部 cdec-dataset-acceleration-sync-redshift 从 SEM 重刷 Redshift。S3 保存可重放的分层结果，Redshift 承担高并发语义查询。查询副本可以从湖上重建，不必把仓内数据当成唯一副本。
【底座提示】各加工块旁边的绿色 Data Lineage，说明血缘跟着层间作业走，而不是事后补画。
【过渡】下一页把这些区域收成五条读图主线。""",
    )


def slide_five_lines(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "HOW TO READ THE MAP")
    title(s, "读懂这张图，只需五条主线")
    subtitle(s, "后面六个模块，都挂在这五条主线上。")
    lines = [
        ("01", "入口分流", "有界与无界分开接入。流走 Kafka、Kinesis、SNS；批走库表与文件。", CYAN),
        ("02", "蓝图复用", "紫色是 Terraform，黄色是 python / java 库。接入和加工都按蓝图复制。", VIOLET),
        ("03", "三层沉淀", "SRC 保留源貌，Prep 完成清洗对齐，SEM 形成可消费的语义数据。", ORANGE),
        ("04", "算力分流", "cpu / memory 为 intermediate 时用 Glue，为 high 时用 EMR。", GREEN),
        ("05", "湖仓加速", "S3 保存开放分层数据，Redshift 承接同步后的加速查询。", GOLD),
    ]
    for i, (num, name, desc, color) in enumerate(lines):
        y = 1.55 + i * 1.02
        card(s, 0.48, y, 12.38, 0.92)
        rect(s, 0.48, y, 0.1, 0.92, color)
        add_text(s, num, 0.78, y, 0.8, 0.92, 20, color, bold=True, valign="middle")
        add_text(s, name, 1.7, y + 0.12, 2.4, 0.66, 18, WHITE, bold=True, valign="middle")
        add_text(s, desc, 4.2, y + 0.12, 8.3, 0.68, 15, "D5DEEA", valign="middle")
    footer(s, 6, TOTAL, "读图主线")
    notes(
        s,
        """【时间】约 55 秒。全图和两页放大已经看过，这里把它们收成骨架，后面每个模块都回扣其中一条。
【主线 1】AWS 把流和批分成不同运行时。Kinesis 负责托管流；Kafka 消费者更适合放在 ECS 上长驻；库表批量与增量由 Glue 或 ECS 蓝图承担；文件由 Glue file ingest 承担。Lambda 适合事件触发和轻量转发。
【主线 2】蓝图的技术含量在于可复制。Terraform 固定网络、角色、存储和作业定义；python/java library 固定解析、PII 处理、格式转换。新源系统优先选已有蓝图，减少分叉。
【主线 3】三层对应数仓建模。SRC 解决「进得来、对得上源」；Prep 解决「干净、一致」；SEM 解决「业务能直接用」。Redshift 三层与 S3 三层同名，说明加速层没有另起一套口径。
【主线 4】同一层加工不绑定单一引擎。中等作业用 Glue 无服务器 Spark，按作业计费；高 CPU / 内存作业用 EMR，便于选择实例族和并行度。这是成本与性能的显式开关。
【主线 5】Lakehouse 箭头写着 acceleration，底部还有 cdec-dataset-acceleration-sync-redshift。S3 是事实存储，Redshift 是加速副本。查询、指标和对外服务优先打在加速层。
【过渡】下一页把六大模块挂到这五条主线上。""",
    )


def slide_map(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "MODULE MAP")
    title(s, "六大模块，各自落在哪一段架构")
    headers = [("模块", 0.48, 2.3), ("图上落点", 2.85, 4.7), ("AWS 产品", 7.65, 5.2)]
    rect(s, 0.48, 1.28, 12.38, 0.46, "1A2740")
    for text, x, w in headers:
        add_text(s, text, x + 0.12, 1.28, w, 0.46, 13, ORANGE, bold=True, valign="middle")
    rows = [
        ("01  数据集成", "流批蓝图、Kafka / Kinesis、库表与文件入 SRC", "Kinesis · Glue · ECS · Lambda · S3", CYAN),
        ("02  数仓建模", "SRC / Prep / SEM，Lakehouse 同步 Redshift", "S3 · Glue Catalog · Redshift", ORANGE),
        ("03  数据开发", "python/java 库、json-to-parquet、Glue / EMR 分流", "Glue · EMR · Lambda · Terraform", VIOLET),
        ("04  算法开发", "特征取自 SEM 与 Lakehouse，高算力可回用 EMR", "SageMaker · EMR · S3", GREEN),
        ("05  服务与资产", "Redshift 语义层、AMI URL、Functions Info Url", "Redshift · API Gateway · Catalog", GOLD),
        ("06  公共底座", "Data Lineage、Quality、Compact、PII、ITSM", "Glue · CloudWatch · IAM · CloudTrail", BLUE),
    ]
    for i, (a, b, c, color) in enumerate(rows):
        y = 1.82 + i * 0.82
        fill = CARD if i % 2 == 0 else "0E1626"
        rect(s, 0.48, y, 12.38, 0.82, fill)
        rect(s, 0.48, y, 0.08, 0.82, color)
        add_text(s, a, 0.7, y, 2.15, 0.82, 13, WHITE, bold=True, valign="middle")
        add_text(s, b, 2.95, y, 4.55, 0.82, 13, "D5DEEA", valign="middle")
        add_text(s, c, 7.7, y, 4.95, 0.82, 13, color, valign="middle")
    footer(s, 7, TOTAL, "模块地图")
    notes(
        s,
        """【时间】约 40 秒。此页是目录，不要展开。
【讲法】手指从上往下扫：集成看上半张图，建模看三条横条和右侧 Redshift，开发看蓝图与 Glue/EMR 菱形，算法看 SEM 出口，服务看 Redshift 与右上角 URL，底座看左侧质量效率区和绿色血缘。
【图中已落位】集成、分层、开发引擎、血缘、质量、压缩、运维通知，都能在图上指出组件。
【承接补齐】算法开发的训练、模型版本和在线部署，图中没有 SageMaker 图标。数据服务的 API 配额，图中给出了入口 URL，完整的网关、鉴权和配额由 API Gateway 承接。行列级权限由 Lake Formation 承接。讲解时说「承接」，并立刻回到图上已有的数据出口。
【过渡】从数据集成开始。这是图上组件最密的一块，也是后面各层的入口。""",
    )


def slide_ingest_overview(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "01    数据集成", CYAN)
    title(s, "先判断数据类型，再选择入湖蓝图")
    subtitle(s, "图上的问题是：哪一条蓝图，能把我的数据送进 CDH。")
    blocks = [
        ("无界流", "Kafka · Kinesis · SNS", "长驻消费放 ECS，托管流转发走 Kinesis 蓝图，轻量事件走 Lambda。", "蓝图：kafka importer、Kinesis-to-cdh、lambda blueprint", CYAN),
        ("有界库表", "Oracle · PostgreSQL · MySQL", "ECS 承担库表接入，Glue 承担批量装载与 upsert 增量。", "蓝图：ecs-db-ingest、glue upsert、glue db ingest", ORANGE),
        ("文件与文档", "file ingest · json-to-parquet", "文件蓝图入湖，半结构化 JSON 在微批中落成 Parquet。", "文档与报文先入湖，再转成列式文件供下游扫描。", VIOLET),
        ("敏感分级", "PII / PII+ 与 ngpii", "敏感路径与非敏感库分开。入湖前先分流，后续层沿用同一标记。", "处理库分开后，质量和血缘仍按同一张表追踪。", GREEN),
    ]
    for i, (name, meta, desc, extra, color) in enumerate(blocks):
        x = 0.48 + (i % 2) * 6.4
        y = 1.62 + (i // 2) * 2.45
        card(s, x, y, 6.15, 2.28)
        rect(s, x, y, 6.15, 0.08, color)
        add_text(s, name, x + 0.28, y + 0.24, 5.6, 0.38, 20, WHITE, bold=True)
        add_text(s, meta, x + 0.28, y + 0.68, 5.6, 0.32, 14, color, bold=True)
        add_text(s, desc, x + 0.28, y + 1.08, 5.6, 0.58, 14, "D5DEEA")
        add_text(s, extra, x + 0.28, y + 1.70, 5.6, 0.38, 12, MUTED)
    footer(s, 8, TOTAL, "01  数据集成")
    notes(
        s,
        """【时间】本模块合计约 4 分钟，本页约 90 秒。
【要点】数据集成的第一判断不是选产品名，而是判断数据有没有边界。
【无界】图上 unbounded 列举 Kafka、Kinesis、SNS。Kafka 导入模块是 cdh-kafka-importer-module，运行时画了 ECS 与 Glue。Kinesis 路径是 cdec-streaming-blueprint（Kinesis-to-cdh），再经 cdec-kinesis-forwarder-blueprint，由 Lambda 转发。实时数据集是 cdec-dataset-streaming-kafka 与 cdec-dataset-realtime-kafka。Lambda 蓝图 cdec-lambda-blueprint 承接轻量无界事件。
【有界】bounded 列举 Oracle、PostgreSQL、MySQL。对应 cdec-ecs-db-ingest-blueprint、cdec-glue-db-ingest-blueprint-upsert、cdec-glue-db-ingest-blueprint-ngpii。
【文件】cdh-glue-file-ingest-ngpii 处理文件入湖。文档类、报文类数据通常先以文件或 JSON 进入，再在层间转换成列式格式。
【已演示】若已演示某个接入向导，这里只补一句：向导背后是按数据类型匹配蓝图，成功标准是数据进入 SRC，并且留下 Data Lineage。
【AWS 优势】Kinesis 提供托管分片、保留与重放；Glue 提供托管 Spark 与作业书签，适合批量和增量；ECS 适合长时间拉取；Lambda 按调用计费，适合短任务；S3 把接入结果与后续计算拆开。源系统抖动时，湖里已落地的数据仍然可重跑。""",
    )


def slide_ingest_detail(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "01    数据集成", CYAN)
    title(s, "批量、增量、流式，三条路径都回到 SRC")
    # three columns
    cols = [
        (CYAN, "流式与准实时", [
            "Kafka importer 持续写入",
            "Kinesis to CDH 托管接入",
            "Lambda forwarder 做转发",
            "realtime kafka 数据集承接实时主题",
        ]),
        (ORANGE, "批量与增量", [
            "ECS DB ingest 做库表接入",
            "Glue upsert 承接增量合并",
            "Glue ngpii 承接非敏感批量",
            "file ingest 承接文件批次",
        ]),
        (VIOLET, "入湖后的第一跳", [
            "统一落到 S3 · CDH SRC",
            "json-to-parquet 进入微批",
            "cdh-to-cdh 做层间推进",
            "每条路径保留 Data Lineage",
        ]),
    ]
    for i, (color, name, items) in enumerate(cols):
        x = 0.48 + i * 4.25
        card(s, x, 1.5, 4.05, 4.35)
        rect(s, x, 1.5, 4.05, 0.08, color)
        add_text(s, name, x + 0.22, 1.72, 3.6, 0.42, 18, WHITE, bold=True)
        for j, item in enumerate(items):
            y = 2.38 + j * 0.78
            rect(s, x + 0.26, y + 0.08, 0.12, 0.12, color)
            add_text(s, item, x + 0.52, y, 3.28, 0.32, 14, "D5DEEA", valign="middle")
    add_text(s, "技术含量：接入与计算解耦。SRC 成为可重放、可核对、可向下游重跑的事实层。", 0.48, 6.0, 12.3, 0.36, 14, GOLD)
    footer(s, 9, TOTAL, "01  数据集成")
    notes(
        s,
        """【时间】约 2 分钟。
【流式】Kafka 路径解决已有消息总线入湖。Kinesis 路径解决 AWS 托管流。SNS 一类通知型无界数据，适合 Lambda 蓝图，而不是拉起长作业。ECS 的价值是稳定消费、可控并发和自定义依赖；Lambda 的价值是事件到达即执行、空闲不计计算费用。
【批量】全量适合首次装载或小表。图上单独画出 upsert 蓝图，说明增量是一等公民：按主键合并新增与变更，避免每天重拉全库。Glue 作业可结合书签记录已处理位置，重跑时减少重复扫描。
【文件与文档】结构化库表走 DB 蓝图。文件、日志、报文走 file ingest。层间 cdec-python-glueprints（json-to-parquet）把半结构化文档落成列式 Parquet，后续 Glue、EMR、Redshift Spectrum 都能按列读取，扫描量下降。
【PII】箭头标注 PII+ and PII，库名出现 ngpii。讲解时说明：敏感与非敏感在接入阶段分流，处理库不混用。这是集成模块里的合规设计，细节放到公共底座展开。
【典型案例】订单库 MySQL 每 15 分钟 upsert 进入 SRC；点击流经 Kinesis 进入 realtime 数据集；合同附件走 file ingest。三条路径都先在 SRC 对账行数与时间戳，再进入 Prep。
【优势收口】同一套 SRC 契约，让流、批、文件在下游用同一种方式被加工。""",
    )


def slide_warehouse(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "02    数仓规划与建模", ORANGE)
    title(s, "三层同名：湖上建模，仓上加速")
    layers = [
        ("SRC", "源层", "保持源系统粒度与到达批次。先可追溯，再进入清洗。", "建模动作：保留源键、批次和到达时间。", "S3 事实层  +  Redshift SRC", CYAN),
        ("PREP", "准备层", "清洗、对齐、主键与口径标准化。流批在这里汇合。", "建模动作：统一实体键，去掉源系统方言。", "Glue / EMR 加工后回写 S3", VIOLET),
        ("SEM", "语义层", "面向主题、维度和指标。供给分析、API 和特征。", "建模动作：一致性维度只在这一层发布。", "Redshift SEM 承接加速查询", ORANGE),
    ]
    for i, (code, name, desc, action, foot, color) in enumerate(layers):
        x = 0.48 + i * 4.25
        card(s, x, 1.52, 4.05, 3.55)
        add_text(s, code, x + 0.24, 1.7, 3.55, 0.36, 14, color, bold=True)
        add_text(s, name, x + 0.24, 2.08, 3.55, 0.46, 26, WHITE, bold=True)
        add_text(s, desc, x + 0.24, 2.68, 3.55, 0.85, 14, "D5DEEA")
        add_text(s, action, x + 0.24, 3.58, 3.55, 0.7, 13, MUTED)
        add_text(s, foot, x + 0.24, 4.40, 3.55, 0.42, 13, color)
    card(s, 0.48, 5.22, 12.38, 1.7)
    add_text(s, "建模要点", 0.72, 5.38, 2.2, 0.32, 14, ORANGE, bold=True)
    add_text(s, "维度放在 SEM，事实保留可加总粒度。指标只在语义层定义一次，湖仓共用同一口径。Sync Data 同步各层，湖仓层次同名。", 0.72, 5.78, 11.9, 0.9, 15, "D5DEEA")
    footer(s, 10, TOTAL, "02  数仓规划与建模")
    notes(
        s,
        """【时间】本模块约 3.5 分钟，本页约 2 分钟。
【分层】图上 S3 三条蓝条分别是 CDH SRC Layer、CDH Prep Layer、CDH SEM Layer。右侧 Redshift 同样是这三层。这是规划结果，不是存储偶然分层。
【SRC】接入作业的终点。保留源键、批次、到达时间。出了问题可以回到源貌核对，不必在语义层反推。
【Prep】流式路径通过 cdh-streaming-blueprints（cdh-to-cdh）和 json-to-parquet 从 SRC 推到 Prep，再推到 SEM。批量路径在层间按 cpu/memory 选择 Glue 或 EMR。Prep 的 prepared 模块负责把源结构变成一致实体。
【SEM】semantic 蓝图产出面向消费的数据。SEM 是指标、数据集市和特征的稳定出口。
【维度建模】建议在 SEM 固化一致性维度，例如客户、产品、组织、日期。事实表保留业务过程粒度。跨主题指标引用同一维度，避免每个报表私自翻译编码。
【指标复用】指标定义放在 SEM，名称、公式、时间粒度和过滤条件只维护一份。Redshift 视图、API 和算法特征都引用这份定义。
【湖仓】cdec-dataset-lakehouse 出现在每一层，旁边同时有 Glue 与 Redshift 图标。含义是：目录和加工在 Glue，加速查询在 Redshift，数据仍能回到开放的 S3 分层。
【已演示】若已演示某张主题表，只说明它属于 SEM，以及它由哪一层同步而来。""",
    )


def slide_warehouse_version(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "02    数仓规划与建模", ORANGE)
    title(s, "模型可发布，也必须可回到上一版")
    items = [
        ("01", "蓝图即模型版本", "Terraform 记录层、表、作业和权限。一次合并请求对应一版可部署模型。", VIOLET),
        ("02", "目录即元数据版本", "Glue Data Catalog 保存库表结构。结构变更先改目录，再放行下游作业。", CYAN),
        ("03", "同步即发布动作", "Lakehouse 的 Sync Data 把通过校验的分层结果送到 Redshift 同名层。", ORANGE),
        ("04", "加速可重建", "底部 acceleration-sync-redshift 可从 SEM 重刷加速层，查询副本服从湖上事实。", GOLD),
    ]
    for i, (num, name, desc, color) in enumerate(items):
        y = 1.5 + i * 1.25
        card(s, 0.48, y, 12.38, 1.12)
        add_text(s, num, 0.72, y, 0.8, 1.12, 18, color, bold=True, valign="middle")
        add_text(s, name, 1.7, y + 0.14, 10.7, 0.36, 16, WHITE, bold=True)
        add_text(s, desc, 1.7, y + 0.54, 10.7, 0.42, 14, "C5D0DE")
    footer(s, 11, TOTAL, "02  数仓规划与建模")
    notes(
        s,
        """【时间】约 90 秒。
【版本管理】图上把 Terraform 与 python/java 代码分成两类资产。模型版本至少包含三件事：表结构、加工逻辑、授权。Terraform 适合管结构和授权，代码库适合管加工逻辑，二者一起评审、一起发布。
【目录】Glue Data Catalog 是这套架构里最合适的模型登记处。Glue、EMR、Redshift Spectrum 都能读取同一份表定义。模型变更如果只改了某一个引擎里的本地表，湖仓口径会立刻分叉。
【发布顺序】先更新 S3 分层与目录，质量检查通过后，再 Sync Data 到 Redshift。Redshift 是加速层，回滚时可以从 S3 重同步，而不必把仓内数据当成唯一副本。
【指标复用】一个指标只绑定一个 SEM 对象。若业务要新口径，新增版本并保留旧口径的生效区间，避免历史报表被悄悄改写。
【技术补强，讲解时标明是建议】若分层表采用 Apache Iceberg，可以获得快照、时间旅行和更稳妥的模式演进。S3 本身提供持久存储；表格式决定模型版本能不能按快照回看。当前附图没有标注表格式，因此只作为规划建议，不说成图中已实现。
【Redshift 优势】列式存储、结果缓存、并发扩展，适合 SEM 上的固定报表和指标查询。Spectrum 或湖仓查询则可在需要时直接访问 S3，避免把低频明细全部搬进仓。
【收口】数仓规划的完成标准：层次清楚、指标单一、版本可回退、加速层可重建。""",
    )


def slide_dev(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "03    数据开发", VIOLET)
    title(s, "开发单元是蓝图，计算引擎按负载选择")
    left = [
        ("可视化", "Glue Studio 把接入与转换收成可审阅的作业图。"),
        ("SQL", "Redshift 与湖上查询承担语义层开发和核对。"),
        ("Python / Java", "图中黄色资产是共享库，蓝图复用同一套处理逻辑。"),
        ("Terraform", "作业、角色、存储和触发器与代码一起发布。"),
    ]
    for i, (name, desc) in enumerate(left):
        y = 1.5 + i * 1.25
        card(s, 0.48, y, 6.3, 1.12)
        add_text(s, name, 0.72, y + 0.14, 5.85, 0.32, 16, VIOLET, bold=True)
        add_text(s, desc, 0.72, y + 0.52, 5.85, 0.44, 13, "D5DEEA")
    card(s, 7.0, 1.5, 5.85, 5.0)
    add_text(s, "算力分流", 7.24, 1.7, 5.4, 0.36, 16, ORANGE, bold=True)
    add_text(s, "cpu / memory demand", 7.24, 2.12, 5.4, 0.3, 13, MUTED)
    rect(s, 7.24, 2.64, 5.35, 1.35, "132033", radius=True)
    add_text(s, "intermediate", 7.44, 2.76, 5.0, 0.32, 14, CYAN, bold=True)
    add_text(s, "Glue 托管 Spark\nprepared 模块，按作业运行", 7.44, 3.12, 5.0, 0.7, 14, WHITE)
    rect(s, 7.24, 4.16, 5.35, 1.35, "132033", radius=True)
    add_text(s, "high", 7.44, 4.28, 5.0, 0.32, 14, ORANGE, bold=True)
    add_text(s, "EMR\nprepared 与 semantic 重作业", 7.44, 4.64, 5.0, 0.7, 14, WHITE)
    add_text(s, "同一层逻辑，两种运行时。", 7.24, 5.7, 5.35, 0.4, 13, GOLD)
    footer(s, 12, TOTAL, "03  数据开发")
    notes(
        s,
        """【时间】本模块约 3.5 分钟，本页约 2 分钟。
【可视化】评价要求包含可视化开发。AWS 侧对应 Glue Studio：用可视化节点表达源、转换和目标，同时仍能落到可版本管理的作业。适合标准接入和轻转换。复杂逻辑回到 Python 或 Scala，不强迫所有开发都画布化。
【SQL】数据开发不只写 Spark。Prep 与 SEM 的核对、指标试算，优先用 SQL 在 Redshift 或对 S3 的湖查询完成。SQL 结果更容易被分析师复验。
【Python 与 Java】图例把 python/java code 标成黄色。共享库包括 cdec-python-library、cdec-python-library-ngpii、cdec-python-glueprints。开发者编写的是蓝图参数和业务规则，解析、格式和敏感处理留在库里。
【分流】SRC 到 Prep 的批量路径、Prep 到 SEM 的批量路径，都有 cpu/memory demand 菱形。intermediate 进入 cdh-glue-prepared-module；high 在 Prep 进入 cdh-emr-prepared-blueprint，在 SEM 进入 cdh-emr-semantic-blueprint。
【Glue 优势】无服务器，不必管理集群；与 Data Catalog 一体；适合中等规模、频繁但单次不重的作业。
【EMR 优势】可选择计算、内存优化实例，控制并行度和运行时；适合宽表关联、大规模重分区和高内存语义加工。同一套 Spark 语义，迁移成本可控。
【已演示】若已打开某个作业编辑器，只补一句它属于哪条蓝图、最终写入哪一层。""",
    )


def slide_dev_ops(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "03    数据开发", VIOLET)
    title(s, "编排、测试、发布、调度、运维是一条链")
    steps = [
        ("编排", "微批与层间作业按依赖推进。跨 Glue、EMR、Redshift 的长链路，用工作流或 MWAA 串起来。"),
        ("测试", "入层前后核对行数、主键和分区。质量蓝图不通过，数据停在当前层。"),
        ("发布", "Terraform 变更与代码库变更一起评审。先到非生产层验证，再同步加速层。"),
        ("调度", "流式长驻，批量按窗口，微批按短周期。Lambda 与 Glue 承接不同触发方式。"),
        ("运维", "失败进入 ITSM。Teams 通知蓝图把异常送到值班通道，血缘用于定位下游影响。"),
    ]
    for i, (name, desc) in enumerate(steps):
        y = 1.48 + i * 1.05
        card(s, 0.48, y, 12.38, 0.95)
        rect(s, 0.48, y, 0.1, 0.95, VIOLET)
        add_text(s, f"0{i+1}", 0.78, y, 0.7, 0.95, 16, VIOLET, bold=True, valign="middle")
        add_text(s, name, 1.6, y, 1.5, 0.95, 16, WHITE, bold=True, valign="middle")
        add_text(s, desc, 3.2, y, 9.3, 0.95, 14, "D5DEEA", valign="middle")
    footer(s, 13, TOTAL, "03  数据开发")
    notes(
        s,
        """【时间】约 90 秒。
【编排】图上已经能看到依赖方向：接入到 SRC，SRC 到 Prep，Prep 到 SEM，SEM 再到 Redshift 加速。微批蓝图承担短周期层间推进。若一条链路同时包含 Glue、EMR、质量检查和 Redshift 同步，建议用托管工作流编排。Amazon MWAA 以 Python DAG 调度这些服务，并自动扩展工作者。Glue Workflows 适合主要节点都在 Glue 内的链路。讲解时说清：图中画出的是作业与层次，编排器是把这些作业按依赖跑起来的运行面。
【测试】测试不只是代码单测。数据开发的门禁是：分区齐全、主键唯一、与上游行数可解释、质量规则通过。cdh-data-quality-blueprint 就在图的左侧，开发发布应引用它。
【发布】紫色 Terraform 与黄色代码同时出现，说明发布对象包括基础设施。回滚时回退作业版本和同步批次，而不是在生产手工改脚本。
【调度】Kafka / Kinesis 消费是持续运行。库表 upsert 适合固定窗口。json-to-parquet 微批适合分钟级。Redshift 同步放在质量通过之后，避免把未校验数据送进加速层。
【运维】左侧 ITSM 区有 cdh-itsm-ingest-blueprint 和 cdh-notify-teams-ingest-blueprint，都由 Lambda 承接。开发完成的定义包括：失败可告警、可建单、可用血缘看到影响了哪一层。
【典型案例】语义层作业超时。先看它走的是 Glue 还是 EMR，再看质量结果和血缘下游，最后决定重跑本层还是只重刷 Redshift 同步。
【收口】数据开发的技术含量，是把一次成功运行，变成可重复发布的流水线。""",
    )


def slide_algo(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "04    算法开发", GREEN)
    title(s, "算法站在 SEM 与 Lakehouse 之上")
    subtitle(s, "附图给出特征供给和重计算底座。训练、版本与部署由 SageMaker 承接。")
    items = [
        ("框架", "Glue 与 EMR 上的 Spark 做大规模特征。", "SageMaker 承接主流训练框架。"),
        ("特征工程", "特征从 SEM 口径产出，进入可复用特征集。", "训练和推理读取同一份特征定义。"),
        ("GPU 调度", "重特征计算走 EMR 高负载路径。", "训练作业按需申请 GPU，结束后释放。"),
        ("版本", "数据版本看分层批次与目录。", "Model Registry 记录指标、产物与审批。"),
        ("部署", "批量评分写回湖仓主题层。", "在线推理独立发布，并与指标出口分开扩缩。"),
        ("监控", "延迟、错误率和输入分布进入 CloudWatch。", "异常汇入现有 ITSM 与值班通知。"),
    ]
    for i, (name, desc, extra) in enumerate(items):
        x = 0.48 + (i % 3) * 4.25
        y = 1.62 + (i // 3) * 2.5
        card(s, x, y, 4.05, 2.32)
        add_text(s, f"0{i+1}", x + 0.22, y + 0.16, 1.0, 0.28, 12, GREEN, bold=True)
        add_text(s, name, x + 0.22, y + 0.46, 3.6, 0.38, 18, WHITE, bold=True)
        add_text(s, desc, x + 0.22, y + 0.96, 3.6, 0.62, 13, "D5DEEA")
        add_text(s, extra, x + 0.22, y + 1.62, 3.6, 0.52, 12, MUTED)
    footer(s, 14, TOTAL, "04  算法开发")
    notes(
        s,
        """【时间】约 3 分钟。先声明边界：附图是数据枢纽运行架构，没有画出训练集群。算法开发要讲的是它如何接上这张图。
【数据从哪来】SEM 与 Redshift SEM Layer 是稳定特征来源。不要直接从 SRC 取未清洗字段做生产特征，否则训练口径会跟着源系统漂移。
【框架】大规模样本拼接、窗口特征适合 Glue 或 EMR 上的 Spark。模型训练在 SageMaker：可用内置算法，也可以用 PyTorch、TensorFlow、XGBoost 等脚本模式。这样算法团队不必自建训练机。
【特征工程】SageMaker Feature Store 把离线特征放在 S3 供训练，把在线特征供低延迟读取。它解决的是训练和推理特征不一致。特征定义仍应回溯到 SEM 指标口径。
【GPU】图中的 high 路径已经证明平台会按负载升级计算，EMR 可承担高 CPU / 内存特征作业。GPU 训练是另一类负载：SageMaker 训练作业按实例规格申请 GPU，作业结束即释放。调度的关键是队列、配额和失败重试，而不是长期占用 GPU 主机。
【版本】模型版本至少绑定三样东西：训练数据的分层批次、特征定义版本、评估指标。Model Registry 保存模型包、审批状态和血缘，通过审批后才允许部署。
【部署与监控】离线评分用批量转换，结果回到 SEM 或专题表，供 Redshift 查询。在线预测用独立推理端点，按流量扩缩。监控看延迟、5xx、调用量和输入分布。告警出口复用图中的 ITSM 与通知蓝图，避免算法平台另建一套值班体系。
【典型案例】用 SEM 中的客户主题做流失评分。周训在 SageMaker GPU 作业完成，新版本登记后先做批量评分，稳定后再开放在线调用。
【已演示】若前面没有演示算法界面，本页用这条案例讲完即可，不必展开控制台。""",
    )


def slide_service(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "05    数据服务与资产", GOLD)
    title(s, "资产可检索，指标可调用，服务可限额")
    blocks = [
        ("数据目录", "Glue Data Catalog 登记三层库表。", "检索已发布资产及其加工来源。"),
        ("资产出口", "Lakehouse 与 Redshift 使用同名分层。", "目录中的表可被查询、同步和加速。"),
        ("指标 API", "SEM 指标经加速层对外提供。", "网关封装稳定接口，只开放已发布口径。"),
        ("模型服务", "Functions Info Url 指向函数入口。", "推理服务独立发布，授权与指标分开。"),
        ("调用权限", "调用方使用独立身份，权限落到角色。", "运行入口只对授权主体开放。"),
        ("配额", "按调用方设置速率和周期额度。", "超额即拒绝，保护查询与推理服务。"),
    ]
    for i, (name, desc, extra) in enumerate(blocks):
        x = 0.48 + (i % 3) * 4.25
        y = 1.52 + (i // 3) * 2.55
        card(s, x, y, 4.05, 2.38)
        rect(s, x + 0.16, y + 0.28, 0.08, 1.82, GOLD)
        add_text(s, name, x + 0.40, y + 0.24, 3.4, 0.4, 18, WHITE, bold=True)
        add_text(s, desc, x + 0.40, y + 0.78, 3.4, 0.62, 13, "D5DEEA")
        add_text(s, extra, x + 0.40, y + 1.46, 3.4, 0.68, 13, MUTED)
    footer(s, 15, TOTAL, "05  数据服务与资产")
    notes(
        s,
        """【时间】约 3 分钟。
【目录】资产的起点是 Glue Data Catalog。SRC、Prep、SEM 的表都应能被检索到名称、字段、分区和更新时间。没有进入目录的表，不作为可共享资产。
【检索】检索结果要能回答三个问题：这是哪一层，最近一次成功加工是什么时候，下游有谁在用。第三个问题由血缘回答，下一模块展开。
【指标 API】指标已经在 SEM 定义。对外服务不要让调用方直接写任意 SQL。API Gateway 提供固定资源路径、请求校验和阶段发布。后端可以读 Redshift 语义层，保证接口数字与报表一致。
【图上入口】右上角有 AMI URL 和 Functions Info Url。讲解时把它们定位为平台已提供的运行入口：前者对应运行镜像信息，后者对应函数信息。它们说明平台已经把运行资产服务化；完整的开发者门户、密钥和配额，由 API 管理层承接。
【模型服务】模型服务与指标 API 分开。指标是确定性口径，模型是版本化推断。调用方、配额和回滚策略都不应混用。
【权限】IAM 角色区分开发、同步、查询和调用。API 密钥或调用方身份只绑定必要的接口阶段。生产阶段与试用阶段分开。
【配额】API Gateway 使用计划可以设置每秒速率、突发值和每日或每月额度。这正对应「调用权限及配额」。配额是保护加速层的阀门：Redshift 擅长并发查询，但仍需要入口侧的公平限制。
【典型案例】经营看板调用「当日有效订单」指标 API。目录中能搜到该 SEM 表，接口只返回已发布口径，合作方密钥每天有调用上限。
【已演示】若已演示目录检索，这里只补服务发布和配额，不重复搜索操作。""",
    )


def slide_foundation(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "06    公共底座", BLUE)
    title(s, "公共底座决定数据能否被信任和复用")
    items = [
        ("元数据", "目录记录层次、结构和分区，开发与检索共用。"),
        ("数据标准", "共享库和蓝图固定字段、格式与命名。"),
        ("质量检查", "各层设置质量门禁，未通过即停。"),
        ("字段血缘", "血缘贯穿接入与加工，便于影响分析。"),
        ("分类分级", "接入时按 PII、PII+ 与 ngpii 分流。"),
        ("权限审计", "授权、调用记录和工单可以追溯。"),
        ("存储效率", "compact 蓝图治理小文件，保障后续扫描效率。"),
        ("运行闭环", "质量、效率、工单和通知持续运行在主链路旁。"),
    ]
    for i, (name, desc) in enumerate(items):
        x = 0.48 + (i % 4) * 3.2
        y = 1.52 + (i // 4) * 2.55
        card(s, x, y, 3.05, 2.38)
        add_text(s, f"{i+1:02d}", x + 0.18, y + 0.18, 2.7, 0.28, 12, BLUE, bold=True)
        add_text(s, name, x + 0.18, y + 0.52, 2.7, 0.4, 16, WHITE, bold=True)
        add_text(s, desc, x + 0.18, y + 1.05, 2.7, 1.1, 12, "D5DEEA")
    footer(s, 16, TOTAL, "06  公共底座")
    notes(
        s,
        """【时间】约 3 分钟。
【元数据】Glue Data Catalog 是底座的登记中心。表进入哪一层、有哪些列、分区如何组织，都应能从目录读出。后续权限、质量和血缘都挂在这些表对象上。
【标准】图中反复出现同一套 python library 与 ngpii library，这就是标准的执行方式。标准如果只写在文档里，作业仍会分叉；写进共享库，接入蓝图才会执行同一套规则。
【质量】左侧 DataSet Performance and Quality 覆盖 All Layers。质量蓝图由 Glue 运行。建议门禁放在层间：SRC 可接收，Prep 必须通过基础规则，SEM 必须通过业务规则。Glue Data Quality 可用规则集检查完整性、唯一性、范围和参照一致性。
【血缘】绿色 Data Lineage 出现在流式接入、库表接入，以及 Prep、SEM 加工旁边。AWS Glue Data Catalog 现已默认接收 Glue 6.1+、EMR emr-spark-8.2.0+ 和 SageMaker AI 的 OpenLineage 事件，支持的 Spark 路径能看到列级来源。列级血缘要求作业用 Spark SQL 或 DataFrame 写入目录表；只写 DynamicFrame 时，事件可能只落到 S3 位置，列级来源不完整。Lambda 与 ECS 接入不会自动发出 Glue 血缘，图上的 Data Lineage 仍要由接入蓝图补齐。早于 Glue 6.1 的作业需要升级后才默认写入目录。用途是影响分析：源字段变更时，先看血缘再改下游。血缘用于分析影响，访问审计仍看 CloudTrail 与授权日志。
【分类分级】PII 与 PII+ 箭头、ngpii 库，说明分级在入口执行。更高一级的自动发现可由识别服务补强，但图中已经具备按敏感级别分流的设计。
【行列权限】图中没有单独画出权限产品。湖上表建议由 Lake Formation 做表、列、行授权，Redshift 语义层再用自身权限控制查询。讲解时说这是底座的授权面，数据范围仍然是图中的三层表。
【审计】CloudTrail 记录 API 与授权变更。ITSM 接入蓝图把运行事件变成工单。审计要能回答：谁发布了作业，谁读取了敏感表，失败后谁接手。
【压缩】cdec-dataset-compact 解决流式和微批带来的小文件。小文件会放大 Glue 与 EMR 的任务数，也会拖慢加速同步。压缩是性能底座，不是可选项。
【已演示】若已演示质量报告，这里补血缘和分级，不重复点开同一张报告。""",
    )


def slide_products(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "WHY THESE SERVICES")
    title(s, "这些 AWS 产品，分别提供什么技术含量")
    rows = [
        ("S3", "分层事实存储", "持久、与计算分离，流批结果都能重放。"),
        ("Glue", "目录、集成与中等计算", "托管 Spark，目录、质量与血缘同面。"),
        ("EMR", "高负载加工", "按 CPU / 内存选择规模，承接重分区与宽表。"),
        ("Redshift", "语义加速", "列式并发查询，承接 SEM 指标与同步后的主题数据。"),
        ("Kinesis", "托管流", "分片扩展、保留重放，给实时入湖一条稳定入口。"),
        ("ECS / Lambda", "长驻与事件", "持续消费与短触发分开，按运行形态付费。"),
        ("SageMaker", "算法生命周期", "训练、特征、模型版本和推理与数据底座衔接。"),
        ("API Gateway", "服务门禁", "指标与模型收成接口，执行鉴权与配额。"),
    ]
    for i, (name, role, desc) in enumerate(rows):
        x = 0.48 + (i % 2) * 6.4
        y = 1.42 + (i // 2) * 1.35
        card(s, x, y, 6.2, 1.22)
        add_text(s, name, x + 0.22, y + 0.14, 2.3, 0.36, 16, ORANGE, bold=True)
        add_text(s, role, x + 2.5, y + 0.16, 3.45, 0.32, 13, CYAN, align="right")
        add_text(s, desc, x + 0.22, y + 0.6, 5.75, 0.44, 13, "D5DEEA")
    footer(s, 17, TOTAL, "产品技术含量")
    notes(
        s,
        """【时间】约 70 秒。用于回答「为什么是这些产品」，不要重新讲一遍模块。
【S3】十一九持久性，存储与计算分开。SRC 可以保留足够长的回放窗口，计算集群可以随时重建。
【Glue】这张图的中枢。接入蓝图、质量、压缩、目录都在 Glue 上。Glue 6.1 及以后的 Spark 作业，可默认把表级血缘写回目录；用 Spark SQL 或 DataFrame 写入时，还能带上列级来源。EMR emr-spark-8.2.0 及以后同样默认发送。附图只标出了 Data Lineage 的位置，讲解时把目录内置血缘说成 AWS 承接能力。它的优势是少运维，并且天然连接湖上元数据。
【EMR】只在 high 路径出现，说明架构没有把所有 Spark 都放到最重的集群上。EMR 的价值是运行时控制和规模上限。
【Redshift】出现在三层加速和湖仓同步。它解决的是高并发、低延迟的语义查询，不是替代 S3 做原始存储。
【Kinesis】对应图中的托管流入口。与自建 Kafka 消费相比，分片、保留和监控由服务承担；已有 Kafka 则继续由 importer 接入，二者并存。
【ECS 与 Lambda】图上大量蓝图旁边同时出现这两个图标。长任务和短事件用不同运行时，是这套接入层的工程判断。
【SageMaker】补在算法模块。它不替代 SEM，只消费治理后的特征。
【API Gateway】补在服务模块。它不计算指标，只把已发布指标安全地交出去。
【Lake Formation，若被追问】负责湖上细粒度授权和集中审计，与目录配合。附图未画，作为权限底座的 AWS 承接方案说明即可。
【收口】产品选型跟着负载走：流、批、目录、重计算、加速查询、训练、接口，各用擅长的服务。""",
    )


def slide_case(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "ONE PATH THROUGH SIX MODULES")
    title(s, "一条典型路径：订单增量，当天可查询、可评分")
    steps = [
        ("1", "集成", "MySQL 订单走 upsert 入 SRC；点击流走 Kinesis。"),
        ("2", "底座", "PII 分流，质量检查，血缘记下源表到目标表。"),
        ("3", "开发", "微批转 Parquet；重关联按负载进入 Glue 或 EMR。"),
        ("4", "建模", "Prep 对齐客户与订单，SEM 发布可复用指标。"),
        ("5", "服务", "指标同步到 Redshift，再以限额 API 提供给看板。"),
        ("6", "算法", "同一 SEM 特征进入评分，批量结果回到主题层。"),
    ]
    for i, (num, name, desc) in enumerate(steps):
        y = 1.48 + i * 0.86
        card(s, 0.48, y, 12.38, 0.76)
        rect(s, 0.68, y + 0.18, 0.42, 0.42, ORANGE, radius=True)
        add_text(s, num, 0.68, y + 0.18, 0.42, 0.42, 14, "070B14", bold=True, align="center", valign="middle")
        add_text(s, name, 1.3, y, 1.5, 0.76, 16, WHITE, bold=True, valign="middle")
        add_text(s, desc, 2.9, y, 9.6, 0.76, 15, "D5DEEA", valign="middle")
    footer(s, 18, TOTAL, "典型案例")
    notes(
        s,
        """【时间】约 80 秒。用这条路径代替六个孤立功能介绍。
【业务句子】业务要在当天下午看到有效订单指标，并给客户打一个可回溯的评分。
【走图】
1. 订单库是 bounded，选择 Glue upsert 蓝图，进入 CDH SRC。点击流是 unbounded，走 Kinesis 蓝图。
2. 手机号等字段走 PII 路径，普通属性走 ngpii。质量蓝图检查主键和金额范围。血缘记录源表、作业和 SRC 表。
3. JSON 事件经 json-to-parquet 进入微批。订单与客户的重关联如果内存压力高，菱形选择 EMR，否则留在 Glue。
4. Prep 形成一致的客户键和订单事实。SEM 只发布「有效订单」一个口径，包含状态过滤和时间粒度。
5. Lakehouse 把 SEM 同步到 Redshift。看板不直连库，而调用指标 API。合作方调用带配额。
6. 算法读取同一客户主题特征，评分结果写回主题表，版本可追到本次特征批次和模型登记版本。
【如果前面已演示其中某一步】跳过操作，只保留这一步在六模块中的位置。
【失败怎么讲】若质量失败，数据停在当前层，API 继续提供上一版已同步指标。这正好证明底座和加速层的分工。""",
    )


def slide_close(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "CLOSE")
    title(s, "六块能力，共用同一张运行图")
    points = [
        ("集成", "按有界、无界和敏感级别选择蓝图，统一进入 SRC。"),
        ("建模", "SRC、Prep、SEM 在湖上成形，同步到 Redshift 加速。"),
        ("开发", "蓝图复用逻辑，按负载选择计算引擎。"),
        ("算法", "特征服从语义层，训练部署接在湖仓出口。"),
        ("服务", "目录检索资产，接口按权限和配额交付。"),
        ("底座", "质量、血缘、分级与运维支撑持续运行。"),
    ]
    for i, (name, desc) in enumerate(points):
        x = 0.48 + (i % 3) * 4.25
        y = 1.55 + (i // 3) * 2.15
        card(s, x, y, 4.05, 1.98)
        add_text(s, name, x + 0.24, y + 0.28, 3.55, 0.4, 20, ORANGE, bold=True)
        add_text(s, desc, x + 0.24, y + 0.85, 3.55, 0.85, 14, "D5DEEA")
    add_text(s, "详细口径均在各页备注。问答时先回到架构落点，再补充 AWS 承接产品。", 0.48, 6.05, 12.3, 0.36, 14, GOLD)
    footer(s, 19, TOTAL, "收束")
    notes(
        s,
        """【时间】约 50 秒，然后进入提问。
【收束词】这套平台的主线很清楚。数据按类型进入 CDH，在 S3 上完成三层沉淀，按负载选择 Glue 或 EMR，再同步到 Redshift 加速。六个模块不是六套系统：集成负责进来，建模负责成形，开发负责算出来，服务负责交出去，算法负责在同一口径上产生推断，底座负责让这一切可追溯、可检查、可追责。
【问答原则】先指图上的层和蓝图，再说明对应的 AWS 产品优势。图上没有的产品，明确说是承接能力。
【可能的问题与短答】
问：为什么不全部用 EMR？答：中等作业用 Glue 更省运维，重作业才升级到 EMR。
问：为什么还要 Redshift？答：S3 负责开放和可重放，Redshift 负责语义层的并发查询。
问：增量如何保证？答：库表路径有 upsert 蓝图，流式路径持续写入，重跑以 SRC 为事实层。
问：指标会不会各算各的？答：指标只在 SEM 定义，API 和报表都读加速后的同一层。
问：敏感数据怎么隔离？答：入口区分 PII 与 ngpii，授权和审计在底座执行。
【结束】谢谢。备注里保留了每页的展开口径，便于会后复核。""",
    )


def slide_appendix(prs):
    s = blank(prs)
    bg(s)
    kicker(s, "APPENDIX    ·    备查，不计入 25 分钟")
    title(s, "图上蓝图与库，按职责备查")
    groups = [
        ("接入", "cdec-lambda-blueprint\ncdh-kafka-importer-module\ncdec-streaming-blueprint\ncdec-kinesis-forwarder-blueprint\ncdec-ecs-db-ingest-blueprint\ncdec-glue-db-ingest-blueprint-upsert\ncdec-glue-db-ingest-blueprint-ngpii\ncdh-glue-file-ingest-ngpii"),
        ("层间加工", "cdh-streaming-blueprints\ncdec-python-glueprints\njson-to-parquet\ncdh-glue-prepared-module\ncdh-emr-prepared-blueprint\ncdh-emr-semantic-blueprint"),
        ("湖仓与数据集", "cdec-dataset-streaming-kafka\ncdec-dataset-realtime-kafka\ncdec-dataset-lakehouse\nacceleration-sync-redshift\nCDH SRC / Prep / SEM"),
        ("底座与入口", "Data Lineage\ncdh-data-quality-blueprint\ncdec-dataset-compact\ncdh-itsm-ingest-blueprint\ncdh-notify-teams-ingest-blueprint\nAMI URL · Functions Info Url"),
    ]
    for i, (name, body) in enumerate(groups):
        x = 0.48 + i * 3.2
        card(s, x, 1.48, 3.05, 5.4)
        add_text(s, name, x + 0.16, 1.64, 2.72, 0.4, 16, ORANGE, bold=True)
        add_text(s, body, x + 0.16, 2.2, 2.72, 4.4, 11, "D5DEEA", spacing=1.15)
    footer(s, 20, TOTAL, "附录")
    notes(
        s,
        """【使用】此页不占用 25 分钟。被问到具体组件时再打开。
【接入】lambda 蓝图处理轻量无界事件；kafka importer 处理 Kafka；streaming blueprint 把 Kinesis 送入 CDH；kinesis forwarder 由 Lambda 转发；ECS DB ingest 处理库表；Glue upsert 处理增量；file ingest ngpii 处理非敏感文件。
【层间】streaming blueprints 做 cdh-to-cdh；python glueprints 把 json 转为 parquet；Glue prepared module 处理中等负载；EMR prepared 与 EMR semantic 处理高负载。
【湖仓】streaming 与 realtime kafka 是流式数据集；lakehouse 在各层配合 Glue 与 Redshift 做同步；acceleration-sync-redshift 从 SEM 刷新加速层。
【底座】血缘贯穿主链路；quality 与 compact 覆盖各层性能和质量；ITSM 与 Teams 通知构成运维入口；AMI URL 与 Functions Info Url 是图例中的平台入口。
【命名】cdec 与 cdh 前缀按图中原文保留。ngpii 与 PII 路径并列，讲解时按敏感级别分流理解。""",
    )


def build():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if not ARCH.exists():
        raise SystemExit(f"missing architecture image: {ARCH}")
    make_background()
    save_crops()
    prs = Presentation()
    prs.slide_width = Inches(W)
    prs.slide_height = Inches(H)
    prs.core_properties.title = "六大功能模块 · AWS 架构解读"
    prs.core_properties.author = "AWS Architecture Briefing"
    prs.core_properties.subject = "CDH data platform modules mapped to the current AWS architecture"
    for builder in (
        slide_cover,
        slide_agenda,
        slide_architecture,
        slide_architecture_ingest,
        slide_architecture_layers,
        slide_five_lines,
        slide_map,
        slide_ingest_overview,
        slide_ingest_detail,
        slide_warehouse,
        slide_warehouse_version,
        slide_dev,
        slide_dev_ops,
        slide_algo,
        slide_service,
        slide_foundation,
        slide_products,
        slide_case,
        slide_close,
        slide_appendix,
    ):
        builder(prs)
    prs.save(PPTX)
    print(PPTX)


if __name__ == "__main__":
    build()
