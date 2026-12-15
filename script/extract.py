# uv run --with pymupdf extract.py
import pymupdf

with pymupdf.open("../seed/Build-a-large-language-models.pdf") as doc:
    text = "\n".join(
        page.get_text("text", sort=True)
        for page in doc
    )

with open("llm.txt", "w", encoding="utf-8") as f:
    f.write(text)