import { motion } from "framer-motion";
import heroImage from "@/assets/sipp-hero.jpg";

const HeroSection = () => {
  return (
    <section id="home" className="relative min-h-screen flex items-center overflow-hidden">
      <div className="absolute inset-0">
        <img
          src={heroImage}
          alt="Sipp The Surgeon — Celebrity Barber, Grand Prairie TX"
          className="w-full h-full object-cover object-top"
        />
        <div className="absolute inset-0 hero-overlay" />
      </div>

      <div className="relative z-10 container mx-auto px-6 py-32">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, ease: "easeOut" }}
          className="max-w-2xl"
        >
          <p className="font-body text-sm tracking-[0.3em] uppercase text-primary mb-4">
            Official Barber — Dallas Cowboys · Dallas Mavericks · K104
          </p>
          <h1 className="font-display text-5xl md:text-7xl font-bold leading-tight mb-6">
            <span className="text-gold-gradient">Sipp</span>
            <br />
            <span className="text-foreground">The Surgeon</span>
          </h1>
          <p className="font-body text-lg text-secondary-foreground max-w-md mb-10 leading-relaxed">
            20+ years of surgical precision. Dallas–Fort Worth's premier celebrity barber 
            at The Art of Barbering — open 24/7 in Grand Prairie, Texas.
          </p>
          <div className="flex flex-wrap gap-4">
            <a
              href="https://booksy.com"
              target="_blank"
              rel="noopener noreferrer"
              className="bg-gold-gradient text-primary-foreground font-body font-semibold text-sm px-8 py-3.5 tracking-wider uppercase hover:opacity-90 transition-opacity"
            >
              Book on Booksy
            </a>
            <a
              href="tel:9726069960"
              className="border border-primary text-primary font-body font-semibold text-sm px-8 py-3.5 tracking-wider uppercase hover:bg-primary hover:text-primary-foreground transition-colors"
            >
              (972) 606-9960
            </a>
          </div>
        </motion.div>
      </div>

      <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-background to-transparent" />
    </section>
  );
};

export default HeroSection;
