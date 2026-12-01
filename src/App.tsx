import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Index from "./pages/Index.tsx";
import Profile from "./pages/Profile.tsx";
import Gallery from "./pages/Gallery.tsx";
import Admin from "./pages/Admin.tsx";
import NotFound from "./pages/NotFound.tsx";

const queryClient = new QueryClient();

/**
 * Azure restricts exactly /admin to gallery_admin, but React Router decodes paths before matching, so /%61dmin would
 * otherwise render the admin page outside that rule. Only the undecoded path /admin (or /admin/) shows it.
 */
const AdminRoute = () => (/^\/admin\/?$/.test(useLocation().pathname) ? <Admin /> : <NotFound />);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/gallery" element={<Gallery />} />
          {/* Case-sensitive and checked undecoded, so only the exact /admin path (which Azure restricts to gallery_admin) renders the admin page. */}
          <Route caseSensitive path="/admin" element={<AdminRoute />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
