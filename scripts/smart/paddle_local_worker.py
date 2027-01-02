"""Optional PaddleOCR 3.3 CPU worker; invoked ONLY in the offline CLI network namespace."""
import contextlib
import json
import os
import resource
import sys

from pathlib import Path


def main():
    namespace = os.readlink("/proc/self/ns/net")
    parent = os.environ.get("OA_PARENT_NETWORK_NAMESPACE")
    if not parent or namespace == parent:
        raise RuntimeError("offline namespace required")
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_CPU, (110, 110))
    resource.setrlimit(resource.RLIMIT_AS, (6 << 30, 6 << 30))
    # All model paths are explicit. Never instantiate the automatic-download defaults.
    root = Path(sys.argv[1])
    det = root / "PP-OCRv5_mobile_det"
    rec = root / "PP-OCRv5_mobile_rec"
    with contextlib.redirect_stdout(sys.stderr):
        import cv2
        import numpy
        from paddleocr import PaddleOCR

        pixels = cv2.imdecode(numpy.frombuffer(sys.stdin.buffer.read(7_000_000), dtype=numpy.uint8), cv2.IMREAD_COLOR)
        if pixels is None:
            raise ValueError("invalid internal image")
        ocr = PaddleOCR(
            device="cpu", cpu_threads=2, enable_mkldnn=False,
            text_detection_model_name="PP-OCRv5_mobile_det",
            text_detection_model_dir=str(det),
            text_recognition_model_name="PP-OCRv5_mobile_rec",
            text_recognition_model_dir=str(rec),
            use_doc_orientation_classify=False,
            use_doc_unwarping=False,
            use_textline_orientation=False,
        )
        pages = ocr.predict(pixels)
        if len(pages) != 1:
            raise ValueError("unexpected page count")
        result = pages[0]
        lines, scores, boxes = result["rec_texts"], result["rec_scores"], result["rec_boxes"]
        if len(lines) != len(scores) or len(lines) != len(boxes) or len(lines) > 500:
            raise ValueError("unexpected candidate shape")
        rows = []
        for line, score, box in zip(lines, scores, boxes):
            if not line.strip():
                continue
            x0, y0, x1, y1 = map(int, box)
            rows.append({"text": line, "regionXYWH": [x0, y0, x1-x0, y1-y0], "engineScoreHint": float(score) * 100})
    print(json.dumps(rows, ensure_ascii=False, allow_nan=False))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        # Never emit protected source text, paths or stack traces.
        sys.exit(2)
