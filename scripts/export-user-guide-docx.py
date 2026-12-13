"""Build an editable Word edition from the same guide source as the PDF."""
from pathlib import Path
import sys

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.opc.constants import RELATIONSHIP_TYPE
from docx.shared import Inches, Pt, RGBColor
from lxml import html
from PIL import Image

TECHNICAL = "--technical" in sys.argv
TITLE = "Bidora Technical Guide" if TECHNICAL else "Bidora User Guide"
ROOT = Path(__file__).resolve().parents[1] / "docs" / ("technical-guide" if TECHNICAL else "user-guide")
document = Document()
document.core_properties.title = TITLE
document.core_properties.subject = "Bidora setup and operation" if TECHNICAL else "Bidora buyer, supplier, and audit workflows"
document.core_properties.author = "Bidora"
page = document.sections[0]
page.page_width, page.page_height = Inches(8.5), Inches(11)
page.top_margin = Inches(.57)
page.bottom_margin = Inches(.65)
page.left_margin = page.right_margin = Inches(.72)
page.footer_distance = Inches(.27)
WIDTH = 7.06
BLUE = "244FCC"
INK = "142341"
SLATE = "41546F"


def color(value):
    return RGBColor.from_string(value)


def style(name, size, shade=INK, bold=False, before=0, after=5):
    styles = document.styles
    if name not in styles:
        styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
    result = styles[name]
    result.font.name = "Calibri"
    result.font.size = Pt(size)
    result.font.color.rgb = color(shade)
    result.font.bold = bold
    result.font.italic = False
    result.paragraph_format.space_before = Pt(before)
    result.paragraph_format.space_after = Pt(after)
    result.paragraph_format.line_spacing = 1.07
    return result


style("Normal", 11)
style("Title", 33, bold=True, after=9)
style("Heading 1", 27, bold=True, after=8)
style("Heading 2", 14, bold=True, before=8, after=4)
style("Caption", 9, SLATE, after=7)
style("Kicker", 9, BLUE, True, after=4)
style("Lead", 13, SLATE, after=10)
style("Guide note", 10, SLATE, before=4, after=7)
style("Guide list", 11, after=4)
style("Guide table", 10, after=2)
style("Guide figure", 10, before=3, after=3)
style("Guide footer", 9, SLATE, after=0)

footer = page.footer.paragraphs[0]
footer.style = "Guide footer"
footer.add_run(TITLE)
tab = OxmlElement("w:ptab")
tab.set(qn("w:alignment"), "right")
tab.set(qn("w:relativeTo"), "margin")
tab.set(qn("w:leader"), "none")
footer.add_run()._r.append(tab)
field = OxmlElement("w:fldSimple")
field.set(qn("w:instr"), "PAGE")
footer._p.append(field)

source = html.parse(str(ROOT / "guide.html"))
section_number = 0
bookmark_number = 0


def has_class(element, name):
    return name in element.get("class", "").split()


def add_text(paragraph, text, bold=False, fixed=False):
    if not text:
        return
    run = paragraph.add_run(text)
    if bold:
        run.bold = True
    if fixed:
        run.font.name = "Consolas"


def hyperlink(paragraph, element):
    address = element.get("href", "")
    node = OxmlElement("w:hyperlink")
    if address.startswith("#"):
        node.set(qn("w:anchor"), address[1:])
    else:
        relation = paragraph.part.relate_to(
            address, RELATIONSHIP_TYPE.HYPERLINK, is_external=True
        )
        node.set(qn("r:id"), relation)
    run = OxmlElement("w:r")
    formatting = OxmlElement("w:rPr")
    shade = OxmlElement("w:color")
    shade.set(qn("w:val"), BLUE)
    formatting.append(shade)
    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    formatting.append(underline)
    run.append(formatting)
    words = OxmlElement("w:t")
    words.text = " ".join(element.text_content().split())
    run.append(words)
    node.append(run)
    paragraph._p.append(node)


def text_content(paragraph, element, bold=False, fixed=False):
    def add(value, strong=bold, code=fixed):
        if value:
            if value.isspace():
                if paragraph.runs or len(paragraph._p) > 1:
                    add_text(paragraph, " ", strong, code)
                return
            import re
            add_text(paragraph, re.sub(r"\s+", " ", value), strong, code)

    add(element.text)
    for child in element:
        if child.tag == "a":
            hyperlink(paragraph, child)
        elif child.tag == "br":
            paragraph.add_run().add_break()
        else:
            text_content(paragraph, child, bold or child.tag in ("b", "strong"), fixed or child.tag == "code")
        add(child.tail)


def shade(element, value):
    fill = OxmlElement("w:shd")
    fill.set(qn("w:fill"), value)
    element.append(fill)


def add_bookmark(paragraph, name):
    global bookmark_number
    if not name:
        return
    bookmark_number += 1
    start = OxmlElement("w:bookmarkStart")
    start.set(qn("w:id"), str(bookmark_number))
    start.set(qn("w:name"), name)
    end = OxmlElement("w:bookmarkEnd")
    end.set(qn("w:id"), str(bookmark_number))
    paragraph._p.insert(1, start)
    paragraph._p.append(end)


