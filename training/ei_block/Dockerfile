FROM tensorflow/tensorflow:2.18.0

WORKDIR /app

RUN pip install --no-cache-dir "onnx==1.17.0" "onnxruntime==1.20.1" "numpy>=1.26,<2.1"

COPY train.py /app/train.py
COPY model/ /app/model/

ENTRYPOINT ["python3", "-u", "train.py"]
