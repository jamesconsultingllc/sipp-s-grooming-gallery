import Navbar from "@/components/Navbar";
import HeroSection from "@/components/HeroSection";
import AboutSection from "@/components/AboutSection";
import CredentialsSection from "@/components/CredentialsSection";
import ServicesSection from "@/components/ServicesSection";
import ShopFeatures from "@/components/ShopFeatures";
import GallerySection from "@/components/GallerySection";
import ContactSection from "@/components/ContactSection";
import Footer from "@/components/Footer";

const Index = () => {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <HeroSection />
      <CredentialsSection />
      <AboutSection />
      <ServicesSection />
      <ShopFeatures />
      <GallerySection />
      <ContactSection />
      <Footer />
    </div>
  );
};

export default Index;
