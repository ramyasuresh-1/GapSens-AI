import logging


def configure_logging() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    # httpx includes query strings in request logs; Gemini credentials must never appear there.
    logging.getLogger("httpx").setLevel(logging.WARNING)
