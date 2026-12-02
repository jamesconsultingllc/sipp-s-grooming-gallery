import { useEffect } from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import PublicGallery from "@/components/gallery/PublicGallery";
import { Button } from "@/components/ui/button";
const Gallery = () => {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return <div className="min-h-screen bg-background pt-24"><Navbar /><main className="container mx-auto px-6 py-12 md:py-20">
    <div className="mb-12"><Button asChild variant="link" className="px-0 text-primary font-body text-sm uppercase mb-8"><Link to="/"><ArrowLeft size={16} />Back to Home</Link></Button><p className="font-body text-sm uppercase text-primary mb-3">The Portfolio</p><h1 className="font-display text-5xl md:text-7xl font-bold text-foreground">Master <span className="text-gold-gradient">Gallery</span></h1></div>
    <PublicGallery />
    <div className="mt-32 text-center py-20 border-t border-border"><h2 className="font-display text-4xl font-bold mb-8">Ready for your Transformation?</h2><Button asChild size="lg" className="bg-gold-gradient font-body font-semibold text-sm uppercase h-auto py-4 whitespace-normal"><a href="tel:8175047313">Call to Book Appointment</a></Button></div>
  </main><Footer /></div>;
};
export default Gallery;
