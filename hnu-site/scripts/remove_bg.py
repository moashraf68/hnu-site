from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

BASE_DIR = Path(__file__).resolve().parent.parent
SRC = BASE_DIR / 'assets' / 'images' / 'logo.png'
DST = BASE_DIR / 'assets' / 'images' / 'logo-nobg.png'

img = Image.open(SRC).convert('RGBA')
data = np.array(img)
h, w, _ = data.shape

# Clear the 6px scanner frame margin around the original scanned image (removes top horizontal dark bar artifact)
data[:6, :, :] = 255
data[-6:, :, :] = 255
data[:, :6, :] = 255
data[:, -6:, :] = 255

rgb = data[:, :, :3].astype(np.float32)

brightness = rgb.mean(axis=2)
chroma = rgb.max(axis=2) - rgb.min(axis=2)
is_white_bg = (brightness > 224) & (chroma < 30)

# Step 1: Remove isolated noise specks
non_white = ~is_white_bg
labeled, num = ndimage.label(non_white)
sizes = np.bincount(labeled.ravel())
objs = ndimage.find_objects(labeled)

speckle_mask = np.zeros(non_white.shape, dtype=bool)
for comp_id in range(1, num + 1):
    sz = sizes[comp_id]
    sl = objs[comp_id - 1]
    if sl is None:
        continue
    y0, y1 = sl[0].start, sl[0].stop
    x0, x1 = sl[1].start, sl[1].stop

    at_outer_margin = (y0 < 18) or (y1 > h - 6) or (x0 < 20) or (x1 > w - 20)
    in_text_zone = (y1 >= 570) and (y0 <= 702) and (x1 >= 182) and (x0 <= 515)
    in_dome_zone = (y0 >= 100) and (y1 <= 190) and (x0 >= 305) and (x1 <= 415)

    if at_outer_margin and sz < 300:
        speckle_mask[sl] |= (labeled[sl] == comp_id)
    elif in_text_zone:
        if sz < 22 or y0 > 698:
            speckle_mask[sl] |= (labeled[sl] == comp_id)
    elif in_dome_zone:
        if sz < 12:
            speckle_mask[sl] |= (labeled[sl] == comp_id)
    else:
        if sz < 160:
            speckle_mask[sl] |= (labeled[sl] == comp_id)

bg_candidate = is_white_bg | speckle_mask

# Step 2: Flood-fill transparent areas from borders + large interior white arch chambers
border_seed = np.zeros(bg_candidate.shape, dtype=bool)
border_seed[0, :] = bg_candidate[0, :]
border_seed[-1, :] = bg_candidate[-1, :]
border_seed[:, 0] = bg_candidate[:, 0]
border_seed[:, -1] = bg_candidate[:, -1]

transparent_regions = ndimage.binary_propagation(border_seed, mask=bg_candidate)

bg_labels, bg_num = ndimage.label(bg_candidate)
bg_sizes = np.bincount(bg_labels.ravel())
bg_objs = ndimage.find_objects(bg_labels)
for comp_id in range(1, bg_num + 1):
    sl = bg_objs[comp_id - 1]
    if sl is None:
        continue
    if bg_sizes[comp_id] > 350 and sl[0].stop < 575:
        transparent_regions[sl] |= (bg_labels[sl] == comp_id)

# Step 3: Anti-aliased soft edge ramp
edge_band = ndimage.binary_dilation(transparent_regions, iterations=2) & (~transparent_regions) & (~speckle_mask)
alpha = np.where(transparent_regions, 0, 255).astype(np.float32)

fringe_brightness = brightness[edge_band]
fringe_chroma = chroma[edge_band]
fringe_mask = (fringe_brightness > 160) & (fringe_chroma < 38)
alpha[edge_band] = np.where(
    fringe_mask,
    np.clip((226.0 - fringe_brightness) / (226.0 - 150.0) * 255.0, 0, 255),
    255.0
)

alpha_bool = alpha > 15
fg_lab, fg_num = ndimage.label(alpha_bool)
fg_sizes = np.bincount(fg_lab.ravel())
fg_objs = ndimage.find_objects(fg_lab)
for comp_id in range(1, fg_num + 1):
    sl = fg_objs[comp_id - 1]
    if sl is None:
        continue
    in_text_zone = (sl[0].stop >= 575) and (sl[0].start <= 700) and (sl[1].stop >= 182) and (sl[1].start <= 515)
    if fg_sizes[comp_id] < (22 if in_text_zone else 80):
        alpha[sl][fg_lab[sl] == comp_id] = 0

data[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)

semi = (data[:, :, 3] > 0) & (data[:, :, 3] < 245)
if np.any(semi):
    a_norm = np.maximum(data[:, :, 3][semi] / 255.0, 0.15)[:, None]
    orig = data[:, :, :3][semi].astype(np.float32)
    unmixed = (orig - 255.0 * (1.0 - a_norm)) / a_norm
    data[:, :, :3][semi] = np.clip(unmixed, 0, 255).astype(np.uint8)

# Crop cleanly to artwork bounding box with symmetric transparent padding
ys, xs = np.where(data[:, :, 3] > 0)
pad = 12
cy0, cy1 = max(0, ys.min()), ys.max() + 1
cx0, cx1 = max(0, xs.min()), xs.max() + 1
cropped = data[cy0:cy1, cx0:cx1]
ch, cw, _ = cropped.shape
out = np.zeros((ch + pad * 2, cw + pad * 2, 4), dtype=np.uint8)
out[pad:pad + ch, pad:pad + cw] = cropped

result = Image.fromarray(out, 'RGBA')
result.save(DST, 'PNG', optimize=True)
print('Saved clean centered transparent logo:', DST, 'size:', result.size)
