"""Lightweight, dependency-free PBKDF2 password hashing and HMAC session tokens."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import time
from typing import Any, Dict, Optional, Tuple


USERNAME_RE = re.compile(r"^[a-z0-9._-]{3,24}$")


def normalize_username(raw: str) -> str:
    return re.sub(r"\s+", "", str(raw or "").strip().lower())


def validate_username(raw: str) -> str:
    uname = normalize_username(raw)
    if not USERNAME_RE.match(uname):
        raise ValueError(
            "Username must be 3–24 characters (letters, numbers, dots, underscores, or hyphens)."
        )
    return uname


def hash_password(password: str, salt_hex: Optional[str] = None) -> Tuple[str, str]:
    salt = bytes.fromhex(salt_hex) if salt_hex else os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return salt.hex(), digest.hex()


def verify_password(password: str, salt_hex: str, expected_hash_hex: str) -> bool:
    try:
        _, actual_hex = hash_password(password, salt_hex=salt_hex)
        return hmac.compare_digest(actual_hex, expected_hash_hex)
    except Exception:
        return False


def _signing_secret() -> bytes:
    env_sec = os.environ.get("DAT_AUTH_SECRET", "").strip()
    if env_sec:
        return env_sec.encode("utf-8")
    seed = os.environ.get("GEMINI_API_KEY", "").strip() or "dat-practice-lab-studio-local"
    return hashlib.sha256(f"dat-lab-auth:{seed}".encode("utf-8")).digest()


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(s: str) -> bytes:
    pad = "=" * (-len(s) % 4)
    return base64.urlsafe_b64decode(s + pad)


def create_access_token(user: Dict[str, Any], ttl_seconds: int = 60 * 60 * 24 * 60) -> str:
    payload = {
        "uid": user["id"],
        "username": user["username"],
        "display_name": user["display_name"],
        "profile_code": user["profile_code"],
        "exp": int(time.time()) + ttl_seconds,
    }
    raw_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = hmac.new(_signing_secret(), raw_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{raw_b64}.{_b64url_encode(sig)}"


def verify_access_token(token: str) -> Optional[Dict[str, Any]]:
    try:
        parts = str(token or "").strip().split(".")
        if len(parts) != 2:
            return None
        raw_b64, sig_b64 = parts
        expected_sig = hmac.new(_signing_secret(), raw_b64.encode("ascii"), hashlib.sha256).digest()
        actual_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, actual_sig):
            return None
        payload = json.loads(_b64url_decode(raw_b64).decode("utf-8"))
        if not isinstance(payload, dict) or int(payload.get("exp", 0)) < int(time.time()):
            return None
        if not payload.get("uid") or not payload.get("username") or not payload.get("profile_code"):
            return None
        return payload
    except Exception:
        return None
