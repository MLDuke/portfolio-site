// The image input: loads the source image, from the default, a drop on the
// stage, or the "Choose image" button, and decodes it into an ImageSource for
// the generators. The image is read in memory only and never saved.
//
// The loading and drop handling started as a copy of Dot raster's (ADR 0014:
// copied, not imported).

import { useEffect, useRef, useState } from "react";
import type { DragEvent, ReactNode } from "react";
import type { ImageSource } from "./image.ts";

/**
 * The longest side an image is decoded at. Image pixels reads one pixel per
 * node and image palette about 10,000 in all, so more detail is never used,
 * and a large photo would only cost memory.
 */
const MAX_SIDE = 1024;

/** Decodes an image file into pixels, scaled down to fit MAX_SIDE. */
async function decode(blob: Blob): Promise<ImageSource> {
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("decode: no 2D context");
    ctx.drawImage(bitmap, 0, 0, width, height);
    return { width, height, data: ctx.getImageData(0, 0, width, height).data };
  } finally {
    bitmap.close();
  }
}

export interface ImageInput {
  /** The decoded image, or null until the first one loads. */
  image: ImageSource | null;
  /** An object URL for the loaded file, to draw it at full resolution. Null with the image. */
  url: string | null;
  /** The loaded file's name. */
  name: string | null;
  /** Why the last load failed, until one succeeds. */
  error: string | null;
  /** A file is being dragged over the drop target. */
  dragging: boolean;
  /** Opens the file picker. */
  choose: () => void;
  /** The hidden file input the picker uses; render it anywhere. */
  fileInput: ReactNode;
  /** Handlers for the element that takes drops. */
  dropTarget: {
    onDragOver: (e: DragEvent) => void;
    onDragEnter: (e: DragEvent) => void;
    onDragLeave: () => void;
    onDrop: (e: DragEvent) => void;
  };
}

/** Starts on `defaultUrl`; a drop or a chosen file replaces it. */
export function useImageInput(defaultUrl: string, defaultName: string): ImageInput {
  const [image, setImage] = useState<ImageSource | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const loadToken = useRef(0);

  // Latest load wins: one that resolves after a newer load started (or after
  // unmount) is dropped. The token is taken before the first await, so a slow
  // default fetch can't overwrite a dropped image.
  async function load(source: Blob | Promise<Blob>, fileName: string) {
    const token = ++loadToken.current;
    try {
      const blob = await source;
      if (!blob.type.startsWith("image/")) {
        if (token === loadToken.current) setError("That file isn't an image");
        return;
      }
      const decoded = await decode(blob);
      if (token !== loadToken.current) return;
      // One object URL at a time: the previous image's is released here.
      setUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(blob);
      });
      setImage(decoded);
      setName(fileName);
      setError(null);
    } catch {
      if (token === loadToken.current) setError("Couldn't read that image");
    }
  }

  useEffect(() => {
    void load(
      fetch(defaultUrl).then((r) => r.blob()),
      defaultName,
    );
    return () => {
      loadToken.current += 1; // a decode still in flight is now stale
    };
  }, [defaultUrl, defaultName]);

  // Release the last object URL when the sketch goes away.
  const urlRef = useRef(url);
  urlRef.current = url;
  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  const loadFile = (file: File | undefined) => {
    if (file) void load(file, file.name);
  };

  return {
    image,
    url,
    name,
    error,
    dragging,
    choose: () => fileRef.current?.click(),
    fileInput: (
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          loadFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    ),
    dropTarget: {
      onDragOver: (e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      },
      onDragEnter: (e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        dragDepth.current += 1;
        setDragging(true);
      },
      onDragLeave: () => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragging(false);
      },
      onDrop: (e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        loadFile(e.dataTransfer.files[0]);
      },
    },
  };
}
