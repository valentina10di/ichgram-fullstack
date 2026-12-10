import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import Sidebar from "../components/sidebar/Sidebar";
import Footer from "../components/footer/Footer";
import { Notifications } from "../components/notifications/Notifications";
import { Search } from "../components/search/Search";
import {
  CreatePost,
  type CreatePostPayload,
} from "../components/createPost/CreatePost";
import { useAppDispatch, useAppSelector } from "../redux/hooks";
import { setAuthUser } from "../redux/slices/authSlice";
import { prependCreatedPost } from "../redux/slices/postsSlice";
import type { User } from "../types/user.types";
import { API_URL } from "../utils/constants";
import api from "../services/axios";
import "./MainLayout.css";

function resolveAvatarUrl(rawAvatar?: string): string | undefined {
  if (!rawAvatar) return undefined;
  if (
    rawAvatar.startsWith("data:") ||
    rawAvatar.startsWith("http://") ||
    rawAvatar.startsWith("https://") ||
    rawAvatar.startsWith("blob:")
  ) {
    return rawAvatar;
  }

  const baseOrigin = API_URL.replace(/\/api\/?$/, "");
  const normalizedPath = rawAvatar.startsWith("/") ? rawAvatar : `/${rawAvatar}`;
  return `${baseOrigin}${normalizedPath}`;
}

