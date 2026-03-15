import { motion, useInView } from "framer-motion";
import { useRef } from "react";

const features = [
  {
    title: "Vintage Chair Collection",
    description:
      "Over 20 exotic barber chairs, some dating back to the early 1900s, restored and upholstered with premium Caiman crocodile and full quill ostrich leather.",
  },
  {
    title: "24/7 Precision Service",
    description:
      "The shop operates around the clock, offering unparalleled convenience for a diverse clientele of local residents, athletes, and celebrities.",
  },
  {
    title: "Heritage & Innovation",
    description:
      'Sipp\'s expertise extends to barber chair restoration, blending traditional craftsmanship with high-end modern design and luxury finishes.',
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
              className="relative pl-6 border-l-2 border-barber-red/40 hover:border-barber-red transition-colors duration-500"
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
