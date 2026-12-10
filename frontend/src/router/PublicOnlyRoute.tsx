import { Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AUTH_TOKEN_KEY } from '../utils/constants';

interface PublicOnlyRouteProps {
  children: ReactNode;
}

const PublicOnlyRoute = ({ children }: PublicOnlyRouteProps) => {
  const token = localStorage.getItem(AUTH_TOKEN_KEY);

  if (token) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
};

export default PublicOnlyRoute;