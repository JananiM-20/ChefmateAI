from dataclasses import dataclass
from io import BytesIO

from fastapi import HTTPException, status
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB matching Supabase bucket limit
MAX_IMAGE_DIMENSION = 1280

FORMAT_SPECS: dict[str, tuple[str, str]] = {
    "JPEG": ("image/jpeg", "jpg"),
    "PNG": ("image/png", "png"),
    "WEBP": ("image/webp", "webp"),
}


@dataclass(frozen=True)
class ProcessedImage:
    """Validated and normalized image payload ready for storage and vision inference."""

    data: bytes
    content_type: str
    extension: str
    width: int
    height: int


def validate_and_preprocess_image(raw_bytes: bytes) -> ProcessedImage:
    """Validate JPEG/PNG/WebP bytes <= 10 MB, strip EXIF, resize, and re-encode."""
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )

    if len(raw_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image exceeds the 10 MB maximum file size limit.",
        )

    try:
        with Image.open(BytesIO(raw_bytes)) as probe:
            detected_format = (probe.format or "").upper()
            if detected_format not in FORMAT_SPECS:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Unsupported image format. Allowed formats: JPEG, PNG, WebP.",
                )
            probe.verify()

        with Image.open(BytesIO(raw_bytes)) as img:
            img = ImageOps.exif_transpose(img)
            img.load()

            if max(img.width, img.height) > MAX_IMAGE_DIMENSION:
                img.thumbnail(
                    (MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION),
                    Image.Resampling.LANCZOS,
                )

            if detected_format == "JPEG" and img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            elif detected_format in ("PNG", "WEBP") and img.mode == "P":
                img = img.convert("RGBA")

            output = BytesIO()
            save_kwargs: dict[str, object] = {}
            if detected_format == "JPEG":
                save_kwargs = {"quality": 85, "optimize": True}
            elif detected_format == "WEBP":
                save_kwargs = {"quality": 85}
            elif detected_format == "PNG":
                save_kwargs = {"optimize": True}

            # Re-encoding without exif= drops camera metadata while preserving pixels.
            img.save(output, format=detected_format, **save_kwargs)
            processed_bytes = output.getvalue()
            width, height = img.size

    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or corrupted image file.",
        ) from exc

    if len(processed_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Processed image exceeds the 10 MB maximum file size limit.",
        )

    content_type, extension = FORMAT_SPECS[detected_format]
    return ProcessedImage(
        data=processed_bytes,
        content_type=content_type,
        extension=extension,
        width=width,
        height=height,
    )
