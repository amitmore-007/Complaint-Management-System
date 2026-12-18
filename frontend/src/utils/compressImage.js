/**
 * Shrinks phone-camera photos before upload.
 *
 * A raw camera shot is 3–8 MB; five of them over site mobile data took longer
 * than the request timeout, so resolutions were bounced into the offline queue
 * as if there were no signal. Re-encoding at a sane resolution brings each one
 * down to a few hundred KB with no visible loss for proof photos.
 *
 * Never throws: anything it cannot decode (HEIC on some browsers, a GIF, a
 * corrupt file) is sent untouched, as is any result that is not smaller.
 */

/** Below this, re-encoding saves too little to be worth the CPU. */
const SKIP_BELOW_BYTES = 400 * 1024;

export const PHOTO_OPTIONS = { maxDimension: 1600, quality: 0.75 };
/** Signed sheets need their handwriting legible, so they keep more detail. */
export const DOCUMENT_OPTIONS = { maxDimension: 2400, quality: 0.85 };

const loadImage = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image"));
    };
    image.src = url;
  });

export const compressImage = async (
  file,
  { maxDimension, quality } = PHOTO_OPTIONS,
) => {
  if (
    !(file instanceof Blob) ||
    !file.type?.startsWith("image/") ||
    file.type === "image/gif" ||
    file.size < SKIP_BELOW_BYTES
  ) {
    return file;
  }

  try {
    // Browsers apply EXIF orientation when drawing an <img>, so portrait shots
    // stay upright.
    const image = await loadImage(file);
    const scale = Math.min(
      1,
      maxDimension / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const width = Math.round(image.naturalWidth * scale);
    const height = Math.round(image.naturalHeight * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(image, 0, 0, width, height);

    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (!blob || blob.size >= file.size) return file;

    const baseName = (file.name || "photo").replace(/\.[^.]+$/, "");
    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch (error) {
    console.warn("Image compression skipped:", error.message);
    return file;
  }
};

/**
 * Replace every image under `key` in `formData` with its compressed version,
 * keeping their order. Non-image entries (a PDF sheet) pass through.
 */
export const compressFormDataImages = async (formData, key, options) => {
  const entries = formData.getAll(key);
  if (!entries.length) return;

  const compressed = await Promise.all(
    entries.map((entry) => compressImage(entry, options)),
  );

  formData.delete(key);
  for (const entry of compressed) formData.append(key, entry);
};
