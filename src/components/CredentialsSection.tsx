import { motion, useInView } from "framer-motion";
import { useRef } from "react";
import { Trophy, Tv, Star, Users } from "lucide-react";

const stats = [
  { icon: Trophy, value: "20+", label: "Years of Experience" },
  { icon: Star, value: "20+", label: "Exotic Barber Chairs" },
  { icon: Tv, value: "CW", label: "Cedric's Barber Battle" },
  { icon: Users, value: "4.5★", label: "Google Rating (190+ Reviews)" },
];

const clients = [
  "Dallas Cowboys",
  "Dallas Mavericks",
  "K104 Radio",
  "Bishop T.D. Jakes",
];

const CredentialsSection = () => {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: "-100px" });

  return (
    <section className="section-fade py-24 md:py-32">
      <div className="container mx-auto px-6" ref={ref}>
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-20">
          {stats.map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 20 }}
              animate={inView ? { opacity: 1, y: 0 } : {}}
              transition={{ duration: 0.5, delay: i * 0.1 }}
              className="relative text-center p-6 border border-border bg-card overflow-hidden"
            >
              {/* Subtle barber stripe accent on left edge */}
              <div className="absolute left-0 top-0 bottom-0 w-1 barber-stripe" />
              <stat.icon className="w-6 h-6 text-primary mx-auto mb-3" />
              <p className="font-display text-3xl font-bold text-gold-gradient mb-1">{stat.value}</p>
              <p className="font-body text-xs text-muted-foreground tracking-wider uppercase">{stat.label}</p>
            </motion.div>
          ))}
        </div>

        {/* Official partnerships */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={inView ? { opacity: 1, y: 0 } : {}}
          transition={{ duration: 0.6, delay: 0.3 }}
          className="text-center"
        >
          <p className="font-body text-sm tracking-[0.3em] uppercase text-primary mb-8">
            Official Barber For
          </p>
          <div className="flex flex-wrap justify-center gap-8 md:gap-16">
            {clients.map((client) => (
              <span
                key={client}
                className="font-display text-xl md:text-2xl font-semibold text-foreground/70 hover:text-primary transition-colors duration-300"
              >
                {client}
              </span>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
};

export default CredentialsSection;
