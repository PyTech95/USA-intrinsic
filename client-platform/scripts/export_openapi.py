"""Write the description of the API to docs/openapi.json.

The portal and the phone app generate their TypeScript types from this file, so the three
parts cannot drift apart. Run through `make gen-api-types`:

    cd api && MONGO_URL=memory:// .venv/bin/python ../scripts/export_openapi.py
"""
import json
import os
import pathlib
import sys

os.environ.setdefault("ENV", "local")
os.environ.setdefault("MONGO_URL", "memory://")          # nothing is read or written: only the description is built
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "api"))

from app.main import create_app  # noqa: E402

out = pathlib.Path(__file__).resolve().parent.parent / "docs" / "openapi.json"
schema = create_app().openapi()
out.write_text(json.dumps(schema, indent=1, sort_keys=True) + "\n")
where = out.relative_to(out.parent.parent)
print(f"{where}: {len(schema['paths'])} paths, {len(schema['components']['schemas'])} schemas")
