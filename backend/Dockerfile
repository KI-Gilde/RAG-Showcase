FROM python:3.12-slim

WORKDIR /app

# tiktoken benoetigt zur Laufzeit keine Build-Tools (Wheels), aber sicherheitshalber:
RUN apt-get update && apt-get install -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY sample_files ./sample_files

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
