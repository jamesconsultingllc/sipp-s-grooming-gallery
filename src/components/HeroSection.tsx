import { motion } from "framer-motion";
import heroImage from "@/assets/sipp-hero.jpg";

const HeroSection = () => {
  return (
    <section id="home" className="relative min-h-screen flex items-center overflow-hidden">
      {/* Background image */}
      <div className="absolute inset-0">
        <img
          src={heroImage}
          alt="Sipp The Surgeon - Celebrity Barber"
          className="w-full h-full object-cover object-top"
        />
        <div className="absolute inset-0 hero-overlay" />
      </div>

      {/* Content */}
      <div className="relative z-10 container mx-auto px-6 py-32">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, ease: "easeOut" }}
          className="max-w-2xl"
        >
          <p className="font-body text-sm tracking-[0.3em] uppercase text-primary mb-4">
            Official Barbershop of the Dallas Cowboys
          </p>
          <h1 className="font-display text-5xl md:text-7xl font-bold leading-tight mb-6">
            <span className="text-gold-gradient">Precision</span>
            <br />
            <span className="text-foreground">is an Art.</span>
          </h1>
          <p className="font-body text-lg text-secondary-foreground max-w-md mb-10 leading-relaxed">
            Dallas–Fort Worth's premier celebrity barber. High-end grooming, 
            precision fades, and straight-razor work at The Art of Barbering.
          </p>
          <div className="flex flex-wrap gap-4">
            <a
              href="#contact"
              className="bg-gold-gradient text-primary-foreground font-body font-semibold text-sm px-8 py-3.5 tracking-wider uppercase hover:opacity-90 transition-opacity"
            >
              Book Appointment
            </a>
            <a
              href="#gallery"
              className="border border-primary text-primary font-body font-semibold text-sm px-8 py-3.5 tracking-wider uppercase hover:bg-primary hover:text-primary-foreground transition-colors"
            >
              View Work
            </a>
          </div>
        </motion.div>
      </div>

      {/* Bottom fade */}
      <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-background to-transparent" />
    </section>
  );
};

export default HeroSection;
