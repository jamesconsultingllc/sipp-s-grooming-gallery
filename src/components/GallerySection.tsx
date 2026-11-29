import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useInView } from "framer-motion";
import { useRef } from "react";
import { X, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { useGalleryPhotos } from "@/lib/gallery-photos";

import fade1 from "@/assets/fade-1.jpg";
import fade2 from "@/assets/fade-2.jpg";
import fade3 from "@/assets/fade-3.jpg";
import fade4 from "@/assets/fade-4.jpg";
import fade5 from "@/assets/fade-5.jpg";
import fade6 from "@/assets/fade-6.jpg";
import beard1 from "@/assets/beard-1.jpg";
import beard2 from "@/assets/beard-2.jpg";
import design1 from "@/assets/design-1.jpg";
import shopMain from "@/assets/shop-main.jpg";
import sippAction1 from "@/assets/sipp-action-1.jpg";

const builtInImages = [
  { src: fade1, alt: "Precision skin fade" },
  { src: fade2, alt: "High taper fade" },
  { src: fade3, alt: "Drop fade" },
  { src: fade4, alt: "Classic buzz cut" },
  { src: fade5, alt: "Textured top fade" },
  { src: fade6, alt: "Sharp lineup" },
  { src: beard1, alt: "Clean beard shape" },
  { src: beard2, alt: "Groomed full beard" },
  { src: design1, alt: "Custom hair design" },
  { src: shopMain, alt: "The Art of Barbering" },
  { src: sippAction1, alt: "Sipp The Surgeon" },
];

const GallerySection = () => {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: "-100px" });
  const [selected, setSelected] = useState<number | null>(null);

  // Randomly pick 6 images, re-picking once uploaded photos load
  const uploaded = useGalleryPhotos();
  const images = useMemo(() => {
    const allImages = [...(uploaded.data ?? []).map(({ src, alt }) => ({ src, alt })), ...builtInImages];
    return [...allImages].sort(() => 0.5 - Math.random()).slice(0, 6);
  }, [uploaded.data]);

  return (
    <section id="gallery" className="section-fade py-24 md:py-32">
      <div className="container mx-auto px-6" ref={ref}>
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="text-center mb-16"
        >
          <p className="font-body text-sm tracking-[0.3em] uppercase text-primary mb-3">
            The Work
          </p>
          <h2 className="font-display text-4xl md:text-5xl font-bold text-foreground">
            <span className="text-gold-gradient">Gallery</span>
          </h2>
        </motion.div>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-12">
          {images.map((img, i) => (
            <motion.button
              key={i}
              initial={{ opacity: 0, y: 30 }}
              animate={inView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.5, delay: i * 0.1 }}
              onClick={() => setSelected(i)}
              className="relative overflow-hidden group aspect-[3/4] cursor-pointer"
            >
              <img
                src={img.src}
                alt={img.alt}
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
              />
              <div className="absolute inset-0 bg-background/0 group-hover:bg-background/40 transition-colors duration-500 flex items-end p-4">
                <span className="font-body text-sm text-foreground opacity-0 group-hover:opacity-100 transition-opacity duration-300 tracking-wide">
                  {img.alt}
                </span>
              </div>
            </motion.button>
          ))}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6, delay: 0.6 }}
          className="text-center"
        >
          <Link
            to="/gallery"
            className="inline-flex items-center gap-2 bg-primary/10 text-primary border border-primary/20 font-body font-semibold text-sm px-8 py-3.5 tracking-wider uppercase hover:bg-primary hover:text-primary-foreground transition-all group"
          >
            View Full Portfolio
            <ExternalLink size={16} className="group-hover:translate-x-1 transition-transform" />
          </Link>
        </motion.div>
      </div>

      {/* Lightbox */}
      <AnimatePresence>
        {selected !== null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-background/95 flex items-center justify-center p-6"
            onClick={() => setSelected(null)}
          >
            <button
              className="absolute top-6 right-6 text-foreground hover:text-primary transition-colors"
              onClick={() => setSelected(null)}
            >
              <X size={32} />
            </button>
            <motion.img
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              src={images[selected].src}
              alt={images[selected].alt}
              className="max-h-[85vh] max-w-full object-contain"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};

export default GallerySection;
