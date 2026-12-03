import { Link } from "react-router-dom";

const NotFound = () => (
  <div className="flex min-h-screen items-center justify-center bg-background px-4">
    <div className="text-center">
      <h1 className="mb-2 text-4xl font-bold">404</h1>
      <p className="mb-4 text-lg text-muted-foreground">Página não encontrada.</p>
      <Link to="/" className="text-blue-700 underline">Voltar para o início</Link>
    </div>
  </div>
);

export default NotFound;
