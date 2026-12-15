"use client";

import Image from "next/image";
import { useState } from "react";

export function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const [selected, setSelected] = useState(images[0] ?? "");
  const gallery = images.filter(Boolean);
  if (!gallery.length) return <div className="detail-gallery-empty">La fotografía no está disponible.</div>;

  return (
    <div className="detail-gallery">
      <div className="detail-image"><Image src={selected} alt={name} fill priority sizes="(max-width: 700px) 100vw, 55vw" /></div>
      {gallery.length > 1 && (
        <div className="detail-thumbs" aria-label={`Fotografías de ${name}`}>
          {gallery.map((image, index) => (
            <button
              className={`detail-thumb${image === selected ? " active" : ""}`}
              type="button"
              aria-label={`Ver fotografía ${index + 1} de ${name}`}
              aria-pressed={image === selected}
              key={`${image}-${index}`}
              onClick={() => setSelected(image)}
            >
              <Image src={image} alt="" fill sizes="100px" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
