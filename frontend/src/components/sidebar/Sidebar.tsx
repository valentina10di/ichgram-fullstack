import { useState, type MouseEvent } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../redux/hooks';
import { logout } from '../../redux/slices/authSlice';
import logoIchgram from '../../assets/ichgram-logo.svg';
import homeIcon from '../../assets/icons/home.svg';
import homeActiveIcon from '../../assets/icons/home-active.svg';
import searchIcon from '../../assets/icons/search.svg';
import activeSearchIcon from '../../assets/icons/active-search.svg';
import exploreIcon from '../../assets/icons/explore.svg';
import exploreActiveIcon from '../../assets/icons/explore-active.svg';
import messangerIcon from '../../assets/icons/messanger.svg';
import messageActiveIcon from '../../assets/icons/message-active.svg';
import notificationIcon from '../../assets/icons/notification.svg';
import activeNotificationIcon from '../../assets/icons/active-notification.svg';
import createIcon from '../../assets/icons/create.svg';
import profileIcon from '../../assets/icons/profile.png';
import logoutIcon from '../../assets/icons/logout.svg';
import logoutActiveIcon from '../../assets/icons/logout-active.svg';
import styles from './Sidebar.module.css';

interface SidebarProps {
  onOpenSearch?: () => void;
  onOpenNotifications?: () => void;
  onOpenCreate?: () => void;
  onCloseDrawers?: () => void;
  onLogout?: () => void;
  isSearchOpen?: boolean;
  isNotificationsOpen?: boolean;
  isCreateOpen?: boolean;
  isAuthenticated?: boolean;
  currentUserId?: string;
  unreadNotificationsCount?: number;
}

