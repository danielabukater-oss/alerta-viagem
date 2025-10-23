import { Plane } from "lucide-react";
import heroPlane from "@/assets/hero-plane.jpg";

const Hero = () => {
  return (
    <div className="relative overflow-hidden bg-gradient-sky py-20 px-4 rounded-3xl shadow-glow mb-12">
      <div 
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage: `url(${heroPlane})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      />
      <div className="relative z-10 max-w-4xl mx-auto text-center text-primary-foreground">
        <div className="flex justify-center mb-6">
          <div className="p-4 bg-white/10 backdrop-blur-sm rounded-2xl">
            <Plane className="w-12 h-12" />
          </div>
        </div>
        <h1 className="text-5xl md:text-6xl font-bold mb-6 leading-tight">
          Nunca perca uma<br />oferta de passagem
        </h1>
        <p className="text-xl md:text-2xl mb-8 text-primary-foreground/90 max-w-2xl mx-auto">
          Configure alertas inteligentes e receba e-mails quando o preço atingir seu valor desejado
        </p>
        <div className="flex flex-wrap justify-center gap-6 text-sm">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-accent rounded-full" />
            <span>Monitoramento 24/7</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-accent rounded-full" />
            <span>Múltiplas fontes</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-accent rounded-full" />
            <span>Alertas instantâneos</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Hero;