def layout(container, element, width, left_ratio):
    grid = container.add_table(rows=1, cols=2, **({"width": Inches(width)} if container != document else {}))
    grid.autofit = False
    for i, fraction in enumerate((left_ratio, 1 - left_ratio)):
        cell = grid.cell(0, i)
        grid.columns[i].width = Inches(width * fraction)
        cell.width = Inches(width * fraction)
        initial = cell.paragraphs[0]
        content = list(element)[i]
        if content.tag == "figure":
            write_block(cell, content, width * fraction - .19)
        else:
            for block in content:
                write_block(cell, block, width * fraction - .19)
        if len(cell.paragraphs) > 1 or len(cell.tables):
            initial._element.getparent().remove(initial._element)


def guide_table(container, element, width):
    rows = element.xpath("./thead/tr|./tbody/tr|./tr")
    count = len(rows[0])
    table = container.add_table(rows=0, cols=count)
    table.style = "Table Grid"
    table.autofit = False
    shares = (0.27, 0.37, 0.36) if count == 3 else (0.32, 0.68)
    for column, share in zip(table.columns, shares):
        column.width = Inches(width * share)
    for row_number, row in enumerate(rows):
        new = table.add_row()
        props = new._tr.get_or_add_trPr()
        props.append(OxmlElement("w:cantSplit"))
        if row_number == 0:
            props.append(OxmlElement("w:tblHeader"))
        for idx, source_cell in enumerate(row):
            c = new.cells[idx]
            c.width = Inches(width * shares[idx])
            p = c.paragraphs[0]
            p.style = "Guide table"
            text_content(p, source_cell, bold=row_number == 0)
            if row_number == 0 or row_number % 2 == 0:
                shade(c._tc.get_or_add_tcPr(), "EAF1FF" if row_number == 0 else "F5F8FE")


def write_block(container, element, width=WIDTH):
    tag = element.tag
    if tag == "footer":
        return
    if tag == "div" and len(element) == 2 and (has_class(element, "grid") or has_class(element, "split")):
        layout(container, element, width, .52 if has_class(element, "split") else .5)
        return
    if tag == "figure":
        img = element.find("img")
        file = ROOT / img.get("src")
        with Image.open(file) as screenshot:
            aspect = screenshot.width / screenshot.height
        maximum_height = 3.40 if section_number == 1 else 2.23
        if width < 4 and section_number == 4:
            maximum_height = 4.10
        elif width < 4 and section_number == 9:
            maximum_height = 2.70
        elif section_number == 13:
            maximum_height = 3.90
        if has_class(element, "banner"):
            maximum_height = .46
        picture = container.add_paragraph(style="Guide figure")
        picture.paragraph_format.keep_with_next = element.find("figcaption") is not None
        drawing = picture.add_run().add_picture(str(file), width=Inches(min(width, maximum_height * aspect)))
        drawing._inline.docPr.set("descr", img.get("alt", "Bidora screenshot"))
        legend = element.find("figcaption")
        if legend is not None:
            text_content(container.add_paragraph(style="Caption"), legend)
        return
    if tag == "table":
        guide_table(container, element, width)
        return
    if tag in ("ul", "ol"):
        definitions = document.part.numbering_part.element
        num = definitions.add_num(7 if tag == "ol" else 8)
        num.add_lvlOverride(ilvl=0).add_startOverride(int(element.get("start", "1")))
        for item in element.findall("li"):
            p = container.add_paragraph(style="Guide list")
            props = p._p.get_or_add_pPr().get_or_add_numPr()
            props.get_or_add_ilvl().val = 0
            props.get_or_add_numId().val = num.numId
            text_content(p, item)
        return
    if tag == "pre":
        p = container.add_paragraph(style="Guide note")
        shade(p._p.get_or_add_pPr(), "EEF4FF")
        add_text(p, element.text_content().strip(), fixed=True)
        return
    if tag in ("p", "h1", "h2", "aside"):
        classes = {"kicker": "Kicker", "lead": "Lead", "meta": "Guide note"}
        name = {"h1": "Title" if section_number == 1 else "Heading 1", "h2": "Heading 2", "aside": "Guide note"}.get(tag, "Normal")
        for class_name, style_name in classes.items():
            if has_class(element, class_name):
                name = style_name
        p = container.add_paragraph(style=name)
        if tag == "aside":
            shade(p._p.get_or_add_pPr(), "EEF4FF")
        text_content(p, element)
        return p
    for child in element:
        write_block(container, child, width)


for section_number, section in enumerate(source.xpath("//section[contains(@class, 'sheet')]"), 1):
    if section_number > 1:
        # Start each chapter on a fresh page, with enough room to edit.
        kicker = section.find("p")
        p = write_block(document, kicker)
        p.paragraph_format.page_break_before = True
        add_bookmark(p, section.get("id"))
        blocks = [block for block in section if block is not kicker]
    else:
        blocks = list(section)
    for block in blocks:
        write_block(document, block)

document.save(ROOT / (TITLE.replace(" ", "-") + ".docx"))
