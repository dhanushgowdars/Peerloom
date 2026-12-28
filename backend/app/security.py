"""Passwords, tokens and codes."""

import hashlib
import hmac
import secrets
from threading import BoundedSemaphore

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

_hasher = PasswordHasher()  # Argon2id
# Each hash uses 64 MiB. The limit stops a burst of sign-ins from using all the memory.
_hashing = BoundedSemaphore(4)
_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # No I, O, 0 or 1


def hash_password(password: str) -> str:
    with _hashing:
        return _hasher.hash(password)


_UNUSED_HASH = _hasher.hash(secrets.token_urlsafe())


def verify_password(stored: str | None, password: str) -> bool:
    """Check a password. An account without one takes just as long to refuse."""
    with _hashing:
        try:
            _hasher.verify(stored or _UNUSED_HASH, password)
        except VerifyMismatchError:
            return False
    return stored is not None


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def new_invite_code() -> str:
    """80 random bits, in four groups that are easy to read aloud."""
    return "-".join("".join(secrets.choice(_ALPHABET) for _ in range(4)) for _ in range(4))


def normalise_invite_code(code: str) -> str:
    return "".join(c for c in code.upper() if c.isalnum())


def hash_token(token: str) -> bytes:
    """Hash a random token. A fast hash is enough, because it cannot be guessed."""
    return hashlib.sha256(token.encode()).digest()


def csrf_token(session_token: str) -> str:
    """Derive the anti-forgery token, so that it needs no storage of its own."""
    return hmac.new(session_token.encode(), b"csrf", hashlib.sha256).hexdigest()


def tokens_match(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())
