"""Validate required local configuration without exposing values before serving."""
import os
from pathlib import Path
import sys
import uvicorn
from app.persistence import SERVICE


def main():
    required = ["APP_ENV", "DB_HOST", "DB_PASSWORD_FILE", "JWT_PRIVATE_KEY_PATH", "JWT_PUBLIC_KEY_PATH"]
    if SERVICE == "diagnosis":
        required += ["S3_ENDPOINT_URL", "S3_REGION", "S3_BUCKET", "S3_CREDENTIALS_FILE"]
    for key in required:
        value = os.environ.get(key)
        if not value:
            print("configuration_invalid: " + key, flush=True)
            return 1
        if key.endswith(("_FILE", "_PATH")):
            try:
                if not Path(value).read_text().strip():
                    raise ValueError()
            except Exception:
                print("configuration_invalid: " + key, flush=True)
                return 1
    if os.environ["APP_ENV"] not in {"local", "production"}:
        print("configuration_invalid: APP_ENV (allowed: local, production)", flush=True)
        return 1
    try:
        from app.infrastructure.tokens import TokenManager
        manager = TokenManager.from_environment()
        import uuid
        probe = manager.create_access_token(uuid.uuid4(), "USER")
        manager.decode_access_token(probe)
    except Exception:
        print("configuration_invalid: JWT Ed25519 keys", flush=True)
        return 1
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, access_log=False)
    return 0


if __name__ == "__main__":
    sys.exit(main())
