import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Hoteis from "./pages/Hoteis";
import Gerencia from "./pages/Gerencia";
import Cruzeiros from "./pages/Cruzeiros";
import Compartilhar from "./pages/Compartilhar";
import Conta from "./pages/Conta";
import NotFound from "./pages/NotFound";
import ResetPassword from "./pages/ResetPassword";
import { AuthProvider } from "@/hooks/useAuth";
import { AvisoAtualizacao, ErroTela } from "@/components/AppRemoto";
import BarraApp from "@/components/BarraApp";
import SincronizarNotificacoes from "@/components/SincronizarNotificacoes";
import TemaSecao from "@/components/TemaSecao";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <AvisoAtualizacao />
        <SincronizarNotificacoes />
        <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "") || "/"}>
          <TemaSecao />
          <ErroTela>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/hoteis" element={<Hoteis />} />
            <Route path="/cruzeiros" element={<Cruzeiros />} />
            <Route path="/compartilhar" element={<Compartilhar />} />
            <Route path="/meus-alertas" element={<Navigate to="/compartilhar" replace />} />
            <Route path="/conta" element={<Conta />} />
            <Route path="/gerencia" element={<Gerencia />} />
            <Route path="/redefinir-senha" element={<ResetPassword />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </ErroTela>
          <BarraApp />
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
