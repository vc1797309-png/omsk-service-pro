from __future__ import annotations

from datetime import date, datetime, timezone
from io import BytesIO
from pathlib import Path
from zoneinfo import ZoneInfo

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, Spacer, TableStyle
from xml.sax.saxutils import escape

from .models import TeamMember, WorkOrder


FONT_CANDIDATES = (
    Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    Path("/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf"),
    Path("/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"),
)
OMSK_TZ = ZoneInfo("Asia/Omsk")


def _register_cyrillic_font() -> str:
    if "OspDejaVu" in pdfmetrics.getRegisteredFontNames():
        return "OspDejaVu"
    font_path = next((candidate for candidate in FONT_CANDIDATES if candidate.is_file()), None)
    if font_path is None:
        raise RuntimeError("Не найден шрифт с поддержкой кириллицы для PDF.")
    pdfmetrics.registerFont(TTFont("OspDejaVu", str(font_path)))
    return "OspDejaVu"


def render_order_pdf(order: WorkOrder, kind: str) -> bytes:
    font = _register_cyrillic_font()
    buffer = BytesIO()
    page = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    titles = {
        "route": "Маршрутный лист",
        "act": "Акт выполненных работ",
        "warranty": "Гарантийный талон",
        "waybill": "Транспортная накладная",
    }
    page.setTitle(titles.get(kind, "Документ заказа"))
    page.setFont(font, 17)
    title = titles.get(kind, "Документ заказа").upper()
    page.drawString(48, height - 58, title)
    page.setStrokeColorRGB(0.78, 0.67, 0.45)
    page.setLineWidth(1)
    page.line(48, height - 72, width - 48, height - 72)

    customer = order.customer
    service = order.service
    assignee = order.assignee
    common_fields = [
        ("Заказ", order.order_number),
        ("Дата формирования", datetime.now().strftime("%d.%m.%Y %H:%M")),
        ("Клиент", customer.name),
        ("Телефон", customer.phone),
        ("Район", order.district),
        ("Адрес", order.address),
        ("Услуга", service.name),
        ("Объём", f"{order.quantity:g} {order.unit}"),
        ("Стоимость", f"{order.total:,} ₽".replace(",", " ")),
        ("Исполнитель", assignee.name if assignee else "Не назначен"),
        ("Бригада", assignee.team_name if assignee else "Не назначена"),
        ("Статус", order.status),
    ]
    if kind == "waybill":
        fields = [
            ("Заказ", order.order_number),
            ("Дата перевозки", order.scheduled_at.strftime("%d.%m.%Y %H:%M") if order.scheduled_at else "Не назначена"),
            ("Грузоотправитель", "________________________________"),
            ("Грузополучатель", customer.name),
            ("Телефон получателя", customer.phone),
            ("Пункт погрузки", "________________________________"),
            ("Пункт выгрузки", order.address),
            ("Район доставки", order.district),
            ("Груз / услуга", service.name),
            ("Количество", f"{order.quantity:g} {order.unit}"),
            ("Водитель", assignee.name if assignee else "Не назначен"),
            ("Транспорт", assignee.vehicle if assignee and assignee.vehicle else "_______________________________"),
        ]
    else:
        fields = common_fields
    if order.scheduled_at and kind not in {"waybill"}:
        fields.insert(2, ("Время визита", order.scheduled_at.strftime("%d.%m.%Y %H:%M")))

    y = height - 108
    page.setFont(font, 10.5)
    for label, value in fields:
        page.setFillColorRGB(0.32, 0.35, 0.34)
        page.drawString(52, y, label)
        page.setFillColorRGB(0.12, 0.15, 0.14)
        page.drawString(180, y, value[:72])
        y -= 25

    if kind in {"act", "warranty", "waybill"}:
        y -= 4
        page.setFont(font, 10)
        page.setFillColorRGB(0.12, 0.15, 0.14)
        page.drawString(52, y, f"Сумма прописью: {_amount_in_words(order.total)}")
        y -= 22

    if kind in {"act", "warranty", "waybill"}:
        page.setFont(font, 9)
        page.setFillColorRGB(0.32, 0.35, 0.34)
        page.drawString(52, y, "Исполнитель / организация: ______________________________________________")
        y -= 18
        page.drawString(52, y, "ИНН и адрес: __________________________________________________________")
        y -= 18

    if kind == "warranty":
        y -= 8
        page.setFont(font, 11)
        page.setFillColorRGB(0.12, 0.15, 0.14)
        for line in [
            "Срок гарантии: __________________________________________________",
            "Условия гарантии: _______________________________________________",
            "__________________________________________________________________",
            "Гарантийные условия определяются договорённостью сторон и документами",
            "на использованные материалы и оборудование.",
        ]:
            page.drawString(52, y, line)
            y -= 19

    if order.comment and kind not in {"warranty", "waybill"}:
        y -= 4
        page.setFont(font, 10)
        page.setFillColorRGB(0.32, 0.35, 0.34)
        page.drawString(52, y, "Комментарий")
        y -= 18
        page.setFillColorRGB(0.12, 0.15, 0.14)
        for line in _wrap(order.comment, 88)[:4]:
            page.drawString(52, y, line)
            y -= 16

    y = min(y - 40, 150)
    page.setStrokeColorRGB(0.72, 0.72, 0.69)
    page.line(52, y, 250, y)
    page.line(330, y, 540, y)
    page.setFont(font, 9)
    page.drawString(52, y - 17, "Подпись клиента")
    page.drawString(330, y - 17, "Подпись исполнителя")
    page.setFillColorRGB(0.4, 0.43, 0.41)
    page.drawString(52, 44, "ОмскСервис Про · Документ сформирован системой учёта заказов")
    page.showPage()
    page.save()
    return buffer.getvalue()


