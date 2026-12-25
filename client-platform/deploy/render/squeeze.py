"""Keep a gzip copy beside every text file of the given folders, so the demo server (serve.py)
never spends its small share of a processor on compressing. Run once when the image is built:

    python deploy/render/squeeze.py portal/dist mobile/dist-web deploy/render/site
"""
import gzip
import sys
from pathlib import Path

# The same list as in serve.py.
SQUEEZED = {".html", ".js", ".css", ".json", ".svg", ".webmanifest", ".txt", ".map", ".ico"}


def squeeze(folder: Path) -> tuple[int, int, int]:
    count = before = after = 0
    for file in sorted(folder.rglob("*")):
        if not file.is_file() or file.suffix not in SQUEEZED or file.stat().st_size < 1024:
            continue
        data = file.read_bytes()
        small = gzip.compress(data, compresslevel=9, mtime=0)
        if len(small) >= len(data) * 0.9:
            continue                                     # not worth a second copy
        file.with_name(file.name + ".gz").write_bytes(small)
        count, before, after = count + 1, before + len(data), after + len(small)
    return count, before, after


if __name__ == "__main__":
    for name in sys.argv[1:]:
        n, before, after = squeeze(Path(name))
        print(f"{name}: {n} files, {before / 1e6:.1f} MB -> {after / 1e6:.1f} MB")
