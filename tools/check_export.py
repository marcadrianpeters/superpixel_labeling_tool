"""Opens an exported folder the way training code does: OpenCV for the masks, pycocotools for coco.json. usage: check_export.py <dir>"""
import json, sys, pathlib
import cv2, numpy as np
from PIL import Image
from pycocotools.coco import COCO
d = pathlib.Path(sys.argv[1]); c = COCO(str(d / "coco.json")); names = {p.stem: p for p in (d / "labels").glob("*.png")}
for i, im in c.imgs.items():
    mask = names.get(im["file_name"]) or names[pathlib.Path(im["file_name"]).stem]  # a.jpg and a.png side by side have a.jpg.png and a.png.png
    m = cv2.imread(str(mask), cv2.IMREAD_UNCHANGED); idx = np.array(Image.open(mask)); assert (idx == m).all(), "OpenCV and Pillow differ"; assert idx.shape == (im["height"], im["width"]), idx.shape
    full = np.zeros_like(idx)
    for a in c.imgToAnns[i]:
        k = c.annToMask(a); assert k.sum() == a["area"]; ys, xs = np.nonzero(k); assert [xs.min(), ys.min(), np.ptp(xs) + 1, np.ptp(ys) + 1] == a["bbox"]; full[k > 0] = a["category_id"]
    assert (full == idx).all(), "COCO and mask differ"; print(im["file_name"], "opencv", m.shape, m.dtype, "classes", np.unique(idx).tolist(), "regions", len(c.imgToAnns[i]), "same pixels")
