#!/usr/bin/env python3
"""Local SDK fixes for OpenHands agent tools.

1. FileEditor creates a missing parent directory (planning_file_editor writes
   .agents_tmp/PLAN.md before the directory exists).
2. VisionInspectAction accepts image_index=-1 as "latest image" (agents use it
   when they do not know the index) and returns a clear error when no images
   exist instead of raising IndexError.
"""

from pathlib import Path

import openhands.tools.file_editor.editor as editor
import openhands.sdk.tool.builtins.vision_inspect as vision


def patch_editor() -> bool:
    path = Path(editor.__file__)
    source = path.read_text()
    if "path.parent.mkdir(parents=True, exist_ok=True)" in source:
        return False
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
        raise SystemExit("FileEditor write_file anchor not found")
    path.write_text(source.replace(needle, replacement, 1))
    return True


def patch_vision() -> bool:
    path = Path(vision.__file__)
    source = path.read_text()
    changed = False
    if "ge=-1," not in source:
        old = """    image_index: int = Field(
        ge=0,
        description=(
            \"Zero-based index of the image to inspect. Images are numbered in \"
"""
        new = """    image_index: int = Field(
        ge=-1,
        description=(
            \"Zero-based index of the image to inspect; -1 selects the latest image. Images are numbered in \"
"""
        if old not in source:
            raise SystemExit("VisionInspectAction image_index anchor not found")
        source = source.replace(old, new, 1)
        changed = True
    old2 = """        image_urls = _conversation_image_urls(conversation)
        if action.image_index >= len(image_urls):
"""
    new2 = """        image_urls = _conversation_image_urls(conversation)
        if not image_urls:
            return VisionInspectObservation.from_text(
                text="No images are available in this conversation.",
                is_error=True,
                image_index=action.image_index,
                question=action.question,
                profile_name=profile_name,
            )
        if action.image_index >= len(image_urls):
"""
    if old2 in source:
        source = source.replace(old2, new2, 1)
        changed = True
    if changed:
        path.write_text(source)
    return changed


changed = [patch_editor(), patch_vision()]
print("patched", changed)
