"""
Global Exception Handlers for FastAPI.
"""

import structlog
from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.core.schemas import ErrorDetail, ErrorResponse

logger = structlog.get_logger(__name__)


class PlatformException(Exception):  # noqa: N818
    """Base domain exception."""

    def __init__(
        self,
        message: str,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        code: str = "ERROR",
    ):
        self.message = message
        self.status_code = status_code
        self.code = code
        super().__init__(message)


class NotFoundException(PlatformException):
    """404 with a complete, user-facing message (used verbatim)."""

    def __init__(self, message: str, id: str | int | None = None):
        detail = message if id is None else f"{message} (id '{id}')"
        super().__init__(detail, status.HTTP_404_NOT_FOUND, "NOT_FOUND")


class UnauthorizedException(PlatformException):
    def __init__(self, message: str = "Authentication required"):
        super().__init__(message, status.HTTP_401_UNAUTHORIZED, "UNAUTHORIZED")


class ForbiddenException(PlatformException):
    def __init__(self, message: str = "Insufficient permissions"):
        super().__init__(message, status.HTTP_403_FORBIDDEN, "FORBIDDEN")


class ConflictException(PlatformException):
    def __init__(self, message: str):
        super().__init__(message, status.HTTP_409_CONFLICT, "CONFLICT")


class AIUnavailableException(PlatformException):
    """Raised when an AI-powered action fails because every LLM provider/fallback is down.

    Maps to 503 so the client can distinguish "AI genuinely unavailable, please retry" from a
    real validation/auth error -- never present as a 200 with placeholder data.
    """

    def __init__(
        self, message: str = "AI service is temporarily unavailable. Please retry shortly."
    ):
        super().__init__(message, status.HTTP_503_SERVICE_UNAVAILABLE, "AI_UNAVAILABLE")


# Aliases for domain code compatibility
NotFoundError = NotFoundException
AuthenticationError = UnauthorizedException
AuthorizationError = ForbiddenException
DuplicateError = ConflictException


class PaymentRequired(PlatformException):
    """402 with an upgrade link: a free allowance is used up."""

    def __init__(self, message: str, upgrade_url: str, code: str = "PAYMENT_REQUIRED"):
        super().__init__(message, status.HTTP_402_PAYMENT_REQUIRED, code)
        self.upgrade_url = upgrade_url


def payment_required_response(message: str, upgrade_url: str, code: str) -> JSONResponse:
    """`detail` and `error` carry the message (the web client reads either);
    `upgrade_url` is where the upgrade prompt links."""
    return JSONResponse(
        status_code=status.HTTP_402_PAYMENT_REQUIRED,
        content={
            "success": False,
            "error": message,
            "detail": message,
            "code": code,
            "upgrade_url": upgrade_url,
        },
    )


def register_exception_handlers(app: FastAPI) -> None:
    from app.agents.llm_client import AIPaymentRequiredError, AIProviderError, AIQuotaExceededError

    @app.exception_handler(AIProviderError)
    async def ai_provider_exception_handler(request: Request, exc: AIProviderError):
        # The member's weekly AI calls are used up: 402 with an upgrade link.
        # The platform's daily cap is 429; anything else means every provider
        # failed (503). Provider error text is never sent to clients.
        if isinstance(exc, AIPaymentRequiredError):
            return payment_required_response(str(exc), exc.upgrade_url, "AI_ALLOWANCE_USED")
        if isinstance(exc, AIQuotaExceededError):
            return JSONResponse(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                content=ErrorResponse(error=str(exc)).model_dump(),
            )
        logger.warning("AI unavailable", error=str(exc))
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content=ErrorResponse(
                error="AI features are temporarily unavailable. Please retry shortly."
            ).model_dump(),
        )

    @app.exception_handler(PlatformException)
    async def platform_exception_handler(request: Request, exc: PlatformException):
        if isinstance(exc, PaymentRequired):
            return payment_required_response(exc.message, exc.upgrade_url, exc.code)
        logger.warning("Domain exception", message=exc.message, code=exc.code)
        return JSONResponse(
            status_code=exc.status_code,
            content=ErrorResponse(error=exc.message).model_dump(),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        details = [
            ErrorDetail(
                field=".".join(str(loc) for loc in err.get("loc", [])),
                message=err.get("msg", "Validation error"),
                code="VALIDATION_ERROR",
            )
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content=ErrorResponse(
                error="Validation failed",
                details=details,
            ).model_dump(),
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception):
        logger.exception("Unhandled exception", exc_info=exc)
        from app.core.config import settings

        # Starlette's server error handler runs outside CORSMiddleware.
        origin = request.headers.get("origin")
        headers = {"Vary": "Origin", "X-Robots-Tag": "noindex, nofollow"}
        if origin and "*" in settings.CORS_ORIGINS:
            headers["Access-Control-Allow-Origin"] = "*"
        elif origin and origin in settings.CORS_ORIGINS:
            headers["Access-Control-Allow-Origin"] = origin
            headers["Access-Control-Allow-Credentials"] = "true"
        return JSONResponse(
            headers=headers,
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=ErrorResponse(error="Internal server error").model_dump(),
        )