const Sidebar = ({
  onOpenSearch,
  onOpenNotifications,
  onOpenCreate,
  onCloseDrawers,
  onLogout,
  isSearchOpen = false,
  isNotificationsOpen = false,
  isAuthenticated,
  isCreateOpen = false,
  unreadNotificationsCount = 0,
}: SidebarProps) => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const reduxToken = useAppSelector((state) => state.auth?.token);
  const [isLogoutActive, setIsLogoutActive] = useState<boolean>(false);

  const isAnyDrawerOpen = isSearchOpen || isNotificationsOpen;

  // Отображаем бейдж только при наличии непрочитанных уведомлений
  const formattedUnreadBadge =
    unreadNotificationsCount > 99 ? '99+' : String(unreadNotificationsCount);

  const hasUserSession =
    typeof isAuthenticated === 'boolean'
      ? isAuthenticated
      : Boolean(
          reduxToken ||
            localStorage.getItem('token') ||
            localStorage.getItem('accessToken')
        );

  const handleNavClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('a')) {
      onCloseDrawers?.();
    }
  };

  const handleCreateClick = () => {
    if (!hasUserSession) {
      onCloseDrawers?.();
      navigate('/login');
      return;
    }

    if (onOpenCreate) {
      onOpenCreate();
      return;
    }

    navigate('/create');
  };

  const handleLogoutClick = () => {
    setIsLogoutActive(true);
    onCloseDrawers?.();
    dispatch(logout());
    localStorage.removeItem('ichgram_token');
    localStorage.removeItem('ichgram_user');
    localStorage.removeItem('token');
    localStorage.removeItem('accessToken');
    onLogout?.();
    navigate('/login', { replace: true });
  };

  return (
    <aside
      className={styles.sidebar}
      aria-label="Main navigation"
      onClick={handleNavClick}
    >
      <div className={styles.inner}>
        <NavLink to="/" className={styles.logoLink} aria-label="ICHGRAM Home">
          <img
            src={logoIchgram}
            alt="ICHGRAM"
            className={styles.logo}
          />
        </NavLink>

        <nav className={styles.nav} aria-label="Primary">
          <ul className={styles.primaryList}>
            <li>
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  isActive && !isAnyDrawerOpen
                    ? `${styles.item} ${styles.itemActive}`
                    : styles.item
                }
              >
                {({ isActive }) => {
                  const showHomeActive = isActive && !isAnyDrawerOpen;
                  return (
                    <>
                      <img
                        src={showHomeActive ? homeActiveIcon : homeIcon}
                        alt=""
                        aria-hidden="true"
                        className={styles.icon}
                      />
                      <span className={styles.label}>Home</span>
                    </>
                  );
                }}
              </NavLink>
            </li>

            <li>
              {onOpenSearch ? (
                <button
                  type="button"
                  aria-pressed={isSearchOpen}
                  className={`${styles.item} ${styles.itemButton} ${
                    isSearchOpen ? styles.itemActive : ''
                  }`}
                  onClick={onOpenSearch}
                >
                  <img
                    src={isSearchOpen ? activeSearchIcon : searchIcon}
                    alt=""
                    aria-hidden="true"
                    className={styles.icon}
                  />
                  <span className={styles.label}>Search</span>
                </button>
              ) : (
                <NavLink
                  to="/search"
                  className={({ isActive }) =>
                    isActive && !isAnyDrawerOpen
                      ? `${styles.item} ${styles.itemActive}`
                      : styles.item
                  }
                >
                  <img src={searchIcon} alt="" aria-hidden="true" className={styles.icon} />
                  <span className={styles.label}>Search</span>
                </NavLink>
              )}
            </li>

            <li>
              <NavLink
                to="/explore"
                className={({ isActive }) =>
                  isActive && !isAnyDrawerOpen
                    ? `${styles.item} ${styles.itemActive}`
                    : styles.item
                }
              >
                {({ isActive }) => {
                  const showExploreActive = isActive && !isAnyDrawerOpen;
                  return (
                    <>
                      <img
                        src={showExploreActive ? exploreActiveIcon : exploreIcon}
                        alt=""
                        aria-hidden="true"
                        className={styles.icon}
                      />
                      <span className={styles.label}>Explore</span>
                    </>
                  );
                }}
              </NavLink>
            </li>

            <li>
              <NavLink
                to="/messages"
                className={({ isActive }) =>
                  isActive && !isAnyDrawerOpen
                    ? `${styles.item} ${styles.itemActive}`
                    : styles.item
                }
              >
                {({ isActive }) => {
                  const showMessageActive = isActive && !isAnyDrawerOpen;
                  return (
                    <>
                      <img
                        src={showMessageActive ? messageActiveIcon : messangerIcon}
                        alt=""
                        aria-hidden="true"
                        className={styles.icon}
                      />
                      <span className={styles.label}>Messages</span>
                    </>
                  );
                }}
              </NavLink>
            </li>

            <li>
              {onOpenNotifications ? (
                <button
                  type="button"
                  aria-pressed={isNotificationsOpen}
                  className={`${styles.item} ${styles.itemButton} ${
                    isNotificationsOpen ? styles.itemActive : ''
                  }`}
                  onClick={onOpenNotifications}
                >
                  <img
                    src={isNotificationsOpen ? activeNotificationIcon : notificationIcon}
                    alt=""
                    aria-hidden="true"
                    className={styles.icon}
                  />
                  <span className={styles.label}>Notifications</span>
                  {unreadNotificationsCount > 0 && (
                    <span className={styles.badge} aria-label={`${unreadNotificationsCount} unread notifications`}>
                      {formattedUnreadBadge}
                    </span>
                  )}
                </button>
              ) : (
                <NavLink
                  to="/notifications"
                  className={({ isActive }) =>
                    isActive && !isAnyDrawerOpen
                      ? `${styles.item} ${styles.itemActive}`
                      : styles.item
                  }
                >
                  <img src={notificationIcon} alt="" aria-hidden="true" className={styles.icon} />
                  <span className={styles.label}>Notifications</span>
                  {unreadNotificationsCount > 0 && (
                    <span className={styles.badge} aria-label={`${unreadNotificationsCount} unread notifications`}>
                      {formattedUnreadBadge}
                    </span>
                  )}
                </NavLink>
              )}
            </li>

            <li>
              <button
                type="button"
                aria-pressed={isCreateOpen}
                className={`${styles.item} ${styles.itemButton} ${
                  isCreateOpen ? `${styles.itemActive} ${styles.createActive}` : ''
                }`}
                onClick={handleCreateClick}
              >
                <img
                  src={createIcon}
                  alt=""
                  aria-hidden="true"
                  className={`${styles.icon} ${isCreateOpen ? styles.createIconActive : ''}`}
                />
                <span className={styles.label}>Create</span>
              </button>
            </li>
          </ul>

          <div className={styles.profileSlot}>
            <NavLink
              to="/profile"
              className={({ isActive }) =>
                isActive && !isAnyDrawerOpen
                  ? `${styles.item} ${styles.profileItem} ${styles.itemActive}`
                  : `${styles.item} ${styles.profileItem}`
              }
            >
              <img
                src={profileIcon}
                alt=""
                aria-hidden="true"
                className={`${styles.icon} ${styles.profileIcon}`}
              />
              <span className={styles.label}>Profile</span>
            </NavLink>

            <button
              type="button"
              aria-pressed={isLogoutActive}
              className={`${styles.item} ${styles.itemButton} ${styles.logoutButton} ${
                isLogoutActive ? styles.itemActive : ''
              }`}
              onPointerDown={() => setIsLogoutActive(true)}
              onPointerUp={() => setIsLogoutActive(false)}
              onPointerLeave={() => setIsLogoutActive(false)}
              onClick={handleLogoutClick}
            >
              <img
                src={isLogoutActive ? logoutActiveIcon : logoutIcon}
                alt=""
                aria-hidden="true"
                className={styles.icon}
              />
              <span className={styles.label}>Logout</span>
            </button>
          </div>
        </nav>
      </div>
    </aside>
  );
};

