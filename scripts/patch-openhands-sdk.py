#!/usr/bin/env python3
"""Make the SDK editor create a missing parent directory before writing.

Planning can start before `.agents_tmp` exists (or the directory can disappear
with a workspace), causing FileEditor's atomic write to fail with ENOENT.
Creating the parent in write_file is safe for normal edits and fixes the
planning file editor for every workspace.
"""

from pathlib import Path

import openhands.tools.file_editor.editor as editor


path = Path(editor.__file__)
source = path.read_text()
if "path.parent.mkdir(parents=True, exist_ok=True)" in source:
    print("SDK editor already patched")
    raise SystemExit(0)
needle = """        self.validate_file(path)
        try:
            self._atomic_write(path, file_text, encoding)
"""
replacement = """        self.validate_file(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        try:
            self._atomic_write(path, file_text, encoding)
"""
if needle not in source:
    raise SystemExit("SDK editor write_file anchor not found")
path.write_text(source.replace(needle, replacement, 1))
print(f"Patched {path}")
