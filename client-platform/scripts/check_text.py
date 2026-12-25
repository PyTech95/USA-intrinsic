"""Text scan for the whole client-platform folder. Part of `make check`.

It fails when a file that goes into git contains:
  1. the company's name in a short form (the full name is always "Intrinsic Technology Group"),
  2. the name of a competitor or of the product the brief says not to copy,
  3. something that looks like a secret (a key, a token, a password, a connection string),
  4. a claim the brief forbids ("HIPAA compliant", "SOC 2", "bank-grade" and similar).

Lower-case technical identifiers such as the domain name or the database name are not names a
person reads, and are allowed. A line can be excused with the marker `scan:allow` and a reason;
every use of the marker is listed in the output so it stays visible.

    python3 scripts/check_text.py            # from the client-platform folder
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SKIP_DIRS = {"node_modules", ".venv", "dist", "dist-web", ".expo", ".expo-export-check", "__pycache__", ".pytest_cache", ".ruff_cache", "uploads",
             "ios", "android", "htmlcov", "coverage", ".git"}
SKIP_FILES = {"package-lock.json", "api-types.ts", "openapi.json", "OFL.txt", "check_text.py", ".coverage"}
TEXT_SUFFIXES = {".py", ".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".md", ".html", ".css", ".yml", ".yaml", ".toml", ".ini", ".txt", ".conf", ".service",
                 ".sh", ".example", ".webmanifest", ".svg", ".cfg", ""}

FULL_NAME = "Intrinsic Technology Group"
RULES = [
    # 1. Short forms of the company name.
    ("short company name", re.compile(r"\bIntrinsic\b(?! Technology Group)")),
    ("short company name", re.compile(r"\bITG\b")),
    ("short company name", re.compile(r"\bIntrinsic America\b")),
    # 2. Competitors and the product the brief says not to copy.
    ("competitor name", re.compile(r"\b(Thrive|ServiceNow)\b", re.I)),
    # 3. Things that look like secrets.
    ("secret", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("secret", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("secret", re.compile(r"\b(ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{30,}")),
    ("secret", re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}")),
    ("secret", re.compile(r"\beyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}")),                      # a signed token
    ("secret", re.compile(r"\b(mongodb(\+srv)?|postgres(ql)?|mysql|redis|amqp)://[^\s:/@]+:[^\s@/]+@")),             # address with a password
    ("secret", re.compile(r"\bExponentPushToken\[[A-Za-z0-9_-]{15,}\]")),
    ("secret", re.compile(r"""(?ix)\b(password|passwd|pwd|secret|api[_-]?key|access[_-]?key|private[_-]?key|auth[_-]?token)\b
                               \s*[:=]\s*["'][^"'\s$<{]{12,}["']""")),
    # 4. Claims the brief forbids.
    ("forbidden claim", re.compile(r"\b(HIPAA[- ]compliant|SOC ?2|bank[- ]grade|military[- ]grade|ISO ?27001 certified|100% secure|unhackable)\b", re.I)),
]


def files():
    for path in sorted(ROOT.rglob("*")):
        if not path.is_file() or any(part in SKIP_DIRS for part in path.relative_to(ROOT).parts):
            continue
        if path.name in SKIP_FILES or path.suffix.lower() not in TEXT_SUFFIXES:
            continue
        yield path


def main() -> int:
    problems, excused, count = [], [], 0
    for path in files():
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        count += 1
        rel = path.relative_to(ROOT)
        for number, line in enumerate(text.splitlines(), 1):
            for kind, pattern in RULES:
                match = pattern.search(line)
                if not match:
                    continue
                entry = f"{rel}:{number}: {kind}: {match.group(0)[:60]!r}"
                (excused if "scan:allow" in line else problems).append(entry)
    for entry in excused:
        print("allowed  ", entry)
    for entry in problems:
        print("PROBLEM  ", entry)
    print(f"Text scan: {count} files, {len(problems)} problems, {len(excused)} allowed lines. The full company name is \"{FULL_NAME}\".")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
