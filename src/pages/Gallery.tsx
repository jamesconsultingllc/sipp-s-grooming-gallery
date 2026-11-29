import { motion, AnimatePresence } from "framer-motion";
import { useState, useEffect } from "react";
import { X, ArrowLeft, Camera } from "lucide-react";
import { Link } from "react-router-dom";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { galleryCategories, uploadedGalleryImages } from "@/lib/gallery-uploads";

// Using renamed high-quality assets
import shopMain from "@/assets/shop-main.jpg";
import shopChair1 from "@/assets/shop-chair-1.jpg";
import sippAction1 from "@/assets/sipp-action-1.jpg";
import shopService1 from "@/assets/shop-service-1.jpg";
import shopTools1 from "@/assets/shop-tools-1.jpg";
import shopChairsWide from "@/assets/shop-chairs-wide.jpg";
import sippSignature1 from "@/assets/sipp-signature-1.jpg";
import beardDetail1 from "@/assets/beard-detail-1.jpg";
import shopStation1 from "@/assets/shop-station-1.jpg";
import fadeDetail1 from "@/assets/fade-detail-1.jpg";
import sippExcellence1 from "@/assets/sipp-excellence-1.jpg";
import shopVibe1 from "@/assets/shop-vibe-1.jpg";
import shopExterior from "@/assets/shop-exterior.jpg";
import fade1 from "@/assets/fade-1.jpg";
import fade2 from "@/assets/fade-2.jpg";
import fade3 from "@/assets/fade-3.jpg";
import fade4 from "@/assets/fade-4.jpg";
import fade5 from "@/assets/fade-5.jpg";
import fade6 from "@/assets/fade-6.jpg";
import beard1 from "@/assets/beard-1.jpg";
import beard2 from "@/assets/beard-2.jpg";
import design1 from "@/assets/design-1.jpg";
import design2 from "@/assets/design-2.jpg";

const galleryImages = [
  ...uploadedGalleryImages,
  { src: fade1, alt: "Precision skin fade", category: "Fades" },
  { src: fade2, alt: "High taper fade", category: "Fades" },
  { src: beard1, alt: "Clean beard shaping", category: "Beards" },
  { src: shopMain, alt: "Professional grooming at The Art of Barbering", category: "Shop" },
  { src: fade3, alt: "Drop fade with surgical precision", category: "Fades" },
  { src: shopChair1, alt: "Vintage exotic leather chair details", category: "Shop" },
  { src: fade4, alt: "Classic buzz cut and edge-up", category: "Fades" },
  { src: sippAction1, alt: "Sipp The Surgeon in action", category: "Sipp" },
  { src: design1, alt: "Custom hair design and part", category: "Design" },
  { src: shopService1, alt: "Premium service experience", category: "Shop" },
  { src: fade5, alt: "Textured top with high fade", category: "Fades" },
  { src: shopTools1, alt: "The surgical toolkit", category: "Shop" },
  { src: shopChairsWide, alt: "Restored exotic leather chairs collection", category: "Shop" },
  { src: sippSignature1, alt: "Sipp The Surgeon signature work", category: "Sipp" },
  { src: beardDetail1, alt: "Detailed beard restoration", category: "Beards" },
  { src: shopStation1, alt: "Luxury grooming station", category: "Shop" },
  { src: fadeDetail1, alt: "Precision edge work", category: "Fades" },
  { src: sippExcellence1, alt: "Modern barbering excellence", category: "Sipp" },
  { src: shopVibe1, alt: "Grand Prairie shop vibes", category: "Shop" },
  { src: shopExterior, alt: "The Art of Barbering exterior", category: "Shop" },
  { src: fade6, alt: "Sharp skin fade lineup", category: "Fades" },
  { src: beard2, alt: "Full beard grooming", category: "Beards" },
  { src: design2, alt: "Creative freestyle design", category: "Design" },
];

const categories = ["All", ...galleryCategories];

