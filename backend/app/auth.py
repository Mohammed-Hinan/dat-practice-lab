"""Lightweight, dependency-free PBKDF2 password hashing and HMAC session tokens."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from pathlib import Path
from typing import Any, Dict, Optional, Tuple


USERNAME_RE = re.compile(r"^[a-z0-9._-]{3,24}$")
_PBKDF2_ITERATIONS_NEW = 600_000
_PBKDF2_ITERATIONS_LEGACY = 120_000
_CACHED_SECRET: Optional[bytes] = None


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
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, _PBKDF2_ITERATIONS_NEW
    )
    return salt.hex(), f"pbkdf2${_PBKDF2_ITERATIONS_NEW}${digest.hex()}"


def verify_password(password: str, salt_hex: str, expected_hash_hex: str) -> bool:
    try:
        salt = bytes.fromhex(salt_hex)
        if expected_hash_hex.startswith("pbkdf2$"):
            parts = expected_hash_hex.split("$", 2)
            if len(parts) != 3:
                return False
            iters = max(100_000, min(2_000_000, int(parts[1])))
            expected_hex = parts[2]
            actual_hex = hashlib.pbkdf2_hmac(
                "sha256", password.encode("utf-8"), salt, iters
            ).hex()
            return hmac.compare_digest(actual_hex, expected_hex)

        # Backwards-compatible check for legacy 120k-iteration accounts
        actual_hex = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt, _PBKDF2_ITERATIONS_LEGACY
        ).hex()
        return hmac.compare_digest(actual_hex, expected_hash_hex)
    except Exception:
        return False


def _signing_secret() -> bytes:
    global _CACHED_SECRET
    env_sec = os.environ.get("DAT_AUTH_SECRET", "").strip()
    if env_sec:
        return hashlib.sha256(f"dat-auth-v2:{env_sec}".encode("utf-8")).digest()

    if _CACHED_SECRET is not None:
        return _CACHED_SECRET

    # Persist an independent random 256-bit+ secret locally so tokens never reuse GEMINI_API_KEY
    # or fall back to a public hardcoded string.
    repo_root = Path(__file__).resolve().parent.parent.parent
    secret_file = repo_root / "data" / ".auth_secret"
    try:
        secret_file.parent.mkdir(parents=True, exist_ok=True)
        if secret_file.is_file():
            stored = secret_file.read_text(encoding="utf-8").strip()
            if len(stored) >= 32:
                _CACHED_SECRET = hashlib.sha256(stored.encode("utf-8")).digest()
                return _CACHED_SECRET
        generated = secrets.token_urlsafe(48)
        secret_file.write_text(generated, encoding="utf-8")
        try:
            os.chmod(secret_file, 0o600)
        except OSError:
            pass
        _CACHED_SECRET = hashlib.sha256(generated.encode("utf-8")).digest()
        return _CACHED_SECRET
    except OSError:
        # Ephemeral per-process CSPRNG secret as last resort if filesystem is read-only
        _CACHED_SECRET = secrets.token_bytes(32)
        return _CACHED_SECRET


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(s: str) -> bytes:
    pad = "=" * (-len(s) % 4)
    return base64.urlsafe_b64decode(s + pad)


def create_access_token(
    user: Dict[str, Any], ttl_seconds: int = 60 * 60 * 24 * 14
) -> str:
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