const MainLayout = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
  const [isNotificationsOpen, setIsNotificationsOpen] =
    useState<boolean>(false);
  const [isCreateOpen, setIsCreateOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [isSubmittingPost, setIsSubmittingPost] = useState<boolean>(false);
  const [createSourcePathname, setCreateSourcePathname] = useState<string>(pathname);
  const [unreadNotificationsCount, setUnreadNotificationsCount] =
    useState<number>(0);

  const token = useAppSelector((state) => state.auth?.token);
  const user = useAppSelector((state) => state.auth?.user);

  useEffect(() => {
    if (!token) {
      setUnreadNotificationsCount(0);
      return;
    }

    let isCancelled = false;

    const fetchUnreadNotificationsCount = async () => {
      try {
        const response = await api.get("/notifications");
        if (isCancelled) return;

        if (typeof response.data?.unreadCount === "number") {
          setUnreadNotificationsCount(Math.max(0, response.data.unreadCount));
          return;
        }

        const list = Array.isArray(response.data?.notifications)
          ? response.data.notifications
          : [];
        const unreadCount = list.filter(
          (item: { read?: boolean; isRead?: boolean }) =>
            !(item.read ?? item.isRead ?? false),
        ).length;

        setUnreadNotificationsCount(unreadCount);
      } catch (err) {
        if (!isCancelled) {
          console.error("Failed to fetch unread notifications count:", err);
        }
      }
    };

    void fetchUnreadNotificationsCount();

    return () => {
      isCancelled = true;
    };
  }, [token, pathname]);

  useEffect(() => {
    if (!token || user) return;

    let isCancelled = false;

    const syncCurrentUser = async () => {
      try {
        const response = await api.get("/users/");
        const fetchedUser: User | undefined =
          response.data?.user || response.data;
        if (!isCancelled && fetchedUser) {
          dispatch(setAuthUser(fetchedUser));
        }
      } catch (err) {
        console.error("Failed to sync current user in MainLayout:", err);
      }
    };

    syncCurrentUser();

    return () => {
      isCancelled = true;
    };
  }, [token, user, dispatch]);

  useEffect(() => {
    setIsSearchOpen(false);
    setIsNotificationsOpen(false);
    setIsCreateOpen(false);
  }, [pathname]);

  const handleCloseDrawers = () => {
    setIsSearchOpen(false);
    setIsNotificationsOpen(false);
    setIsCreateOpen(false);
  };

  const handleToggleSearch = () => {
    setIsNotificationsOpen(false);
    setIsCreateOpen(false);
    setIsSearchOpen((prev) => !prev);
  };

  const handleToggleNotifications = () => {
    setIsSearchOpen(false);
    setIsCreateOpen(false);
    setIsNotificationsOpen((prev) => !prev);
  };

  const handleOpenCreate = () => {
    setIsSearchOpen(false);
    setIsNotificationsOpen(false);
    setCreateSourcePathname(pathname);
    setIsCreateOpen(true);
  };

  const handleLogoutReset = () => {
    setIsSearchOpen(false);
    setIsNotificationsOpen(false);
    setIsCreateOpen(false);
    setUnreadNotificationsCount(0);
  };

  const handleSelectPostFromNotification = (postId: string) => {
    setIsNotificationsOpen(false);
    navigate("/profile", { state: { openPostId: postId } });
  };

  const handleSubmitPost = async (payload: CreatePostPayload) => {
    if (isSubmittingPost) return;

    setIsSubmittingPost(true);
    try {
      const formData = new FormData();

      if (payload.file) {
        formData.append("image", payload.file);
      }

      if (payload.caption) {
        formData.append("caption", payload.caption);
      }

      const isVideoFile =
        payload.mediaType === "video" ||
        Boolean(payload.file && payload.file.type.startsWith("video/"));

      const createdResponse = await api.post("/posts", formData, {
        headers: isVideoFile ? { "x-media-type": "video" } : undefined,
      });

      const createdPost = createdResponse.data?.post || createdResponse.data;

      if (createdPost) {
        dispatch(prependCreatedPost(createdPost));
      }

      window.dispatchEvent(
        new CustomEvent("post:created", {
          detail: {
            post: createdPost,
            sourcePathname: createSourcePathname,
          },
        }),
      );

      setIsCreateOpen(false);
    } finally {
      setIsSubmittingPost(false);
    }
  };

  const isAnyDrawerOpen = isSearchOpen || isNotificationsOpen;
  const resolvedAvatar = resolveAvatarUrl(user?.avatar);

  return (
    <div className="main-layout">
      <Sidebar
        onOpenSearch={handleToggleSearch}
        onOpenNotifications={handleToggleNotifications}
        onOpenCreate={handleOpenCreate}
        onCloseDrawers={handleCloseDrawers}
        onLogout={handleLogoutReset}
        isSearchOpen={isSearchOpen}
        isNotificationsOpen={isNotificationsOpen}
        isCreateOpen={isCreateOpen}
        isAuthenticated={Boolean(token)}
        currentUserId={user?._id || "me"}
        unreadNotificationsCount={unreadNotificationsCount}
      />

      <div className="main-layout__wrapper">
        <div
          className={`main-layout__stage ${
            isAnyDrawerOpen ? "main-layout__stage--dimmed" : ""
          }`}
          onClick={handleCloseDrawers}
        >
          <Search
            isOpen={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onSelectUser={(selectedUser) => {
              if (selectedUser.isSelf) {
                navigate("/profile");
              } else {
                navigate(`/profile/${selectedUser.id}`);
              }
            }}
          />

          <Notifications
            isOpen={isNotificationsOpen}
            onClose={() => setIsNotificationsOpen(false)}
            onSelectUser={(userId) => navigate(`/profile/${userId}`)}
            onSelectPost={handleSelectPostFromNotification}
            onUnreadCountChange={setUnreadNotificationsCount}
          />

          {isCreateOpen && Boolean(token) && (
            <CreatePost
              isOpen={isCreateOpen}
              username={user?.username || ""}
              avatarSrc={resolvedAvatar}
              onClose={() => setIsCreateOpen(false)}
              onSubmitPost={handleSubmitPost}
            />
          )}

          <main className="main-layout__content">
            <Outlet context={{ searchQuery, setSearchQuery }} />
          </main>
        </div>

        <Footer
          onOpenSearch={handleToggleSearch}
          onOpenNotifications={handleToggleNotifications}
          onOpenCreate={handleOpenCreate}
        />
      </div>
    </div>
  );
};

export default MainLayout;