const Gallery = () => {
  const [filter, setFilter] = useState("All");
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const filteredImages = filter === "All" 
    ? galleryImages 
    : galleryImages.filter(img => img.category === filter);

  return (
    <div className="min-h-screen bg-background pt-24">
      <Navbar />

      <main className="container mx-auto px-6 py-12 md:py-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-8 mb-16">
          <div>
            <Link 
              to="/" 
              className="inline-flex items-center gap-2 text-primary font-body text-sm tracking-widest uppercase mb-8 hover:translate-x-[-4px] transition-transform"
            >
              <ArrowLeft size={16} /> Back to Home
            </Link>
            <p className="font-body text-sm tracking-[0.3em] uppercase text-primary mb-3">
              The Portfolio
            </p>
            <h1 className="font-display text-5xl md:text-7xl font-bold text-foreground">
              Master <span className="text-gold-gradient">Gallery</span>
            </h1>
          </div>

          <div className="flex flex-wrap gap-2 md:mb-2">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setFilter(cat)}
                className={`px-4 py-2 font-body text-xs tracking-widest uppercase transition-all border ${
                  filter === cat 
                    ? "bg-primary text-primary-foreground border-primary" 
                    : "bg-transparent text-muted-foreground border-border hover:border-primary/50"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <motion.div 
          layout
          className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"
        >
          <AnimatePresence mode="popLayout">
            {filteredImages.map((img, i) => (
              <motion.div
                key={img.src}
                layout
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.4 }}
                className="relative aspect-[3/4] overflow-hidden group cursor-pointer bg-card border border-border"
                onClick={() => setSelected(galleryImages.indexOf(img))}
              >
                <img
                  src={img.src}
                  alt={img.alt}
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                />
                <div className="absolute inset-0 bg-background/0 group-hover:bg-background/60 transition-colors duration-500 flex flex-col justify-end p-6">
                  <span className="font-body text-[10px] tracking-[0.2em] uppercase text-primary opacity-0 group-hover:opacity-100 transition-opacity duration-300 mb-1">
                    {img.category}
                  </span>
                  <span className="font-display text-sm text-foreground opacity-0 group-hover:opacity-100 transition-opacity duration-300 font-semibold">
                    {img.alt}
                  </span>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>

        {filteredImages.length === 0 && (
          <div className="py-20 text-center">
            <Camera className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-20" />
            <p className="font-body text-muted-foreground tracking-widest uppercase text-sm">No images found in this category.</p>
          </div>
        )}

        <div className="mt-32 text-center py-20 border-t border-border">
          <h2 className="font-display text-4xl font-bold mb-8">Ready for your Transformation?</h2>
          <a
            href="tel:8175047313"
            className="inline-block bg-gold-gradient text-primary-foreground font-body font-semibold text-sm px-10 py-4 tracking-wider uppercase hover:opacity-90 transition-opacity"
          >
            Call to Book Appointment
          </a>
        </div>
      </main>

      {/* Lightbox */}
      <AnimatePresence>
        {selected !== null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-background/98 flex items-center justify-center p-4 md:p-10"
            onClick={() => setSelected(null)}
          >
            <button
              className="absolute top-6 right-6 text-foreground hover:text-primary transition-colors z-[110]"
              onClick={() => setSelected(null)}
            >
              <X size={32} />
            </button>
            <div className="relative max-w-5xl w-full h-full flex flex-col items-center justify-center">
              <motion.img
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                src={galleryImages[selected].src}
                alt={galleryImages[selected].alt}
                className="max-h-[80vh] w-auto object-contain shadow-2xl"
              />
              <motion.div 
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                className="mt-6 text-center"
              >
                <p className="font-body text-primary text-xs tracking-[0.3em] uppercase mb-2">
                  {galleryImages[selected].category}
                </p>
                <h3 className="font-display text-xl md:text-2xl font-bold text-foreground">
                  {galleryImages[selected].alt}
                </h3>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Footer />
    </div>
  );
};

export default Gallery;
