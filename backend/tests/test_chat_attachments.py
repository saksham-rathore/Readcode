import base64
import unittest

from fastapi import HTTPException

from app.chat_attachments import user_message
from app.schemas import ChatAttachment, ChatRequest


def attachment(name: str, mime: str, content: bytes) -> ChatAttachment:
    return ChatAttachment(name=name, mime_type=mime, data=base64.b64encode(content).decode())


class ChatAttachmentTests(unittest.TestCase):
    def test_text_file_is_added_to_prompt(self):
        result = user_message("Explain this", [attachment("notes.txt", "text/plain", b"hello")], "openai")
        self.assertIn("Attached file: notes.txt\nhello", result["content"])

    def test_image_uses_provider_format(self):
        item = attachment("picture.png", "image/png", b"\x89PNG\r\n\x1a\n")
        openai = user_message("Look", [item], "openai")
        anthropic = user_message("Look", [item], "anthropic")
        self.assertEqual(openai["content"][1]["type"], "image_url")
        self.assertEqual(anthropic["content"][1]["source"]["media_type"], "image/png")

    def test_unsupported_binary_is_rejected(self):
        with self.assertRaises(HTTPException):
            user_message("Read", [attachment("archive.zip", "application/zip", b"data")], "openai")

    def test_request_restricts_attachment_count(self):
        item = attachment("notes.txt", "text/plain", b"a")
        with self.assertRaises(Exception):
            ChatRequest(prompt="Read", attachments=[item] * 5)


if __name__ == "__main__":
    unittest.main()
