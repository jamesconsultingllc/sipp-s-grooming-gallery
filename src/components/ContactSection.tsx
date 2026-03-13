import { motion, useInView } from "framer-motion";
import { useRef } from "react";
import { MapPin, Phone, Clock, Instagram } from "lucide-react";

const ContactSection = () => {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section id="contact" className="py-24 md:py-32 bg-background">
      <div className="container mx-auto px-6" ref={ref}>
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="text-center mb-16"
        >
          <p className="font-body text-sm tracking-[0.3em] uppercase text-primary mb-3">
            Get In Touch
          </p>
          <h2 className="font-display text-4xl md:text-5xl font-bold text-foreground">
            Visit <span className="text-gold-gradient">The Shop</span>
          </h2>
        </motion.div>

        <div className="grid md:grid-cols-2 gap-12 max-w-4xl mx-auto">
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            animate={inView ? { opacity: 1, x: 0 } : {}}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="space-y-8"
          >
            <div>
              <h3 className="font-display text-2xl font-semibold text-foreground mb-2">
                The Art of Barbering
              </h3>
              <p className="font-body text-sm text-primary tracking-wider uppercase">
                Official Barbershop of the Dallas Cowboys
              </p>
            </div>

            <div className="space-y-5">
              <div className="flex items-start gap-4">
                <MapPin className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="font-body text-foreground">2985 S State Highway 360, Suite 126</p>
                  <p className="font-body text-sm text-muted-foreground">Grand Prairie, TX 75052</p>
                </div>
              </div>
              <div className="flex items-start gap-4">
                <Clock className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                <div>
                  <p className="font-body text-foreground">Open 24/7</p>
                  <p className="font-body text-sm text-muted-foreground">Walk-ins welcome · Appointments via Booksy</p>
                </div>
              </div>
              <div className="flex items-start gap-4">
                <Phone className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                <a href="tel:9726069960" className="font-body text-foreground hover:text-primary transition-colors">
                  (972) 606-9960
                </a>
              </div>
              <div className="flex items-start gap-4">
                <Instagram className="w-5 h-5 text-primary mt-0.5 shrink-0" />
                <a
                  href="https://instagram.com/sippthesurgeon"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-body text-foreground hover:text-primary transition-colors"
                >
                  @sippthesurgeon
                </a>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 30 }}
            animate={inView ? { opacity: 1, x: 0 } : {}}
            transition={{ duration: 0.6, delay: 0.2 }}
            className="bg-card border border-border p-8 flex flex-col justify-center"
          >
            <h3 className="font-display text-2xl font-semibold text-foreground mb-4">
              Ready for the Experience?
            </h3>
            <p className="font-body text-muted-foreground mb-8 leading-relaxed">
              Book your appointment at The Art of Barbering. Walk-ins are always welcome, 
              but appointments guarantee your spot in one of our 20+ exotic leather chairs.
            </p>
            <div className="space-y-3">
              <a
                href="https://booksy.com"
                target="_blank"
                rel="noopener noreferrer"
                className="block bg-gold-gradient text-primary-foreground font-body font-semibold text-sm px-8 py-3.5 tracking-wider uppercase text-center hover:opacity-90 transition-opacity"
              >
                Book on Booksy
              </a>
              <a
                href="tel:9726069960"
                className="block border border-primary text-primary font-body font-semibold text-sm px-8 py-3.5 tracking-wider uppercase text-center hover:bg-primary hover:text-primary-foreground transition-colors"
              >
                Call to Book
              </a>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
};

export default ContactSection;
