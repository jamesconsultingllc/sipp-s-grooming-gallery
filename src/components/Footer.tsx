const Footer = () => {
  return (
    <footer className="border-t border-border py-8 bg-background">
      <div className="container mx-auto px-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <p className="font-display text-lg font-bold text-gold-gradient">
          SIPP THE SURGEON
        </p>
        <p className="font-body text-xs text-muted-foreground tracking-wider">
          © {new Date().getFullYear()} The Art of Barbering. All rights reserved.
        </p>
      </div>
    </footer>
  );
};

export default Footer;
