FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app/backend

COPY backend/requirements.txt ./requirements.txt
RUN pip install -r requirements.txt

COPY backend/app ./app
COPY backend/alembic ./alembic
COPY backend/alembic.ini ./alembic.ini

RUN useradd --create-home --shell /bin/sh buzzflow && \
    chown -R buzzflow:buzzflow /app

USER buzzflow

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
