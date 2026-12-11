from datetime import datetime
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, SecretStr, field_validator


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    repository_url: HttpUrl | None = None


class ProjectRead(BaseModel):
    id: str
    name: str
    repository_url: str | None
    created_at: datetime
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)


class ChatRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=12000)
    attachments: list["ChatAttachment"] = Field(default_factory=list, max_length=4)
    conversation_id: str | None = None
    project_id: str | None = None
    github_token: SecretStr | None = None

    @field_validator("github_token")
    @classmethod
    def valid_github_token(cls, value: SecretStr | None) -> SecretStr | None:
        if value is not None and not re.fullmatch(r"[A-Za-z0-9_]{10,255}", value.get_secret_value()):
            raise ValueError("Enter a valid GitHub repository write token.")
        return value


class ChatAttachment(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    mime_type: str = Field(min_length=1, max_length=100)
    data: str = Field(min_length=1, max_length=8_000_000)


class ChatResponse(BaseModel):
    conversation_id: str
    answer: str
    model: str


class WorkspaceModelRead(BaseModel):
    id: str
    label: str
    model: str
    available: bool
    access: Literal["included", "plan_required", "setup_required", "personal"] = "personal"


class ThreadCreate(BaseModel):
    title: str = Field(min_length=1, max_length=180, pattern=r"\S")
    agent_id: str = Field(default="default", pattern=r"^[A-Za-z0-9_-]{1,64}$")


class ThreadTask(BaseModel):
    agent_id: str = Field(pattern=r"^[A-Za-z0-9_-]{1,64}$")
    task_status: Literal["open", "in_progress", "done"]


class ThreadRead(BaseModel):
    id: str
    project_id: str | None
    title: str
    agent_id: str
    avatar: Literal["clover", "ghost", "flower", "mech", "square", "orange", "hexagon", "star"]
    preview: str = ""
    preview_role: str | None = None
    task_status: Literal["open", "in_progress", "done"]
    updated_at: datetime
    model_config = ConfigDict(from_attributes=True)


class MessageRead(BaseModel):
    id: str
    role: str
    content: str
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)


class ThreadHistory(ThreadRead):
    messages: list[MessageRead]