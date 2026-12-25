"""One error shape for the whole API: {"detail": "plain sentence", "code": "machine_code"}."""
import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("client_platform")


class ApiError(Exception):
    def __init__(self, status: int, detail: str, code: str, headers: dict | None = None):
        super().__init__(detail)
        self.status, self.detail, self.code, self.headers = status, detail, code, headers


def not_found(what: str = "That item") -> ApiError:
    return ApiError(404, f"{what} was not found.", "not_found")


def forbidden() -> ApiError:
    return ApiError(403, "You do not have access to this.", "forbidden")


def not_signed_in() -> ApiError:
    return ApiError(401, "Please sign in again.", "not_signed_in")


def too_many() -> ApiError:
    return ApiError(429, "Too many tries. Please wait a few minutes and try again.", "too_many_requests")


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def _api_error(_: Request, exc: ApiError):
        return JSONResponse({"detail": exc.detail, "code": exc.code}, status_code=exc.status, headers=exc.headers)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        fields = sorted({".".join(str(p) for p in e.get("loc", [])[1:]) for e in exc.errors()} - {""})
        return JSONResponse({"detail": "Please check the information you entered.", "code": "invalid_input",
                             "fields": fields}, status_code=422)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException):
        detail = exc.detail if isinstance(exc.detail, str) else "The request could not be completed."
        code = {404: "not_found", 405: "method_not_allowed"}.get(exc.status_code, "error")
        return JSONResponse({"detail": detail, "code": code}, status_code=exc.status_code)

    @app.exception_handler(Exception)
    async def _unhandled(request: Request, exc: Exception):
        logger.exception("unhandled_error", extra={"request_id": getattr(request.state, "request_id", None)})
        return JSONResponse({"detail": "Something went wrong on our side. Please try again.",
                             "code": "server_error"}, status_code=500)
