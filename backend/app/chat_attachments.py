"""Validate composer attachments and build provider-native user content."""
import base64
import binascii
from io import BytesIO
from pathlib import PurePath
from zipfile import BadZipFile, ZipFile
from xml.etree import ElementTree

from fastapi import HTTPException
from pypdf import PdfReader

from .schemas import ChatAttachment

TEXT_EXTENSIONS = {".txt", ".md", ".json", ".js", ".jsx", ".ts", ".tsx", ".css", ".html", ".py", ".yaml", ".yml", ".csv", ".xml", ".svg", ".log"}
IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp", "image/gif"}
MAX_BYTES = 4_000_000
MAX_EXTRACTED = 24_000


def user_message(prompt: str, attachments: list[ChatAttachment], protocol: str) -> dict:
    if not attachments:
        return {"role": "user", "content": prompt}
    text = prompt
    images: list[tuple[str, str]] = []
    for attachment in attachments:
        name = PurePath(attachment.name).name
        if name != attachment.name or not name or any(ord(char) < 32 for char in name):
            raise HTTPException(422, "Choose a file with a valid name.")
        try:
            content = base64.b64decode(attachment.data, validate=True)
        except (ValueError, binascii.Error):    
            raise HTTPException(422, "Attachment data is invalid.") from None
        if not content or len(content) > MAX_BYTES:
            raise HTTPException(413, "Each attachment must be under 4 MB.")
        suffix = PurePath(name).suffix.lower()
        if attachment.mime_type in IMAGE_TYPES:
            valid_image = {
                "image/png": content.startswith(b"\x89PNG\r\n\x1a\n"),
                "image/jpeg": content.startswith(b"\xff\xd8\xff"),
                "image/gif": content.startswith((b"GIF87a", b"GIF89a")),
                "image/webp": content.startswith(b"RIFF") and content[8:12] == b"WEBP",
            }[attachment.mime_type]
            if not valid_image:
                raise HTTPException(422, "This image could not be read.")
            if protocol not in {"openai", "anthropic"}:
                raise HTTPException(422, "Select an image-capable API model for image attachments.")
            images.append((attachment.mime_type, attachment.data))
            continue
        if suffix == ".pdf":
            try:
                reader = PdfReader(BytesIO(content))
                extracted = "\n".join(page.extract_text() or "" for page in reader.pages[:30])
            except Exception:
                raise HTTPException(422, "This PDF could not be read.") from None
        elif suffix == ".docx":
            try:
                with ZipFile(BytesIO(content)) as document:
                    if document.getinfo("word/document.xml").file_size > 1_000_000:
                        raise HTTPException(413, "This Word document is too large to read.")
                    root = ElementTree.fromstring(document.read("word/document.xml"))
                extracted = " ".join(node.text or "" for node in root.iter() if node.tag.endswith("}t"))
            except (BadZipFile, KeyError, ElementTree.ParseError):
                raise HTTPException(422, "This Word document could not be read.") from None
        elif suffix in TEXT_EXTENSIONS:
            try:
                extracted = content.decode("utf-8-sig")
            except UnicodeDecodeError:
                raise HTTPException(422, "Choose a UTF-8 text file.") from None
        else:
            raise HTTPException(422, "Supported files: images, PDF, DOCX, and UTF-8 text or code.")
        if not extracted.strip():
            raise HTTPException(422, f"No readable text found in {name}.")
        text += f"\n\nAttached file: {name}\n{extracted[:MAX_EXTRACTED]}"
    if not images:
        return {"role": "user", "content": text}
    if protocol == "anthropic":
        blocks = [{"type": "text", "text": text}]
        blocks += [{"type": "image", "source": {"type": "base64", "media_type": mime, "data": data}} for mime, data in images]
    else:
        blocks = [{"type": "text", "text": text}]
        blocks += [{"type": "image_url", "image_url": {"url": f"data:{mime};base64,{data}"}} for mime, data in images]
    return {"role": "user", "content": blocks}
