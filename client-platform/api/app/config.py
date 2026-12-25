"""Settings for the client platform API. Every value comes from the environment (see .env.example)."""
import re
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

from .permissions import STAFF_ROLES

COMPANY_NAME = "Intrinsic Technology Group"
SAMPLE_ORG_SLUG = "sample-client"
SAMPLE_EMAIL_DOMAIN = "sampleclient.example"
STAFF_SAMPLE_DOMAIN = "staff.sampleclient.example"


def parse_demo_staff(value: str) -> list[dict]:
    """DEMO_STAFF_ACCOUNTS: staff accounts for named people in a demo, so they sign in with their
    own address. Entries are separated by ';', the parts of an entry by '|':

        address|Full name|role|job title        (the job title may be left out)

    The role is one of the staff roles. A problem is reported by the number of the entry, never
    by its text, so no address ends up in a log."""
    out: list[dict] = []
    seen: set[str] = set()
    for n, raw in enumerate((e for e in value.split(";") if e.strip()), 1):
        parts = [p.strip() for p in raw.split("|")]
        if len(parts) not in (3, 4):
            raise ValueError(f"DEMO_STAFF_ACCOUNTS, entry {n}: write address|name|role, or "
                             "address|name|role|job title.")
        email, name, role = parts[0].lower(), parts[1], parts[2]
        if not re.fullmatch(r"[^@\s|;]+@[^@\s|;]+\.[^@\s|;]+", email):
            raise ValueError(f"DEMO_STAFF_ACCOUNTS, entry {n}: the first part must be an email address.")
        if not 2 <= len(name) <= 120:
            raise ValueError(f"DEMO_STAFF_ACCOUNTS, entry {n}: the name must have 2 to 120 characters.")
        if role not in STAFF_ROLES:
            raise ValueError(f"DEMO_STAFF_ACCOUNTS, entry {n}: the role must be one of {', '.join(STAFF_ROLES)}.")
        if email in seen:
            raise ValueError(f"DEMO_STAFF_ACCOUNTS, entry {n}: that address is already in an earlier entry.")
        seen.add(email)
        title = parts[3][:120] if len(parts) == 4 and parts[3] else None
        out.append({"email": email, "name": name, "role": role, "job_title": title})
    if len(out) > 25:
        raise ValueError("DEMO_STAFF_ACCOUNTS takes at most 25 entries.")
    return out


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: str = "local"  # local | staging | production
    mongo_url: str = "memory://"
    db_name: str = "intrinsic_client_platform"
    jwt_secret: str = ""
    encryption_key: str = ""
    # Local defaults: the portal's development server, under both names a browser may use for this computer.
    cors_origins: str = "http://127.0.0.1:5173,http://localhost:5173"
    portal_url: str = "http://127.0.0.1:5173"
    website_url: str = "https://intrinsicamerica.com"
    website_api_url: str = "https://intrinsicamerica.com/api"

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    email_from: str = ""
    email_from_name: str = COMPANY_NAME

    storage_backend: str = "local"
    local_storage_dir: str = "./uploads"

    expo_access_token: str = ""
    push_enabled: bool = True   # false = keep push messages in memory only (tests, offline runs)
    ms_client_id: str = ""
    ms_enabled: bool = False
    service_desk_adapter: str = "builtin"

    demo_mode: bool = False
    demo_fixed_code: str = ""
    demo_staff_accounts: str = ""   # demo only: staff accounts for named people (see parse_demo_staff)
    review_account_email: str = ""
    review_account_code: str = ""

    run_jobs: bool = True
    log_level: str = "INFO"
    ticket_number_base: int = 1000

    access_token_minutes: int = 15
    refresh_token_days: int = 30
    otp_minutes: int = 10
    otp_max_attempts: int = 5
    otp_per_hour: int = 5

    @property
    def is_production(self) -> bool:
        return self.env.strip().lower() == "production"

    @property
    def is_local(self) -> bool:
        return self.env.strip().lower() == "local"

    @property
    def in_memory(self) -> bool:
        return self.mongo_url.startswith("memory://")

    @property
    def origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    @property
    def cookie_secure(self) -> bool:
        return not self.is_local

    @property
    def demo_staff(self) -> list[dict]:
        """The named staff accounts of a demo. Empty outside demo mode, whatever the setting says."""
        return parse_demo_staff(self.demo_staff_accounts) if self.demo_mode else []

    def check(self) -> None:
        """Refuse to start with a configuration that would be unsafe."""
        problems = []
        if self.demo_mode and self.is_production:
            problems.append("DEMO_MODE=true is not allowed when ENV=production.")
        if self.in_memory and self.is_production:
            problems.append("MONGO_URL=memory:// is not allowed when ENV=production.")
        if not self.is_local:
            if len(self.jwt_secret) < 32:
                problems.append("JWT_SECRET must be at least 32 characters.")
            if len(self.encryption_key) < 32:
                problems.append("ENCRYPTION_KEY must be at least 32 characters.")
            if "*" in self.cors_origins:
                problems.append("CORS_ORIGINS must list exact origins, not a wildcard.")
            portal_host = self.portal_url.split("://", 1)[-1].split("/", 1)[0].split(":", 1)[0]
            if not self.portal_url.startswith("https://") or portal_host in ("", "localhost", "127.0.0.1"):
                # Links in emails are built from it, and the live connection is only accepted from it.
                problems.append("PORTAL_URL must be the https address of the portal, exactly as people open it.")
        if self.demo_staff_accounts.strip():
            if not self.demo_mode:
                # These accounts sign in with the demo code. Outside a demo that must never happen.
                problems.append("DEMO_STAFF_ACCOUNTS is only for a demo: set DEMO_MODE=true or leave it empty.")
            try:
                parse_demo_staff(self.demo_staff_accounts)
            except ValueError as exc:
                problems.append(str(exc))
        if self.review_account_email and not (len(self.review_account_code) == 6
                                              and self.review_account_code.isdigit()):
            # The code field of the apps takes six digits, like a real sign-in code.
            problems.append("REVIEW_ACCOUNT_CODE must be exactly 6 digits when REVIEW_ACCOUNT_EMAIL is set.")
        if problems:
            raise RuntimeError("The API cannot start: " + " ".join(problems))
        if self.is_local:
            # Local runs work out of the box. These values are never used outside ENV=local.
            self.jwt_secret = self.jwt_secret or "local-only-secret-" + "0" * 32
            self.encryption_key = self.encryption_key or "local-only-key-" + "0" * 32


@lru_cache
def get_settings() -> Settings:
    return Settings()
