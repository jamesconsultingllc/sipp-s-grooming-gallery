import { motion, useInView } from "framer-motion";
import { useRef } from "react";
import apronImage from "@/assets/sipp-apron.jpg";

const AboutSection = () => {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section id="about" className="section-fade py-24 md:py-32">
      <div className="container mx-auto px-6" ref={ref}>
        <div className="grid md:grid-cols-2 gap-12 md:gap-20 items-center">
          <motion.div
            initial={{ opacity: 0, x: -40 }}
            animate={inView ? { opacity: 1, x: 0 } : {}}
            transition={{ duration: 0.8 }}
            className="relative"
          >
            <div className="relative overflow-hidden shadow-gold">
              <img
                src={apronImage}
                alt="Sipp The Surgeon — Frederick Johnson"
                className="w-full h-[500px] object-cover object-top"
              />
            </div>
            <div className="absolute -bottom-4 -right-4 w-32 h-32 border-2 border-primary opacity-30" />
          </motion.div>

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
                Frederick Johnson — known worldwide as <strong className="text-foreground">Sipp The Surgeon</strong> — 
                is a Dallas–Fort Worth celebrity barber with over 20 years of experience. The nickname wasn't 
                self-appointed; clients coined it after witnessing the surgical precision of every cut.
              </p>
              <p>
                As the owner of <strong className="text-foreground">The Art of Barbering</strong> in Grand Prairie, Texas, 
                Sipp serves as the official barber for the <strong className="text-foreground">Dallas Cowboys</strong>, 
                <strong className="text-foreground"> Dallas Mavericks</strong>, and <strong className="text-foreground">K104 Radio</strong>. 
                His VIP clientele includes <strong className="text-foreground">Bishop T.D. Jakes</strong>.
              </p>
              <p>
                Featured on <strong className="text-foreground">Cedric's Barber Battle</strong> (The CW) and 
                NBC 5 Dallas-Fort Worth, Sipp has won first place in hair battles across Texas, Arkansas, Oklahoma, 
                Georgia, Louisiana, and Mississippi. His signature "Sipp Fade Worth the Wait" has become 
                legendary in the industry.
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
};

export default AboutSection;
