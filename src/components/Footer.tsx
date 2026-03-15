import sippLogo from "@/assets/sipp-logo.jpg";

const Footer = () => {
  return (
    <footer className="border-t border-border bg-background">
      {/* Barber stripe accent */}
      <div className="barber-stripe h-1" />
      <div className="container mx-auto px-6 py-8 flex flex-col md:flex-row items-center justify-between gap-4">
        <img src={sippLogo} alt="Sipp The Surgeon" className="h-10 w-auto" />
        <p className="font-body text-xs text-muted-foreground tracking-wider">
          © {new Date().getFullYear()} The Art of Barbering. All rights reserved.
        </p>
      </div>
    </footer>
  );
};

export default Footer;
