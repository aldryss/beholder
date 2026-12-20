FROM python:3.13-slim
WORKDIR /app
COPY pyproject.toml ./
RUN pip install --no-cache-dir "fastapi>=0.115,<0.116" "uvicorn[standard]>=0.32,<0.33" "opencv-python-headless>=4.10,<4.11" "numpy>=2.0,<2.3" "python-multipart>=0.0.12"
COPY slabsense_vision ./slabsense_vision
USER nobody
EXPOSE 8000
CMD ["uvicorn", "slabsense_vision.api:app", "--host", "0.0.0.0", "--port", "8000"]
