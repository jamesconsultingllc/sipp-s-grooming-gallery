import { motion, useInView } from "framer-motion";
import { useRef } from "react";

const features = [
  {
    title: "Vintage Chair Collection",
    description:
      "Over 20 exotic barber chairs, some dating back to the early 1900s, meticulously restored and upholstered with Caiman crocodile and full quill ostrich leather.",
  },
  {
    title: "Competition Champion",
    description:
      "First-place wins in hair battles across Texas, Arkansas, Oklahoma, Georgia, Louisiana, and Mississippi. Presented the first-ever Hair Battle at MegaFest Dallas in 2015.",
  },
  {
    title: "As Seen On TV",
    description:
      'Featured on Cedric\'s Barber Battle (The CW, 2015) and NBC 5 Dallas-Fort Worth. Known nationally for precision fades and innovative grooming techniques.',
  },
];

const ShopFeatures = () => {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section className="py-24 md:py-32 bg-background">
      <div className="container mx-auto px-6" ref={ref}>
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="text-center mb-16"
        >
          <p className="font-body text-sm tracking-[0.3em] uppercase text-primary mb-3">
            What Sets Us Apart
          </p>
          <h2 className="font-display text-4xl md:text-5xl font-bold text-foreground">
            The <span className="text-gold-gradient">Experience</span>
          </h2>
        </motion.div>

        <div className="grid md:grid-cols-3 gap-8 max-w-5xl mx-auto">
          {features.map((feature, i) => (
            <motion.div
              key={feature.title}
              initial={{ opacity: 0, y: 30 }}
              animate={inView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.5, delay: i * 0.15 }}
              className="relative pl-6 border-l-2 border-primary/40 hover:border-primary transition-colors duration-500"
            >
              <h3 className="font-display text-lg font-semibold text-foreground mb-3">
                {feature.title}
              </h3>
              <p className="font-body text-sm text-muted-foreground leading-relaxed">
                {feature.description}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default ShopFeatures;