export default Sidebar;





// import { useState, type MouseEvent } from 'react';
// import { NavLink, useNavigate } from 'react-router-dom';
// import { useAppDispatch, useAppSelector } from '../../redux/hooks';
// import { logout } from '../../redux/slices/authSlice';
// // import { AUTH_TOKEN_KEY } from '../../utils/constants';
// import logoIchgram from '../../assets/ichgram-logo.svg';
// import homeIcon from '../../assets/icons/home.svg';
// import homeActiveIcon from '../../assets/icons/home-active.svg';
// import searchIcon from '../../assets/icons/search.svg';
// import activeSearchIcon from '../../assets/icons/active-search.svg';
// import exploreIcon from '../../assets/icons/explore.svg';
// import exploreActiveIcon from '../../assets/icons/explore-active.svg';
// import messangerIcon from '../../assets/icons/messanger.svg';
// import messageActiveIcon from '../../assets/icons/message-active.svg';
// import notificationIcon from '../../assets/icons/notification.svg';
// import activeNotificationIcon from '../../assets/icons/active-notification.svg';
// import createIcon from '../../assets/icons/create.svg';
// import profileIcon from '../../assets/icons/profile.png';
// import logoutIcon from '../../assets/icons/logout.svg';
// import logoutActiveIcon from '../../assets/icons/logout-active.svg';
// import styles from './Sidebar.module.css';

// interface SidebarProps {
//   onOpenSearch?: () => void;
//   onOpenNotifications?: () => void;
//   onOpenCreate?: () => void;
//   onCloseDrawers?: () => void;
//   onLogout?: () => void;
//   isSearchOpen?: boolean;
//   isNotificationsOpen?: boolean;
//   isCreateOpen?: boolean;
//   isAuthenticated?: boolean;
//   currentUserId?: string;
// }

// const Sidebar = ({
//   onOpenSearch,
//   onOpenNotifications,
//   onOpenCreate,
//   onCloseDrawers,
//   onLogout,
//   isSearchOpen = false,
//   isNotificationsOpen = false,
//   isAuthenticated,
//   isCreateOpen = false,
//   // currentUserId = 'me',
// }: SidebarProps) => {
//   const navigate = useNavigate();
//   const dispatch = useAppDispatch();
//   const reduxToken = useAppSelector((state) => state.auth?.token);
//   const [isLogoutActive, setIsLogoutActive] = useState<boolean>(false);

//   const isAnyDrawerOpen = isSearchOpen || isNotificationsOpen;

//   // const storedToken =
//   //   localStorage.getItem(AUTH_TOKEN_KEY) ||
//   //   localStorage.getItem('token') ||
//   //   localStorage.getItem('accessToken');

//   // const hasUserSession = Boolean(isAuthenticated || reduxToken || storedToken);

