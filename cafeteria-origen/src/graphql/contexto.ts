import type { Request, Response } from 'express';
import { obtenerSesion } from '../middleware/sesion';
import type { UsuarioSesion } from '../tipos';
import { crearLoaders, type LoadersGraphQL } from './loaders';

export type { UsuarioSesion };

export interface ContextoGraphQL {
  req: Request;
  res: Response;
  usuario: UsuarioSesion | null;
  loaders: LoadersGraphQL;
}

export function crearContexto(
  req: Request,
  res: Response,
): ContextoGraphQL {
  const sesion = obtenerSesion(req);

  return {
    req,
    res,
    usuario: sesion?.usuario ?? null,
    loaders: crearLoaders(),
  };
}