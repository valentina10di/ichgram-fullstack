import { Request } from 'express';
import { Server } from 'socket.io';

interface RequestWithIo extends Request {
  io?: Server;
}

export const getSocketServer = (req: Request): Server | undefined => {
  return (req as RequestWithIo).io || (req.app.get('io') as Server | undefined);
};