"""Encryption helpers for user-delegated Google OAuth credentials."""
from __future__ import annotations

from cryptography.fernet import Fernet, InvalidToken

from .config import get_settings
from .errors import AppError


def _fernet() -> Fernet:
    key = get_settings().gmail_token_encryption_key
    if not key:
        raise AppError(503, "GMAIL_NOT_CONFIGURED", "Set GMAIL_TOKEN_ENCRYPTION_KEY before connecting Gmail.")
    try:
        return Fernet(key.encode("ascii"))
    except (ValueError, UnicodeEncodeError):
        raise AppError(503, "GMAIL_ENCRYPTION_CONFIG", "GMAIL_TOKEN_ENCRYPTION_KEY must be a valid Fernet key.")


def encrypt_secret(value: str) -> str:
    return _fernet().encrypt(value.encode("utf-8")).decode("ascii")


def decrypt_secret(value: str) -> str:
    try:
        return _fernet().decrypt(value.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError, UnicodeEncodeError):
        raise AppError(503, "GMAIL_CREDENTIALS_UNREADABLE", "Stored Gmail credentials cannot be decrypted. Reconnect Gmail.")
