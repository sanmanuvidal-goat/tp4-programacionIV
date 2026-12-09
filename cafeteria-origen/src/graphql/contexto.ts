import type { Request, Response } from 'express';

export interface UsuarioSesion {
  id: string;
  usuario: string;
  rol: 'ADMIN' | 'BARISTA' | 'MOZO' | 'CLIENTE';
}

export interface ContextoGraphQL {
  req: Request;
  res: Response;
  usuario: UsuarioSesion | null;
}