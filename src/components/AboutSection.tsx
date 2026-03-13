import { motion } from "framer-motion";
import { useInView } from "framer-motion";
import { useRef } from "react";
import apronImage from "@/assets/sipp-apron.jpg";

const AboutSection = () => {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section id="about" className="section-fade py-24 md:py-32">
      <div className="container mx-auto px-6" ref={ref}>
        <div className="grid md:grid-cols-2 gap-12 md:gap-20 items-center">
          {/* Image */}
          <motion.div
            initial={{ opacity: 0, x: -40 }}
            animate={inView ? { opacity: 1, x: 0 } : {}}
            transition={{ duration: 0.8 }}
            className="relative"
          >
            <div className="relative overflow-hidden shadow-gold">
              <img
                src={apronImage}
                alt="Sipp The Surgeon at work"
                className="w-full h-[500px] object-cover object-top"
              />
            </div>
            <div className="absolute -bottom-4 -right-4 w-32 h-32 border-2 border-primary opacity-30" />
          </motion.div>

          {/* Text */}
          <motion.div
            initial={{ opacity: 0, x: 40 }}
            animate={inView ? { opacity: 1, x: 0 } : {}}
            transition={{ duration: 0.8, delay: 0.2 }}
          >
            <p className="font-body text-sm tracking-[0.3em] uppercase text-primary mb-3">
              The Craftsman
            </p>
            <h2 className="font-display text-4xl md:text-5xl font-bold mb-6 text-foreground">
              Meet <span className="text-gold-gradient">Sipp</span>
            </h2>
            <div className="space-y-4 font-body text-secondary-foreground leading-relaxed">
              <p>
                Sipp The Surgeon is a Dallas–Fort Worth–area celebrity barber and shop owner 
                recognized as one of the top barbers in Texas. With surgical precision and an 
                artist's eye, he's built a reputation that transcends the chair.
              </p>
              <p>
                As the owner of <strong className="text-foreground">The Art of Barbering</strong> in 
                Grand Prairie, Texas — the official barbershop of the Dallas Cowboys — Sipp has 
                positioned his craft at the intersection of luxury grooming and sports culture.
              </p>
              <p>
                Featured in barber battles and media across the state, his work with precision 
                fades, straight-razor detailing, and restored custom barber chairs has set a 
                new standard for the industry.
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
};

export default AboutSection;
