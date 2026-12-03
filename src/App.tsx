import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Hoteis from "./pages/Hoteis";
import Gerencia from "./pages/Gerencia";
import Cruzeiros from "./pages/Cruzeiros";
import MeusAlertas from "./pages/MeusAlertas";
import NotFound from "./pages/NotFound";
import ResetPassword from "./pages/ResetPassword";
import { AuthProvider } from "@/hooks/useAuth";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/hoteis" element={<Hoteis />} />
            <Route path="/cruzeiros" element={<Cruzeiros />} />
            <Route path="/meus-alertas" element={<MeusAlertas />} />
            <Route path="/gerencia" element={<Gerencia />} />
            <Route path="/redefinir-senha" element={<ResetPassword />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