def render_daily_route_pdf(
    orders: list[WorkOrder],
    profile_name: str,
    member: TeamMember | None,
    route_date: date,
) -> bytes:
    font = _register_cyrillic_font()
    buffer = BytesIO()
    page_size = landscape(A4)
    width, height = page_size
    team_label = member.team_name if member else "Все бригады профиля"
    driver_label = member.name if member else "Исполнитель не выбран"
    table_style = ParagraphStyle(
        "OspRouteCell",
        fontName=font,
        fontSize=7.5,
        leading=9,
        textColor=colors.HexColor("#202b27"),
    )
    header_style = ParagraphStyle(
        "OspRouteHeader",
        parent=table_style,
        textColor=colors.white,
        fontSize=7,
        leading=8,
    )
    data: list[list[Paragraph]] = [
        [
            Paragraph(label, header_style)
            for label in ("№", "Время", "Заказ / клиент", "Телефон", "Адрес", "Услуга", "К получению", "Примечание")
        ]
    ]
    for index, order in enumerate(orders, start=1):
        scheduled = order.scheduled_at
        if scheduled and scheduled.tzinfo is None:
            scheduled = scheduled.replace(tzinfo=timezone.utc)
        local_time = scheduled.astimezone(OMSK_TZ).strftime("%H:%M") if scheduled else "—"
        due = 0 if order.payment_status != "unpaid" else order.total
        cells = (
            str(index),
            local_time,
            f"{order.order_number}<br/>{escape(order.customer.name)}",
            escape(order.customer.phone),
            f"{escape(order.district)}<br/>{escape(order.address)}",
            escape(order.service.name),
            f"{due:,} ₽".replace(",", " "),
            escape(order.comment or "—"),
        )
        data.append([Paragraph(value, table_style) for value in cells])

    if len(data) == 1:
        data.append([Paragraph("На сегодня нет назначенных заказов.", table_style)] + [
            Paragraph("", table_style) for _ in range(7)
        ])

    column_widths = [28, 42, 93, 86, 154, 90, 66, 96]
    table = LongTable(data, colWidths=column_widths, repeatRows=1, hAlign="LEFT")
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#173b35")),
                ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#d7ddd8")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f4f6f3")]),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    document = SimpleDocTemplate(
        buffer,
        pagesize=page_size,
        leftMargin=28,
        rightMargin=28,
        topMargin=72,
        bottomMargin=38,
        title=f"Маршрутный лист — {profile_name}",
    )

    def draw_header(target: canvas.Canvas, doc: SimpleDocTemplate) -> None:
        target.saveState()
        target.setFont(font, 15)
        target.setFillColor(colors.HexColor("#173b35"))
        target.drawString(28, height - 31, "МАРШРУТНЫЙ ЛИСТ НА ДЕНЬ")
        target.setFont(font, 8.5)
        target.setFillColor(colors.HexColor("#52615b"))
        target.drawString(28, height - 47, f"{profile_name} · Омск · {route_date:%d.%m.%Y}")
        target.drawRightString(width - 28, height - 47, f"{team_label} · {driver_label}")
        target.setStrokeColor(colors.HexColor("#c5a059"))
        target.setLineWidth(0.8)
        target.line(28, height - 56, width - 28, height - 56)
        target.setFont(font, 7.5)
        target.setFillColor(colors.HexColor("#718078"))
        target.drawString(28, 20, "ОмскСервис Про · Сумма к получению указана только для неоплаченных заказов")
        target.drawRightString(width - 28, 20, f"Страница {doc.page}")
        target.restoreState()

    document.build([table, Spacer(1, 8)], onFirstPage=draw_header, onLaterPages=draw_header)
    return buffer.getvalue()


def _wrap(value: str, width: int) -> list[str]:
    words = value.split()
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if len(candidate) > width and current:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines


def _amount_in_words(amount: int) -> str:
    value = max(0, int(amount))
    if value == 0:
        return "ноль рублей 00 копеек"
    chunks = [
        (value // 1_000_000, ("миллион", "миллиона", "миллионов"), False),
        (value // 1_000 % 1_000, ("тысяча", "тысячи", "тысяч"), True),
        (value % 1_000, ("рубль", "рубля", "рублей"), False),
    ]
    words: list[str] = []
    for number, forms, feminine in chunks:
        if not number:
            continue
        words.extend(_triplet_words(number, feminine))
        words.append(_plural(number, forms))
    return f"{' '.join(words)} 00 копеек"


def _triplet_words(value: int, feminine: bool) -> list[str]:
    hundreds = ("", "сто", "двести", "триста", "четыреста", "пятьсот", "шестьсот", "семьсот", "восемьсот", "девятьсот")
    teens = ("десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать", "пятнадцать", "шестнадцать", "семнадцать", "восемнадцать", "девятнадцать")
    tens = ("", "", "двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят", "девяносто")
    ones_masculine = ("", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять")
    ones_feminine = ("", "одна", "две", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять")
    remainder = value % 100
    result = [hundreds[value // 100]]
    if 10 <= remainder < 20:
        result.append(teens[remainder - 10])
    else:
        result.extend((tens[remainder // 10], (ones_feminine if feminine else ones_masculine)[remainder % 10]))
    return [word for word in result if word]


def _plural(value: int, forms: tuple[str, str, str]) -> str:
    last_two = value % 100
    last = value % 10
    if 11 <= last_two <= 14:
        return forms[2]
    if last == 1:
        return forms[0]
    if 2 <= last <= 4:
        return forms[1]
    return forms[2]
