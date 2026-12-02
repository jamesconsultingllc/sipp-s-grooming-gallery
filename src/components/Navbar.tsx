import { useState, useEffect } from "react";
import { LogOut, Menu, ShieldCheck, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Link, useLocation } from "react-router-dom";
import { logoutUrl, useIsGalleryAdmin } from "@/lib/admin-session";

const navLinks = [
  { label: "Home", href: "/" },
  { label: "Gallery", href: "/gallery" },
  { label: "Biography", href: "/profile" },
];

const Navbar = () => {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const isAdmin = useIsGalleryAdmin();

  useEffect(() => {
    // If we're on the home page and have a hash, scroll to it on initial load/navigation
    if (location.pathname === "/" && location.hash) {
      const id = location.hash.substring(1);
      const element = document.getElementById(id);
      if (element) {
        // Wait for components to mount/render
        setTimeout(() => {
          const yOffset = -80; // Offset for fixed navbar
          const y = element.getBoundingClientRect().top + window.pageYOffset + yOffset;
          window.scrollTo({ top: y, behavior: "smooth" });
        }, 200);
      }
    }
  }, [location]);

  const handleNavClick = (href: string) => {
    setOpen(false);
    
    // If it's an anchor on the current page (Home), scroll smoothly
    if (href.startsWith("/#") && location.pathname === "/") {
      const id = href.substring(2);
      const element = document.getElementById(id);
      if (element) {
        const yOffset = -80; // Offset for fixed navbar
        const y = element.getBoundingClientRect().top + window.pageYOffset + yOffset;
        window.scrollTo({ top: y, behavior: "smooth" });
      }
    }
  };

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-md border-b border-border">
      <div className="container mx-auto flex items-center justify-between py-4 px-6">
        <Link 
          to="/" 
          onClick={() => handleNavClick("/")}
          className="font-display text-2xl font-bold text-gold-gradient tracking-wide"
        >
          SIPP THE SURGEON
        </Link>

        {/* Desktop */}
        <ul className="hidden md:flex items-center gap-8">
          {navLinks.map((link) => (
            <li key={link.href}>
              <Link
                to={link.href}
                onClick={() => handleNavClick(link.href)}
                className="text-sm font-body font-medium tracking-widest uppercase text-muted-foreground hover:text-primary transition-colors duration-300"
              >
                {link.label}
              </Link>
            </li>
          ))}
          {isAdmin && (
            <>
              <li className="border-l border-border pl-8">
                {/* A full page load, so Azure's server-side gallery_admin check on /admin always runs. */}
                <a href="/admin" className="inline-flex items-center gap-2 text-sm font-body font-medium tracking-widest uppercase text-primary hover:opacity-80 transition-opacity">
                  <ShieldCheck size={16} aria-hidden="true" />Admin
                </a>
              </li>
              <li>
                <a href={logoutUrl} className="inline-flex items-center gap-2 text-sm font-body font-medium tracking-widest uppercase text-muted-foreground hover:text-primary transition-colors duration-300">
                  <LogOut size={16} aria-hidden="true" />Sign out
                </a>
              </li>
            </>
          )}
        </ul>

        <Link
          to="/#contact"
          onClick={() => handleNavClick("/#contact")}
          className="hidden md:inline-block bg-gold-gradient text-primary-foreground font-body font-semibold text-sm px-6 py-2.5 tracking-wider uppercase hover:opacity-90 transition-opacity"
        >
          Book Now
        </Link>

        {/* Mobile toggle */}
        <button
          onClick={() => setOpen(!open)}
          className="md:hidden text-foreground"
          aria-label="Toggle menu"
        >
          {open ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {/* Mobile menu */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="md:hidden bg-background border-b border-border overflow-hidden"
          >
            <ul className="flex flex-col items-center gap-6 py-8">
              {navLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    to={link.href}
                    onClick={() => handleNavClick(link.href)}
                    className="text-sm font-body font-medium tracking-widest uppercase text-muted-foreground hover:text-primary transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
              {isAdmin && (
                <>
                  <li>
                    <a href="/admin" onClick={() => setOpen(false)} className="inline-flex items-center gap-2 text-sm font-body font-medium tracking-widest uppercase text-primary">
                      <ShieldCheck size={16} aria-hidden="true" />Admin
                    </a>
                  </li>
                  <li>
                    <a href={logoutUrl} className="inline-flex items-center gap-2 text-sm font-body font-medium tracking-widest uppercase text-muted-foreground hover:text-primary transition-colors">
                      <LogOut size={16} aria-hidden="true" />Sign out
                    </a>
                  </li>
                </>
              )}
              <li>
                <Link
                  to="/#contact"
                  onClick={() => handleNavClick("/#contact")}
                  className="bg-gold-gradient text-primary-foreground font-body font-semibold text-sm px-6 py-2.5 tracking-wider uppercase"
                >
                  Book Now
                </Link>
              </li>
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
};

export default Navbar;