//   const hasUserSession =
//     typeof isAuthenticated === 'boolean'
//       ? isAuthenticated
//       : Boolean(
//           reduxToken ||
//             localStorage.getItem('token') ||
//             localStorage.getItem('accessToken')
//         );

//   const handleNavClick = (event: MouseEvent<HTMLElement>) => {
//     const target = event.target as HTMLElement;
//     if (target.closest('a')) {
//       onCloseDrawers?.();
//     }
//   };

//   const handleCreateClick = () => {
//     if (!hasUserSession) {
//       onCloseDrawers?.();
//       navigate('/login');
//       return;
//     }

//     if (onOpenCreate) {
//       onOpenCreate();
//       return;
//     }

//     navigate('/create');
//   };

//   const handleLogoutClick = () => {
//     setIsLogoutActive(true);
//     onCloseDrawers?.();
//     // Сбрасываем user и token в Redux-сторе и удаляем токен через редьюсер authSlice
//     dispatch(logout());
//     // Удаляем токен приложения, данные пользователя и запасные ключи при выходе из аккаунта
//     localStorage.removeItem('ichgram_token');
//     localStorage.removeItem('ichgram_user');
//     localStorage.removeItem('token');
//     localStorage.removeItem('accessToken');
//     onLogout?.();
//     navigate('/login', { replace: true });
//   };

//   // const handleLogoutClick = () => {
//   //   setIsLogoutActive(true);
//   //   onCloseDrawers?.();
//   //   localStorage.removeItem('token');
//   //   localStorage.removeItem('accessToken');
//   //   onLogout?.();
//   //   navigate('/login');
//   // };

//   return (
//     <aside
//       className={styles.sidebar}
//       aria-label="Main navigation"
//       onClick={handleNavClick}
//     >
//       <div className={styles.inner}>
//         <NavLink to="/" className={styles.logoLink} aria-label="ICHGRAM Home">
//           <img
//             src={logoIchgram}
//             alt="ICHGRAM"
//             className={styles.logo}
//           />
//         </NavLink>

//         <nav className={styles.nav} aria-label="Primary">
//           <ul className={styles.primaryList}>
//             <li>
//               <NavLink
//                 to="/"
//                 end
//                 className={({ isActive }) =>
//                   isActive && !isAnyDrawerOpen
//                     ? `${styles.item} ${styles.itemActive}`
//                     : styles.item
//                 }
//               >
//                 {({ isActive }) => {
//                   const showHomeActive = isActive && !isAnyDrawerOpen;
//                   return (
//                     <>
//                       <img
//                         src={showHomeActive ? homeActiveIcon : homeIcon}
//                         alt=""
//                         aria-hidden="true"
//                         className={styles.icon}
//                       />
//                       <span className={styles.label}>Home</span>
//                     </>
//                   );
//                 }}
//               </NavLink>
//             </li>

//             <li>
//               {onOpenSearch ? (
//                 <button
//                   type="button"
//                   aria-pressed={isSearchOpen}
//                   className={`${styles.item} ${styles.itemButton} ${
//                     isSearchOpen ? styles.itemActive : ''
//                   }`}
//                   onClick={onOpenSearch}
//                 >
//                   <img
//                     src={isSearchOpen ? activeSearchIcon : searchIcon}
//                     alt=""
//                     aria-hidden="true"
//                     className={styles.icon}
//                   />
//                   <span className={styles.label}>Search</span>
//                 </button>
//               ) : (
//                 <NavLink
//                   to="/search"
//                   className={({ isActive }) =>
//                     isActive && !isAnyDrawerOpen
//                       ? `${styles.item} ${styles.itemActive}`
//                       : styles.item
//                   }
//                 >
//                   <img src={searchIcon} alt="" aria-hidden="true" className={styles.icon} />
//                   <span className={styles.label}>Search</span>
//                 </NavLink>
//               )}
//             </li>

//             <li>
//               <NavLink
//                 to="/explore"
//                 className={({ isActive }) =>
//                   isActive && !isAnyDrawerOpen
//                     ? `${styles.item} ${styles.itemActive}`
//                     : styles.item
//                 }
//               >
//                 {({ isActive }) => {
//                   const showExploreActive = isActive && !isAnyDrawerOpen;
//                   return (
//                     <>
//                       <img
//                         src={showExploreActive ? exploreActiveIcon : exploreIcon}
//                         alt=""
//                         aria-hidden="true"
//                         className={styles.icon}
//                       />
//                       <span className={styles.label}>Explore</span>
//                     </>
//                   );
//                 }}
//               </NavLink>
//             </li>

