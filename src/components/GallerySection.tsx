import { ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import PublicGallery from "@/components/gallery/PublicGallery";
const GallerySection = () => <section id="gallery" className="section-fade py-24 md:py-32"><div className="container mx-auto px-6">
  <div className="text-center mb-12"><p className="font-body text-sm uppercase text-primary mb-3">The Work</p><h2 className="font-display text-4xl md:text-5xl font-bold text-foreground"><span className="text-gold-gradient">Gallery</span></h2></div>
  <PublicGallery compact /><div className="text-center mt-12"><Button asChild variant="outline" size="lg" className="bg-primary/10 text-primary border-primary/20 font-body uppercase font-semibold h-auto py-3.5 whitespace-normal"><Link to="/gallery">View Full Portfolio<ExternalLink size={16} /></Link></Button></div>
</div></section>;
export default GallerySection;
