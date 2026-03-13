import { motion, useInView } from "framer-motion";
import { useRef } from "react";
import { Scissors, Sparkles, Crown, Clock } from "lucide-react";

const services = [
  {
    icon: Scissors,
    title: "Precision Fades",
    description: "The signature \"Sipp Fade Worth the Wait\" — precision skin fades, tapers, and custom cuts with 20+ years of mastery.",
  },
  {
    icon: Sparkles,
    title: "Straight-Razor Work",
    description: "Classic hot towel shaves, razor lineups, and detailed edge work. Plus innovative services like realistic beard crafting.",
  },
  {
    icon: Crown,
    title: "VIP Experience",
    description: "Private VIP lounge for athletes, celebrities, and executives. Custom exotic leather chairs, premium service, total discretion.",
  },
  {
    icon: Clock,
    title: "24/7 Availability",
    description: "Open around the clock, seven days a week. Walk-ins welcome or book online through Booksy for guaranteed seating.",
  },
];

const ServicesSection = () => {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section id="services" className="py-24 md:py-32 bg-background">
      <div className="container mx-auto px-6" ref={ref}>
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6 }}
          className="text-center mb-16"
        >
          <p className="font-body text-sm tracking-[0.3em] uppercase text-primary mb-3">
            What We Offer
          </p>
          <h2 className="font-display text-4xl md:text-5xl font-bold text-foreground">
            The <span className="text-gold-gradient">Services</span>
          </h2>
        </motion.div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
          {services.map((service, i) => (
            <motion.div
              key={service.title}
              initial={{ opacity: 0, y: 30 }}
              animate={inView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.6, delay: i * 0.1 }}
              className="bg-card border border-border p-8 hover:border-primary/50 transition-colors duration-500 group"
            >
              <service.icon className="w-8 h-8 text-primary mb-6 group-hover:scale-110 transition-transform duration-300" />
              <h3 className="font-display text-xl font-semibold text-foreground mb-3">
                {service.title}
              </h3>
              <p className="font-body text-muted-foreground leading-relaxed text-sm">
                {service.description}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default ServicesSection;
