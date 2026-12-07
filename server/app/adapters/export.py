"""Render structured report blocks to PDF (fpdf2) or DOCX (python-docx).

Reusable by every module (dossiers, payslips, voucher prints, document export)::

    report = Report(title="Batch Summary", blocks=[...], letterhead=Letterhead(name="Acme", lines=[...]))
    pdf_bytes = get_exporter().render(report, "pdf")

Block types: heading{text,level} paragraph{text} kv{rows:[{label,value}]} table{columns,rows}
qc_table{columns,rows} (falls back to text) signature{roles} divider{} page_break{} image{ref,width_mm}
(``ref`` looks up ``Report.images``). Text is rendered as plain text (no markup/code execution).
DejaVu Sans is bundled so ₹ and other Unicode render correctly.
"""

from __future__ import annotations

import abc
import io
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

FONT_DIR = Path(__file__).parent / "fonts"
PDF_MIME = "application/pdf"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


@dataclass
class Letterhead:
    name: str
    lines: list[str] = field(default_factory=list)  # address, GSTIN, contact
    logo: bytes | None = None


@dataclass
class Report:
    title: str
    blocks: list[dict[str, Any]]
    letterhead: Letterhead | None = None
    footer: str | None = None
    watermark: str | None = None  # e.g. "OBSOLETE"
    images: dict[str, bytes] = field(default_factory=dict)
    landscape: bool = False
    # report page frame: border on every page + letterhead strip (company top-left, ``date`` top-right) on every page
    framed: bool = False
    date: str | None = None
    # framed reports: signature table at the bottom of every page — (name, date) per SIGN_ROLES, blanks allowed
    signers: list[tuple[str, str]] = field(default_factory=list)


SIGN_ROLES = ("Prepared by", "Reviewed by", "Approved by")
SIGN_TABLE_H = 22  # mm: role row 5 + name 5 + signature 7 + date 5


def _s(value: Any) -> str:
    return "" if value is None else str(value)


def table_layout(data: dict) -> tuple[list[str], list[float], list[tuple[str, int, int]]]:
    """Columns, widths in % (equal when unset/invalid) and header runs ``(group label, start, span)``.

    Adjacent columns with the same non-empty ``groups`` label share one heading cell above them.
    """
    cols = [_s(c) for c in data.get("columns") or []]
    n = len(cols)
    raw = data.get("widths")
    try:
        w = [float(x) for x in raw] if isinstance(raw, list) else []
    except (TypeError, ValueError):
        w = []
    widths = [x / sum(w) * 100 for x in w] if len(w) == n and n and all(x > 0 for x in w) else [100 / n] * n if n else []
    groups = [_s(g).strip() for g in (data.get("groups") or [])] + [""] * n
    runs: list[tuple[str, int, int]] = []
    for i in range(n):
        g = groups[i]
        if g and runs and runs[-1][0] == g and runs[-1][1] + runs[-1][2] == i:
            runs[-1] = (g, runs[-1][1], runs[-1][2] + 1)
        else:
            runs.append((g, i, 1))
    return cols, widths, runs


class DocumentExportProvider(abc.ABC):
    @abc.abstractmethod
    def render_pdf(self, report: Report) -> bytes: ...

    @abc.abstractmethod
    def render_docx(self, report: Report) -> bytes: ...

    def render(self, report: Report, fmt: str) -> bytes:
        if fmt.lower() == "pdf":
            return self.render_pdf(report)
        if fmt.lower() == "docx":
            return self.render_docx(report)
        raise ValueError(f"unsupported export format {fmt!r}")

    @staticmethod
    def mime(fmt: str) -> str:
        return PDF_MIME if fmt.lower() == "pdf" else DOCX_MIME


