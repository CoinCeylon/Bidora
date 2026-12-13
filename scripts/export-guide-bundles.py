"""Assemble the guide editions and their linked local assets."""

from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
OUTPUT = ROOT / "output"


def guide_files(directory, title):
    for name in ("README.md", "guide.html", f"{title}.pdf", f"{title}.docx"):
        yield directory / name
    for folder in ("examples", "images"):
        yield from sorted(path for path in (directory / folder).glob("*") if path.is_file())


def write_bundle(name, files, base):
    destination = OUTPUT / name
    pending = destination.with_suffix(".zip.tmp")
    with ZipFile(pending, "w", ZIP_DEFLATED) as bundle:
        for path in files:
            bundle.write(path, path.relative_to(base))
    with ZipFile(pending) as bundle:
        if bundle.testzip() is not None:
            raise ValueError(f"Broken archive: {name}")
    pending.replace(destination)
    print(destination)


OUTPUT.mkdir(exist_ok=True)
user = tuple(guide_files(DOCS / "user-guide", "Bidora-User-Guide"))
technical = tuple(guide_files(DOCS / "technical-guide", "Bidora-Technical-Guide"))
write_bundle("Bidora-Guidebook.zip", user, DOCS / "user-guide")
write_bundle("Bidora-Technical-Guidebook.zip", (*technical, *user), DOCS)
