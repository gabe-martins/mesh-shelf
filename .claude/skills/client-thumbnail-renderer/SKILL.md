---
name: client-thumbnail-renderer
description: Rules for generating model thumbnails in the browser at upload time. Use when touching the upload flow or renderThumbnail().
---

# Client-side thumbnail renderer

- Thumbnails are rendered **in the browser** by `renderThumbnail()` in `frontend/src/lib/three.ts`: an offscreen `WebGLRenderer({ preserveDrawingBuffer: true, alpha: true })` sized 640×400 (16:10, matches the card thumbnail).
- Fixed isometric camera: direction `(1, 1, 1).normalize()` from the model center, framed with the same `frameCamera()` as the viewer; same material and lights as the viewer.
- Export with `canvas.toBlob(cb, 'image/webp', 0.9)` and send it as the `thumbnail` field of the same multipart `POST /api/models` request as the 3D file.
- Safari cannot encode WebP and `toBlob` returns a PNG; it is sent as is and the API stores it as `.png`.
- **Change Thumbnail** (`ThumbnailModal.tsx`): the same `renderThumbnail()` with the viewer's camera direction (it hands the object back to the viewer's scene), or `photoThumbnail()` for a photo, center-cropped to 640×400. Sent to `PUT /api/models/{id}/thumbnail`.
- Always build the image URL with `thumbUrl(model)`: it carries `thumb_version`, otherwise a replaced thumbnail stays cached.
- Dispose the renderer, geometry and materials immediately after export.
- **Never** render on the server: no Blender, Puppeteer, headless Chrome, xvfb or Python 3D libs. The backend only validates the WebP/PNG magic bytes and stores it.
