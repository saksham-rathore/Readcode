from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from filelock import FileLock
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .config import Settings
from .model_providers import Model, get_model
from .models import CustomAgent, ProviderConnection
from .plan_access import has_server_model_access


def cipher(settings: Settings) -> Fernet:
    key = settings.custom_agent_encryption_key.get_secret_value()
    if not key:
        if settings.app_env != "development":
            raise HTTPException(503, "Set CUSTOM_AGENT_ENCRYPTION_KEY on the API server before adding your own agent.")
        path = Path(settings.workspace_dir) / ".custom-agent.key"
        path.parent.mkdir(parents=True, exist_ok=True)
        with FileLock(f"{path}.lock"):
            if not path.exists():
                path.write_bytes(Fernet.generate_key())
                path.chmod(0o600)
            key = path.read_text().strip()
    try:
        return Fernet(key.encode())
    except ValueError:
        raise HTTPException(503, "CUSTOM_AGENT_ENCRYPTION_KEY must be a valid Fernet key.") from None


def public_id(agent: CustomAgent) -> str:
    return f"custom-{agent.id.replace('-', '')}"


async def require_agent(db: AsyncSession, owner: str, settings: Settings, agent_id: str) -> Model:
    if agent_id in {"cursor", "copilot"}:
        connection = await db.get(ProviderConnection, (owner, agent_id))
        if connection is None:
            raise HTTPException(422, "Connect this provider before choosing it.")
        try:
            token = cipher(settings).decrypt(connection.encrypted_token.encode()).decode()
        except InvalidToken:
            raise HTTPException(503, "This provider connection could not be read. Connect it again.") from None
        return Model("Cursor" if agent_id == "cursor" else "GitHub Copilot", "auto", "", SecretStr(token), agent_id)
    if agent_id.startswith("custom-"):
        raw = agent_id.removeprefix("custom-")
        if len(raw) != 32:
            raise HTTPException(422, "Choose a configured workspace agent.")
        try:
            from uuid import UUID
            identifier = str(UUID(hex=raw))
        except ValueError:
            raise HTTPException(422, "Choose a configured workspace agent.") from None
        agent = await db.scalar(select(CustomAgent).where(CustomAgent.id == identifier, CustomAgent.owner_id == owner))
        if agent is None:
            raise HTTPException(422, "Choose a configured workspace agent.")
        try:
            key = cipher(settings).decrypt(agent.encrypted_api_key.encode()).decode()
        except InvalidToken:
            raise HTTPException(503, "This agent's key could not be read. Save it again.") from None
        return Model(agent.label, agent.model, agent.base_url, SecretStr(key), agent.protocol, 0.2)
    model = get_model(settings, agent_id)
    if not await has_server_model_access(db, owner):
        raise HTTPException(403, "An active Plus or Pro plan is required for included models. Add your own API key to use a personal model.")
    return model
