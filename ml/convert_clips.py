"""Re-encode clips so browsers can play them (many WLASL files use MPEG-4 Part 2, which Chrome and Edge refuse).

    python ml/convert_clips.py OUT_DIR clip1.mp4 [clip2.mp4 ...]

Writes VP9 .webm files with the same frames and frame rate. WLASL videos are for academic,
non-commercial use: keep them out of git and out of public/. Needs: opencv-python
"""
import os, sys
import cv2


def convert(src, out_dir):
    cap = cv2.VideoCapture(src)
    fps = cap.get(cv2.CAP_PROP_FPS) or 25
    dst = os.path.join(out_dir, os.path.splitext(os.path.basename(src))[0] + '.webm')
    if os.path.exists(dst):
        raise SystemExit(f'{dst} already exists')
    writer, n = None, 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if writer is None:
            h, w = frame.shape[:2]
            writer = cv2.VideoWriter(dst, cv2.VideoWriter_fourcc(*'VP90'), fps, (w, h))
            if not writer.isOpened():
                raise SystemExit('This OpenCV build cannot write VP9 video.')
        writer.write(frame); n += 1
    if writer is None:
        raise SystemExit(f'{src}: no frames could be read')
    writer.release(); cap.release()
    return dst, n


if __name__ == '__main__':
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    os.makedirs(sys.argv[1], exist_ok=True)
    for path in sys.argv[2:]:
        print('%s (%d frames)' % convert(path, sys.argv[1]))
