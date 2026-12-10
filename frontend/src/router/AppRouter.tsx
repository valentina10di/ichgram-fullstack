import { Routes, Route, Navigate, Outlet, useNavigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import { useAppSelector } from "../redux/hooks";
import { AUTH_TOKEN_KEY } from "../utils/constants";
import AuthLayout from "../layouts/AuthLayout";
import MainLayout from "../layouts/MainLayout";
import LoginPage from "../pages/loginPage/LoginPage";
import { SignUpPage } from "../pages/signUpPage/SignUpPage";
import ResetPage from "../pages/resetPage/ResetPage";
import { HomePage } from "../pages/homePage/HomePage";
import { ExplorePage } from "../pages/explorePage/ExplorePage";
import { OtherProfilePage } from "../pages/profilePage/OtherProfilePage";
import { MyProfilePage } from "../pages/profilePage/MyProfilePage";
import { EditProfilePage } from "../pages/editProfilePage/EditProfilePage";
import MessagesPage from "../pages/message/MessagesPage";
import { NotFoundPage } from "../pages/notFoundPage/NotFoundPage";

interface RouteGuardProps {
  children?: ReactNode;
}

const useIsAuthenticated = (): boolean => {
  const reduxToken = useAppSelector((state) => state.auth.token);
  const storageToken = localStorage.getItem(AUTH_TOKEN_KEY);
  return Boolean(reduxToken || storageToken);
};

export const ProtectedRoute = ({ children }: RouteGuardProps) => {
  const isAuthenticated = useIsAuthenticated();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return children ? <>{children}</> : <Outlet />;
};

export const PublicOnlyRoute = ({ children }: RouteGuardProps) => {
  const isAuthenticated = useIsAuthenticated();

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return children ? <>{children}</> : <Outlet />;
};

const PrivateRoute = () => <ProtectedRoute />;

const PublicRoute = () => <PublicOnlyRoute />;

const FallbackRedirect = () => {
  const isAuthenticated = useIsAuthenticated();
  return <Navigate to={isAuthenticated ? "/" : "/login"} replace />;
};

const MainNotFoundRoute = () => {
  const navigate = useNavigate();
  return (
    <NotFoundPage
      statusCode={404}
      backLabel="Go to home"
      onBackHome={() => navigate("/", { replace: true })}
    />
  );
};

const AppRouter = () => (
  <Routes>
    <Route element={<PublicRoute />}>
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignUpPage />} />
        <Route path="/reset" element={<ResetPage />} />
        <Route path="/register" element={<SignUpPage />} />
      </Route>
    </Route>

    <Route element={<PrivateRoute />}>
      <Route element={<MainLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/explore" element={<ExplorePage />} />
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="/profile" element={<MyProfilePage />} />
        <Route path="/profile/edit" element={<EditProfilePage />} />
        <Route path="/profile/:id" element={<OtherProfilePage />} />
        <Route path="*" element={<MainNotFoundRoute />} />
      </Route>
    </Route>

    <Route path="*" element={<FallbackRedirect />} />
  </Routes>
);

export default AppRouter;



