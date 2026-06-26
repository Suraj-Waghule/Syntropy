import os
from celery import Celery

REDIS_URL = os.getenv("REDIS_URL")
if not REDIS_URL:
    raise RuntimeError("REDIS_URL environment variable is not set. Check your .env file.")

celery_app = Celery(
    "syntropy_workers",
    broker=REDIS_URL,
    backend=REDIS_URL,
    include=["workers.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    task_time_limit=300,        # hard kill after 5 min
    task_soft_time_limit=240,   # SoftTimeLimitExceeded raised at 4 min
    result_expires=3600,        # auto-expire results after 1 hour
    broker_connection_retry_on_startup=True,
)