//             <li>
//               <NavLink
//                 to="/messages"
//                 className={({ isActive }) =>
//                   isActive && !isAnyDrawerOpen
//                     ? `${styles.item} ${styles.itemActive}`
//                     : styles.item
//                 }
//               >
//                 {({ isActive }) => {
//                   const showMessageActive = isActive && !isAnyDrawerOpen;
//                   return (
//                     <>
//                       <img
//                         src={showMessageActive ? messageActiveIcon : messangerIcon}
//                         alt=""
//                         aria-hidden="true"
//                         className={styles.icon}
//                       />
//                       <span className={styles.label}>Messages</span>
//                     </>
//                   );
//                 }}
//               </NavLink>
//             </li>

//             <li>
//               {onOpenNotifications ? (
//                 <button
//                   type="button"
//                   aria-pressed={isNotificationsOpen}
//                   className={`${styles.item} ${styles.itemButton} ${
//                     isNotificationsOpen ? styles.itemActive : ''
//                   }`}
//                   onClick={onOpenNotifications}
//                 >
//                   <img
//                     src={isNotificationsOpen ? activeNotificationIcon : notificationIcon}
//                     alt=""
//                     aria-hidden="true"
//                     className={styles.icon}
//                   />
//                   <span className={styles.label}>Notifications</span>
//                 </button>
//               ) : (
//                 <NavLink
//                   to="/notifications"
//                   className={({ isActive }) =>
//                     isActive && !isAnyDrawerOpen
//                       ? `${styles.item} ${styles.itemActive}`
//                       : styles.item
//                   }
//                 >
//                   <img src={notificationIcon} alt="" aria-hidden="true" className={styles.icon} />
//                   <span className={styles.label}>Notifications</span>
//                 </NavLink>
//               )}
//             </li>

//             <li>
//               <button
//                 type="button"
//                 aria-pressed={isCreateOpen}
//                 className={`${styles.item} ${styles.itemButton} ${
//                   isCreateOpen ? `${styles.itemActive} ${styles.createActive}` : ''
//                 }`}
//                 onClick={handleCreateClick}
//               >
//                 <img
//                   src={createIcon}
//                   alt=""
//                   aria-hidden="true"
//                   className={`${styles.icon} ${isCreateOpen ? styles.createIconActive : ''}`}
//                 />
//                 <span className={styles.label}>Create</span>
//               </button>
//             </li>
//           </ul>

//           <div className={styles.profileSlot}>
//             <NavLink
//               to="/profile"
//               // to={`/profile/${currentUserId}`}
//               className={({ isActive }) =>
//                 isActive && !isAnyDrawerOpen
//                   ? `${styles.item} ${styles.profileItem} ${styles.itemActive}`
//                   : `${styles.item} ${styles.profileItem}`
//               }
//             >
//               <img
//                 src={profileIcon}
//                 alt=""
//                 aria-hidden="true"
//                 className={`${styles.icon} ${styles.profileIcon}`}
//               />
//               <span className={styles.label}>Profile</span>
//             </NavLink>

//             <button
//               type="button"
//               aria-pressed={isLogoutActive}
//               className={`${styles.item} ${styles.itemButton} ${styles.logoutButton} ${
//                 isLogoutActive ? styles.itemActive : ''
//               }`}
//               onPointerDown={() => setIsLogoutActive(true)}
//               onPointerUp={() => setIsLogoutActive(false)}
//               onPointerLeave={() => setIsLogoutActive(false)}
//               onClick={handleLogoutClick}
//             >
//               <img
//                 src={isLogoutActive ? logoutActiveIcon : logoutIcon}
//                 alt=""
//                 aria-hidden="true"
//                 className={styles.icon}
//               />
//               <span className={styles.label}>Logout</span>
//             </button>
//           </div>
//         </nav>
//       </div>
//     </aside>
//   );
// };

// export default Sidebar;






