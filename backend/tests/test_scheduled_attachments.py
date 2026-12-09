"""Scheduled image payloads survive schema validation and provider formatting."""
import base64
import unittest

from app.chat_attachments import user_message
from app.workspace import ScheduleInput


class ScheduledAttachmentTests(unittest.TestCase):
    def test_image_payload_is_accepted_for_scheduled_prompt(self):
        image = {"name": "reference.png", "mime_type": "image/png",
                 "data": base64.b64encode(b"\x89PNG\r\n\x1a\nimage").decode()}
        payload = ScheduleInput.model_validate({
            "project_id": "00000000-0000-0000-0000-000000000001",
            "agent_id": "default", "prompt": "Match the reference", "attachments": [image],
            "run_at": "2027-01-01T12:00:00", "timezone": "UTC",
        })
        message = user_message(payload.prompt, payload.attachments, "openai")
        self.assertEqual(message["content"][1]["type"], "image_url")
        self.assertTrue(message["content"][1]["image_url"]["url"].startswith("data:image/png;base64,"))

    def test_schedule_limits_images_to_one(self):
        image = {"name": "reference.png", "mime_type": "image/png", "data": "AA=="}
        with self.assertRaises(ValueError):
            ScheduleInput.model_validate({
                "project_id": "00000000-0000-0000-0000-000000000001",
                "agent_id": "default", "prompt": "Test", "attachments": [image, image],
                "run_at": "2027-01-01T12:00:00", "timezone": "UTC",
            })
