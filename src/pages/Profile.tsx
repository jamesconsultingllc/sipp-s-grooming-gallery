import { motion } from "framer-motion";
import { useEffect } from "react";
import { Tv, Newspaper, Calendar, Youtube, ArrowLeft, Trophy, Star, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import apronImage from "@/assets/sipp-apron.jpg";

const Profile = () => {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="min-h-screen bg-background pt-24">
      <Navbar />
      
      <main className="container mx-auto px-6 py-12 md:py-20">
        <Link 
          to="/" 
          className="inline-flex items-center gap-2 text-primary font-body text-sm tracking-widest uppercase mb-12 hover:translate-x-[-4px] transition-transform"
        >
          <ArrowLeft size={16} /> Back to Home
        </Link>

        {/* Hero / Header */}
        <div className="grid lg:grid-cols-2 gap-12 items-center mb-24">
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.8 }}
          >
            <p className="font-body text-sm tracking-[0.3em] uppercase text-primary mb-3">
              The Comprehensive Profile
            </p>
            <h1 className="font-display text-5xl md:text-7xl font-bold mb-8 text-foreground leading-tight">
              Sipp <br /><span className="text-gold-gradient">The Surgeon</span>
            </h1>
            <p className="font-body text-xl text-secondary-foreground leading-relaxed mb-8 border-l-2 border-primary pl-6">
              "Precision is not just a technique; it's a surgical standard of excellence."
            </p>
            <div className="space-y-6 font-body text-muted-foreground leading-relaxed text-lg">
              <p>
                Frederick Johnson, known worldwide as <strong className="text-foreground">Sipp The Surgeon</strong>, 
                hails from the southern United States, with roots deeply embedded in the Dallas–Fort Worth metroplex. 
                His journey into barbering began over two decades ago, fueled by a passion for the craft that 
                transformed into a cultural movement.
              </p>
              <p>
                The moniker "Sipp the Surgeon" wasn't self-appointed. It emerged organically from his clientele, 
                who likened the meticulousness and focus of his work to the precision of a surgical procedure.
              </p>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="relative"
          >
            <div className="relative overflow-hidden shadow-gold rounded-sm aspect-[4/5]">
              <img
                src={apronImage}
                alt="Sipp The Surgeon"
                className="w-full h-full object-cover object-top"
              />
            </div>
            <div className="absolute -bottom-6 -right-6 w-48 h-48 border-2 border-primary/20 -z-10" />
          </motion.div>
        </div>

        {/* Stats / Credentials Grid */}
        <div className="grid md:grid-cols-3 gap-8 mb-24">
          {[
            { icon: <Trophy className="w-8 h-8" />, title: "20+ Years", desc: "Of master barbering experience and industry leadership." },
            { icon: <Star className="w-8 h-8" />, title: "Official Barber", desc: "Serving the Dallas Cowboys, Mavericks, and K104 Radio." },
            { icon: <ShieldCheck className="w-8 h-8" />, title: "24/7 Operations", desc: "Unmatched accessibility for the modern professional." }
          ].map((item, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              className="bg-secondary/20 p-8 border border-border/50 hover:border-primary/30 transition-colors"
            >
              <div className="text-primary mb-6">{item.icon}</div>
              <h3 className="font-display text-xl font-bold mb-3">{item.title}</h3>
              <p className="font-body text-sm text-muted-foreground leading-relaxed">{item.desc}</p>
            </motion.div>
          ))}
        </div>

        {/* Deep Dive Sections */}
        <div className="grid lg:grid-cols-3 gap-16 mb-24">
          <div className="lg:col-span-2 space-y-12">
            <section>
              <h2 className="font-display text-3xl font-bold mb-6 text-foreground">The Art of Barbering</h2>
              <div className="font-body text-secondary-foreground space-y-4 leading-relaxed">
                <p>
                  At the heart of Sipp's professional identity is his ownership of <strong className="text-foreground">The Art of Barbering</strong> in Grand Prairie, Texas. 
                  This establishment is more than a shop; it's a curated experience. It features a collection of over 20 exotic barber chairs, 
                  some dating back to the early 1900s, meticulously restored with premium Caiman crocodile and full quill ostrich leather.
                </p>
                <p>
                  The shop operates 24/7 and includes a dedicated VIP lounge for high-profile guests, maintaining a balance 
                  between exclusivity and community accessibility.
                </p>
              </div>
            </section>

            <section>
              <h2 className="font-display text-3xl font-bold mb-6 text-foreground">Notable Achievements</h2>
              <div className="font-body text-secondary-foreground space-y-4 leading-relaxed">
                <p>
                  Sipp has dominated hair battles across Texas, Arkansas, Oklahoma, Georgia, Louisiana, and Mississippi. 
                  In 2015, he presented the first-ever Hair Battle at MegaFest Dallas, a major cultural festival.
                </p>
                <p>
                  His signature technique, the <strong className="text-foreground">"Sipp Fade Worth the Wait,"</strong> 
                  is celebrated for its precision and artistry, particularly his mastery of the straight razor.
                </p>
              </div>
            </section>

            <section>
              <h2 className="font-display text-3xl font-bold mb-6 text-foreground">Recent Activity (2026)</h2>
              <div className="font-body text-secondary-foreground space-y-4 leading-relaxed bg-secondary/30 p-8 border-l-4 border-primary">
                <p>
                  In May 2026, Sipp organized the <strong>Whippz & Clippz Takeover Weekend</strong> in Grand Prairie, 
                  a unique fusion of custom car culture and live barbering competitions. This event featured 
                  categories like Fastest Fade and Freestyle Design, attracting entrepreneurs and creatives from across the region.
                </p>
              </div>
            </section>
          </div>

          <div className="space-y-12">
            <div>
              <h2 className="font-display text-2xl font-bold mb-6 text-primary flex items-center gap-3">
                <Tv size={24} /> Media Presence
              </h2>
              <div className="space-y-8">
                <div className="border-b border-border pb-6">
                  <h3 className="font-display font-semibold mb-2">Cedric's Barber Battle</h3>
                  <p className="font-body text-sm text-muted-foreground">Competed in Season 1, Episode 6 (Austin) on The CW network.</p>
                </div>
                <div className="border-b border-border pb-6">
                  <h3 className="font-display font-semibold mb-2">NBC 5 News Feature</h3>
                  <p className="font-body text-sm text-muted-foreground">Featured for expertise in 'fake beards' and facial hair restoration.</p>
                </div>
                <div className="border-b border-border pb-6">
                  <h3 className="font-display font-semibold mb-2">Fire Fades & Design</h3>
                  <p className="font-body text-sm text-muted-foreground">In-depth technical interviews and industry mentorship.</p>
                </div>
              </div>
            </div>

            <div className="bg-card border border-border p-8">
              <h2 className="font-display text-2xl font-bold mb-6">Clients & Partners</h2>
              <ul className="space-y-4 font-body text-sm">
                <li className="flex justify-between items-center"><span className="text-muted-foreground">NFL</span> <span className="font-semibold text-foreground">Dallas Cowboys</span></li>
                <li className="flex justify-between items-center"><span className="text-muted-foreground">NBA</span> <span className="font-semibold text-foreground">Dallas Mavericks</span></li>
                <li className="flex justify-between items-center"><span className="text-muted-foreground">Radio</span> <span className="font-semibold text-foreground">K104 Station</span></li>
                <li className="flex justify-between items-center"><span className="text-muted-foreground">Public Figure</span> <span className="font-semibold text-foreground">Bishop T.D. Jakes</span></li>
              </ul>
            </div>
          </div>
        </div>

        {/* CTA */}
        <div className="text-center py-20 border-t border-border">
          <h2 className="font-display text-4xl font-bold mb-8">Ready to Experience the Surgery?</h2>
          <div className="flex flex-col sm:flex-row justify-center gap-4">
            <a
              href="tel:8175047313"
              className="bg-gold-gradient text-primary-foreground font-body font-semibold text-sm px-10 py-4 tracking-wider uppercase hover:opacity-90 transition-opacity"
            >
              Call to Book
            </a>
            <Link
              to="/#contact"
              className="border border-primary text-primary font-body font-semibold text-sm px-10 py-4 tracking-wider uppercase hover:bg-primary hover:text-primary-foreground transition-all"
            >
              Contact Information
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Profile;
