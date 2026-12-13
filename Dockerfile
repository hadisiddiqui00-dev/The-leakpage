FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOST=0.0.0.0

WORKDIR /app

COPY index.html styles.css app.js server.py theleakpage-logo.png ./

EXPOSE 10000

CMD ["python3", "server.py"]
