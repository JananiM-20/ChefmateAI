import base64
import json
import logging
import re
from typing import Any, Protocol

from fastapi import HTTPException, status
from groq import APIError, APITimeoutError, AsyncGroq, RateLimitError
from pydantic import ValidationError

from app.core.config import Settings
from app.schemas.scan import VisionDetectionOutput
from app.services.image_utils import ProcessedImage

logger = logging.getLogger(__name__)

VISION_SYSTEM_PROMPT = """You are a culinary ingredient recognition assistant.
Inspect the kitchen or grocery photo and identify all clearly visible food ingredients.
Respond ONLY with a single JSON object matching this exact structure:
{
  "ingredients": [
    {
      "name": "string (singular or common ingredient name, e.g. tomato, chicken breast, garlic)",
      "quantity": number or null,
      "unit": "string or null (e.g. pieces, g, kg, ml, bunch, cloves)",
      "confidence": number between 0.0 and 1.0
    }
  ],
  "notes": "optional short string or null"
}
Rules:
- Only list actual edible food or cooking ingredients visible in the image.
- Do not invent hidden ingredients inside closed containers unless clearly labeled.
- If quantity or unit cannot be reasonably estimated, set them to null.
- If no food ingredients are visible, return:
  {"ingredients": [], "notes": "No visible ingredients detected."}."""


class GroqChatCompletionsClient(Protocol):
    """Protocol matching AsyncGroq().chat.completions for clean testing."""

    async def create(self, **kwargs: Any) -> Any: ...


def strip_markdown_fences(raw: str) -> str:
    """Strip optional <think> blocks and markdown ```json ... ``` wrappers."""
    text = re.sub(r"<think>.*?</think>", "", raw, flags=re.DOTALL | re.IGNORECASE).strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*\r?\n?", "", text, count=1, flags=re.IGNORECASE)
        text = re.sub(r"\r?\n?```\s*$", "", text, count=1)
    return text.strip()


class GroqVisionService:
    """Service calling Groq Vision chat completions and validating JSON with Pydantic."""

    def __init__(
        self,
        settings: Settings,
        completions_client: GroqChatCompletionsClient | None = None,
    ) -> None:
        self._settings = settings
        self._completions_client = completions_client
        self._groq_client: AsyncGroq | None = None

    def _get_completions_client(self) -> GroqChatCompletionsClient:
        if self._completions_client is not None:
            return self._completions_client
        if not self._settings.groq_api_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Groq API key is not configured on the backend.",
            )
        if self._groq_client is None:
            self._groq_client = AsyncGroq(api_key=self._settings.groq_api_key, timeout=45.0)
        return self._groq_client.chat.completions

    async def aclose(self) -> None:
        """Close the underlying AsyncGroq HTTP client on shutdown."""
        if self._groq_client is not None:
            await self._groq_client.close()
            self._groq_client = None

    async def detect_ingredients(self, image: ProcessedImage) -> VisionDetectionOutput:
        """Send preprocessed image bytes to Groq Vision and return validated ingredients."""
        completions = self._get_completions_client()
        encoded = base64.b64encode(image.data).decode("ascii")
        data_url = f"data:{image.content_type};base64,{encoded}"

        create_kwargs: dict[str, Any] = {
            "model": self._settings.groq_vision_model,
            "messages": [
                {"role": "system", "content": VISION_SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "text",
                            "text": "Identify all visible ingredients in this kitchen photo.",
                        },
                        {
                            "type": "image_url",
                            "image_url": {"url": data_url},
                        },
                    ],
                },
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.1,
            "max_tokens": 1024,
        }
        if "qwen3" in self._settings.groq_vision_model.lower():
            create_kwargs["reasoning_format"] = "hidden"
            create_kwargs["extra_body"] = {"reasoning_effort": "none"}

        try:
            completion = await completions.create(**create_kwargs)
        except RateLimitError as exc:
            logger.warning("Groq Vision rate limited: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=(
                    "Ingredient recognition rate limit reached. "
                    "Please wait a few seconds and try again."
                ),
            ) from exc
        except APITimeoutError as exc:
            logger.warning("Groq Vision request timed out: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail="Ingredient recognition timed out. Please try again.",
            ) from exc
        except APIError as exc:
            logger.error("Groq Vision API error: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Ingredient recognition service returned an error.",
            ) from exc

        content = None
        if getattr(completion, "choices", None):
            message = completion.choices[0].message
            content = getattr(message, "content", None)

        if not isinstance(content, str) or not content.strip():
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Ingredient recognition returned an empty response.",
            )

        cleaned = strip_markdown_fences(content)
        try:
            parsed = json.loads(cleaned)
            return VisionDetectionOutput.model_validate(parsed)
        except (json.JSONDecodeError, ValidationError) as exc:
            logger.warning("Invalid structured response from Groq Vision: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Ingredient recognition returned an invalid structured response.",
            ) from exc