class FpdfDocxExporter(DocumentExportProvider):
    # ------------------------------------------------------------ PDF
    def render_pdf(self, report: Report) -> bytes:
        from fpdf import FPDF
        from fpdf.enums import XPos, YPos

        footer_text = report.footer
        watermark = report.watermark
        framed, frame_date, lh_frame = report.framed, report.date or "", report.letterhead
        signers = list(report.signers) + [("", "")] * len(SIGN_ROLES)

        class _PDF(FPDF):
            def footer(self) -> None:  # noqa: D401
                if framed:
                    self._sign_table()
                self.set_y(-12)
                self.set_font("DejaVu", "", 8)
                self.set_text_color(102, 112, 133)
                self.cell(0, 6, f"{footer_text or ''}   Page {self.page_no()} of {{nb}}", align="C")
                self.set_text_color(0, 0, 0)

            def _sign_table(self) -> None:
                x, w, top = 7.0, self.w - 14, self.h - 7 - 6 - SIGN_TABLE_H
                label_w = w * 0.16
                col_w = (w - label_w) / len(SIGN_ROLES)
                self.set_draw_color(52, 64, 84)
                self.set_line_width(0.2)
                self.line(x, top, x + w, top)
                rows = (("", 5), ("Name", 5), ("Signature", 7), ("Date", 5))
                y = top
                for label, h in rows:
                    self.set_xy(x, y)
                    self.set_font("DejaVu", "B" if not label else "", 7.5)
                    self.set_text_color(102, 112, 133)
                    self.cell(label_w, h, f" {label}", border="RB")
                    self.set_text_color(0, 0, 0)
                    for i, role in enumerate(SIGN_ROLES):
                        name, date = signers[i]
                        text = role if not label else name if label == "Name" else date if label == "Date" else ""
                        self.set_font("DejaVu", "B" if not label else "", 7.5)
                        self.cell(col_w, h, f" {text}", border="B" + ("R" if i < len(SIGN_ROLES) - 1 else ""))
                    y += h

            def header(self) -> None:
                if framed:
                    self.set_draw_color(52, 64, 84)
                    self.set_line_width(0.4)
                    self.rect(7, 7, self.w - 14, self.h - 14)
                    x0 = self.l_margin
                    if lh_frame and lh_frame.logo:
                        try:
                            self.image(io.BytesIO(lh_frame.logo), x=x0, y=10, h=14)
                            x0 += 24
                        except Exception:  # noqa: BLE001,S110 - a bad logo must not break the export
                            pass
                    top = 10
                    self.set_xy(x0, top)
                    self.set_font("DejaVu", "B", 11)
                    self.cell(self.w - x0 - self.r_margin - 40, 5, lh_frame.name if lh_frame else "")
                    self.set_font("DejaVu", "", 9)
                    self.cell(40, 5, frame_date, align="R")
                    self.ln(5)
                    self.set_font("DejaVu", "", 7.5)
                    self.set_text_color(102, 112, 133)
                    for line in (lh_frame.lines if lh_frame else [])[:4]:
                        self.set_x(x0)
                        self.multi_cell(self.w - x0 - self.r_margin, 3.6, line, new_x="LEFT", new_y="NEXT")
                    self.set_text_color(0, 0, 0)
                    self.set_y(max(self.get_y(), top + 14 if x0 > self.l_margin else 0))  # below the logo
                    self.set_line_width(0.2)
                    self.line(7, self.get_y() + 1.5, self.w - 7, self.get_y() + 1.5)
                    self.set_y(self.get_y() + 5)
                if watermark:
                    self.set_font("DejaVu", "B", 48)
                    self.set_text_color(235, 236, 240)
                    with self.rotation(35, x=self.w / 2, y=self.h / 2):
                        self.text(self.w / 2 - 60, self.h / 2, watermark)
                    self.set_text_color(0, 0, 0)

        pdf = _PDF(orientation="L" if report.landscape else "P", unit="mm", format="A4")
        pdf.add_font("DejaVu", "", str(FONT_DIR / "DejaVuSans.ttf"))
        pdf.add_font("DejaVu", "B", str(FONT_DIR / "DejaVuSans-Bold.ttf"))
        pdf.set_auto_page_break(auto=True, margin=16 + (SIGN_TABLE_H + 2 if framed else 0))
        pdf.alias_nb_pages()
        pdf.add_page()
        nl = {"new_x": XPos.LMARGIN, "new_y": YPos.NEXT}

        if report.letterhead and not report.framed:
            lh = report.letterhead
            if lh.logo:
                try:
                    pdf.image(io.BytesIO(lh.logo), x=pdf.l_margin, y=10, h=14)
                    pdf.set_xy(pdf.l_margin + 30, 10)
                except Exception:  # noqa: BLE001,S110 - a bad logo must not break the export
                    pass
            pdf.set_font("DejaVu", "B", 13)
            pdf.cell(0, 7, lh.name, **nl)
            pdf.set_font("DejaVu", "", 8)
            for line in lh.lines:
                pdf.set_x(pdf.l_margin + (30 if lh.logo else 0))
                pdf.cell(0, 4, line, **nl)
            pdf.ln(2)
            pdf.set_draw_color(234, 236, 240)
            pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
            pdf.ln(3)

        pdf.set_font("DejaVu", "B", 15)
        pdf.multi_cell(0, 8, report.title, **nl)
        pdf.ln(2)

        for block in report.blocks:
            t, data = block.get("type"), block.get("data") or {}
            if t == "heading":
                size = {1: 14, 2: 12, 3: 11}.get(int(data.get("level", 2)), 11)
                pdf.set_font("DejaVu", "B", size)
                pdf.multi_cell(0, 6, _s(data.get("text")), **nl)
                pdf.ln(1)
            elif t == "paragraph":
                pdf.set_font("DejaVu", "", 10)
                pdf.multi_cell(0, 5, _s(data.get("text")), **nl)
                pdf.ln(1)
            elif t == "kv":
                pdf.set_font("DejaVu", "", 9)
                rows = [[_s(r.get("label")), _s(r.get("value"))] for r in data.get("rows", [])]
                if rows and data.get("columns") == 2:  # compact: two label/value pairs per row
                    pdf.set_font("DejaVu", "", 8)
                    with pdf.table(col_widths=(17, 33, 17, 33), first_row_as_headings=False, line_height=4.5) as table:
                        for i in range(0, len(rows), 2):
                            table.row(rows[i] + (rows[i + 1] if i + 1 < len(rows) else ["", ""]))
                elif rows:
                    with pdf.table(col_widths=(35, 65), first_row_as_headings=False, line_height=5) as table:
                        for r in rows:
                            table.row(r)
                pdf.ln(2)
            elif t in ("table", "qc_table") and data.get("columns"):
                cols, widths, runs = table_layout(data)
                grouped = any(g for g, _, _ in runs)
                pdf.set_font("DejaVu", "", 8)
                with pdf.table(col_widths=tuple(widths), line_height=5, num_heading_rows=2 if grouped else 1,
                               text_align="LEFT") as table:  # fmt: skip
                    if grouped:
                        top = table.row()
                        for g, start, span in runs:
                            if g:
                                top.cell(g, colspan=span, align="C")
                            else:
                                top.cell(cols[start], rowspan=2)
                        sub = table.row()
                        for g, start, span in runs:
                            if g:
                                for c in cols[start : start + span]:
                                    sub.cell(c, align="C")
                    else:
                        table.row(cols)
                    for r in data.get("rows", []):
                        table.row([_s(r[i]) if i < len(r) else "" for i in range(len(cols))])
                pdf.ln(2)
            elif t == "qc_table":
                pdf.set_font("DejaVu", "", 9)
                pdf.multi_cell(0, 5, _s(data.get("text")), **nl)
            elif t == "checklist":
                pdf.set_font("DejaVu", "", 10)
                for item in data.get("items") or []:
                    mark = "☑" if item.get("checked") else "☐"
                    pdf.multi_cell(0, 5.5, f"{mark}  {_s(item.get('label'))}", **nl)
                pdf.ln(1)
            elif t == "signature":
                pdf.ln(8)
                pdf.set_font("DejaVu", "", 9)
                roles = data.get("roles") or []
                width = (pdf.w - pdf.l_margin - pdf.r_margin) / max(len(roles), 1)
                for _role in roles:
                    pdf.cell(width, 5, "______________________", align="C")
                pdf.ln(5)
                for role in roles:
                    signer = (data.get("signers") or {}).get(role, "")
                    pdf.cell(width, 5, f"{role}{(': ' + signer) if signer else ''}", align="C")
                pdf.ln(6)
            elif t == "divider":
                pdf.ln(1)
                pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())
                pdf.ln(2)
            elif t == "page_break":
                pdf.add_page()
            elif t == "image":
                img = report.images.get(_s(data.get("ref")))
                if img:
                    pdf.image(io.BytesIO(img), w=float(data.get("width_mm", 120)))
                    pdf.ln(2)
        return bytes(pdf.output())

    # ------------------------------------------------------------ DOCX
    def render_docx(self, report: Report) -> bytes:
        from docx import Document
        from docx.shared import Mm, Pt

        doc = Document()
        style = doc.styles["Normal"]
        style.font.name = "DejaVu Sans"
        style.font.size = Pt(10)
        if report.letterhead:
            lh = report.letterhead
            if lh.logo:
                try:
                    doc.add_picture(io.BytesIO(lh.logo), height=Mm(14))
                except Exception:  # noqa: BLE001,S110
                    pass
            p = doc.add_paragraph()
            run = p.add_run(lh.name)
            run.bold = True
            run.font.size = Pt(13)
            if report.framed and report.date:
                p.add_run(f"		{report.date}").font.size = Pt(9)
            for line in lh.lines:
                doc.add_paragraph(line).runs[0].font.size = Pt(8)
        if report.watermark:
            doc.add_paragraph(f"[{report.watermark}]").runs[0].bold = True
        doc.add_heading(report.title, level=1)
        for block in report.blocks:
            t, data = block.get("type"), block.get("data") or {}
            if t == "heading":
                doc.add_heading(_s(data.get("text")), level=min(max(int(data.get("level", 2)), 1), 4))
            elif t == "paragraph":
                doc.add_paragraph(_s(data.get("text")))
            elif t == "kv":
                rows = data.get("rows", [])
                per = 2 if data.get("columns") == 2 else 1  # compact: two label/value pairs per row
                if rows:
                    table = doc.add_table(rows=0, cols=2 * per)
                    table.style = "Table Grid"
                    for i in range(0, len(rows), per):
                        cells = table.add_row().cells
                        for k, r in enumerate(rows[i : i + per]):
                            cells[2 * k].text, cells[2 * k + 1].text = _s(r.get("label")), _s(r.get("value"))
            elif t in ("table", "qc_table") and data.get("columns"):
                cols, widths, runs = table_layout(data)
                grouped = any(g for g, _, _ in runs)
                heads = 2 if grouped else 1
                table = doc.add_table(rows=heads, cols=len(cols))
                table.style = "Table Grid"
                if grouped:
                    for g, start, span in runs:
                        if g:
                            table.cell(0, start).merge(table.cell(0, start + span - 1)).text = g
                            for i in range(start, start + span):
                                table.cell(1, i).text = cols[i]
                        else:
                            table.cell(0, start).merge(table.cell(1, start)).text = cols[start]
                else:
                    for i, c in enumerate(cols):
                        table.cell(0, i).text = c
                for r in data.get("rows", []):
                    cells = table.add_row().cells
                    for i, c in enumerate(r[: len(cols)]):
                        cells[i].text = _s(c)
                for row in table.rows:  # 170 mm usable width
                    for i, c in enumerate(row.cells[: len(widths)]):
                        c.width = Mm(170 * widths[i] / 100)
            elif t == "qc_table":
                doc.add_paragraph(_s(data.get("text")))
            elif t == "checklist":
                for item in data.get("items") or []:
                    doc.add_paragraph(f"{'☑' if item.get('checked') else '☐'}  {_s(item.get('label'))}")
            elif t == "signature":
                roles = data.get("roles") or []
                if roles:
                    table = doc.add_table(rows=2, cols=len(roles))
                    for i, role in enumerate(roles):
                        table.rows[0].cells[i].text = "\n\n______________________"
                        table.rows[1].cells[i].text = role
            elif t == "divider":
                doc.add_paragraph("_" * 60)
            elif t == "page_break":
                doc.add_page_break()
            elif t == "image":
                img = report.images.get(_s(data.get("ref")))
                if img:
                    doc.add_picture(io.BytesIO(img), width=Mm(float(data.get("width_mm", 120))))
        if report.framed:
            ft = doc.sections[0].footer
            sig = ft.add_table(rows=4, cols=len(SIGN_ROLES) + 1, width=Mm(170))
            sig.style = "Table Grid"
            filled = list(report.signers) + [("", "")] * len(SIGN_ROLES)
            for r, label in enumerate(("", "Name", "Signature", "Date")):
                sig.cell(r, 0).text = label
                for i, role in enumerate(SIGN_ROLES):
                    name, date = filled[i]
                    sig.cell(r, i + 1).text = role if r == 0 else name if r == 1 else date if r == 3 else "\n"
        if report.footer:
            doc.sections[0].footer.paragraphs[0].text = report.footer
        buf = io.BytesIO()
        doc.save(buf)
        return buf.getvalue()


@lru_cache
def get_exporter() -> DocumentExportProvider:
    return FpdfDocxExporter()
