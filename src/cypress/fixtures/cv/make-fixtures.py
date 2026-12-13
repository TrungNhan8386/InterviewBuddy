"""Regenerates the CV PDF fixtures of the system tests (SCRUM-292). Owner: Khang.

    python3 cypress/fixtures/cv/make-fixtures.py      (needs: pip install reportlab)

Anonymous sample content only. The PDFs are committed, so the tests do not need Python.
"""
from pathlib import Path
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

HERE = Path(__file__).parent

CV_LINES = [
    "Nguyen Van A - Frontend Intern candidate (sample CV for tests)",
    "Education: Third-year Information Technology student.",
    "Skills: JavaScript, React, HTML, CSS, Git, basic Node.js.",
    "Project: Book store website built with React and Node.js, team of 4.",
    "Testing: wrote unit tests with Vitest for a class project.",
    "Activities: member of the university IT club, wrote weekly tech posts.",
]


def text_pdf(path, lines, pages=1):
    c = canvas.Canvas(str(path), pagesize=A4)
    c.setTitle("Sample CV")
    for page in range(pages):
        y = 800
        for line in lines:
            c.drawString(60, y, line)
            y -= 22
        c.showPage()
    c.save()


def image_only_pdf(path):
    # Only shapes, no text layer: the app treats it like a scanned CV.
    c = canvas.Canvas(str(path), pagesize=A4)
    for i in range(12):
        c.rect(60, 760 - i * 30, 300 + (i % 3) * 60, 14, fill=1)
    c.showPage()
    c.save()


text_pdf(HERE / "cv-text.pdf", CV_LINES)
text_pdf(HERE / "cv-two-pages.pdf", CV_LINES, pages=2)
image_only_pdf(HERE / "cv-scanned.pdf")
(HERE / "cv-broken.pdf").write_bytes(b"%PDF-1.4\nthis is not a real PDF body\n%%EOF\n")
(HERE / "not-a-pdf.txt").write_text("Plain text file, not a PDF.\n", encoding="utf-8")
print("CV fixtures written to", HERE)
