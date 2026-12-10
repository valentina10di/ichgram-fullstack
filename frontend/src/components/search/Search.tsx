import { useEffect, useState } from "react";
import api from "../../services/axios";
import closeCircleIcon from "../../assets/icons/close-circle.svg";
import styles from "./Search.module.css";

export interface RecentUserItem {
  id: string;
  username: string;
  fullName?: string;
  avatarUrl: string;
  isSelf?: boolean;
  isFollowing?: boolean;
}

interface BackendSearchUser {
  _id: string;
  username?: string;
  fullName?: string;
  avatar?: string;
  bio?: string;
  isSelf?: boolean;
  isFollowing?: boolean;
}

interface SearchUsersResponse {
  success: boolean;
  usersCount: number;
  users: BackendSearchUser[];
}

interface SearchProps {
  isOpen: boolean;
  onClose: () => void;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  recentUsers?: RecentUserItem[];
  onSelectUser?: (user: RecentUserItem) => void;
}

const RECENT_SEARCH_STORAGE_KEY = "ichgram_recent_search_users";
const MAX_RECENT_USERS = 10;
const DEFAULT_AVATAR_URL = "https://picsum.photos/seed/default-avatar/80/80";

function loadRecentUsersFromStorage(
  fallback: RecentUserItem[],
): RecentUserItem[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCH_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return fallback;
    return parsed as RecentUserItem[];
  } catch {
    return fallback;
  }
}

function saveRecentUsersToStorage(users: RecentUserItem[]): void {
  try {
    localStorage.setItem(RECENT_SEARCH_STORAGE_KEY, JSON.stringify(users));
  } catch {}
}

function renderHighlightedUsername(username: string, query: string) {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) {
    return username;
  }

  const lowerUsername = username.toLowerCase();
  const lowerQuery = trimmedQuery.toLowerCase();
  const matchIndex = lowerUsername.indexOf(lowerQuery);

  if (matchIndex === -1) {
    return username;
  }

  const beforeMatch = username.slice(0, matchIndex);
  const matchedPart = username.slice(
    matchIndex,
    matchIndex + trimmedQuery.length,
  );
  const afterMatch = username.slice(matchIndex + trimmedQuery.length);

  return (
    <>
      {beforeMatch}
      <span className={styles.highlightMatch}>{matchedPart}</span>
      {afterMatch}
    </>
  );
}

export function Search({
  isOpen,
  onClose,
  searchQuery = "",
  onSearchChange,
  recentUsers = [],
  onSelectUser,
}: SearchProps) {
  const [query, setQuery] = useState<string>(searchQuery);
  const [recentList, setRecentList] = useState<RecentUserItem[]>(() =>
    loadRecentUsersFromStorage(recentUsers),
  );
  const [searchResults, setSearchResults] = useState<RecentUserItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>("");

  useEffect(() => {
    setQuery(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (!isOpen) return;

    if (!trimmedQuery) {
      setSearchResults([]);
      setIsLoading(false);
      setErrorMessage("");
      return;
    }

    let isCancelled = false;
    const timerId = window.setTimeout(async () => {
      setIsLoading(true);
      setErrorMessage("");

      try {
        const response = await api.get<SearchUsersResponse>("/search/users", {
          params: { query: trimmedQuery },
        });

        if (isCancelled) return;

        const rawUsers = Array.isArray(response.data?.users)
          ? response.data.users
          : [];

        const mappedUsers: RecentUserItem[] = rawUsers.map((user) => ({
          id: String(user._id),
          username: user.username || "unknown_user",
          fullName: user.fullName || "",
          avatarUrl:
            user.avatar && user.avatar.trim() !== ""
              ? user.avatar
              : DEFAULT_AVATAR_URL,
          isSelf: Boolean(user.isSelf),
          isFollowing: Boolean(user.isFollowing),
        }));

        setSearchResults(mappedUsers);
      } catch (err) {
        if (isCancelled) return;
        console.error("Failed to search users:", err);
        setSearchResults([]);
        setErrorMessage("Failed to load search results");
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }, 300);

    return () => {
      isCancelled = true;
      window.clearTimeout(timerId);
    };
  }, [isOpen, trimmedQuery]);

  const handleInputChange = (nextValue: string) => {
    setQuery(nextValue);
    onSearchChange?.(nextValue);
  };

  const handleSelectUser = (user: RecentUserItem) => {
    setRecentList((prev) => {
      const withoutCurrent = prev.filter((item) => item.id !== user.id);
      const updated = [user, ...withoutCurrent].slice(0, MAX_RECENT_USERS);
      saveRecentUsersToStorage(updated);
      return updated;
    });

    onSelectUser?.(user);
    onClose();
  };

  if (!isOpen) {
    return null;
  }

  const displayedUsers = trimmedQuery ? searchResults : recentList;

  return (
    <aside
      className={styles.drawer}
      role="dialog"
      aria-modal="false"
      aria-labelledby="search-drawer-title"
      onClick={(e) => e.stopPropagation()}
    >
      <div className={styles.topSection}>
        <h2 id="search-drawer-title" className={styles.title}>
          Search
        </h2>

        <div className={styles.inputBox}>
          <input
            id="search-input"
            name="search"
            type="search"
            value={query}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              handleInputChange(e.target.value)
            }
            onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (searchResults.length > 0) {
                  handleSelectUser(searchResults[0]);
                }
              }
            }}
            placeholder="Search"
            aria-label="Search users"
            className={styles.input}
          />
          <button
            type="button"
            onClick={() => handleInputChange("")}
            aria-label="Clear search"
            className={styles.clearButton}
          >
            <img
              src={closeCircleIcon}
              alt=""
              aria-hidden="true"
              className={styles.clearIcon}
            />
          </button>
        </div>
      </div>

      <div className={styles.recentSection}>
        <p className={styles.recentTitle}>
          {trimmedQuery ? "Results" : "Recent"}
        </p>

        {isLoading ? (
          <p className={styles.emptyText}>Searching...</p>
        ) : errorMessage ? (
          <p className={styles.emptyText}>{errorMessage}</p>
        ) : displayedUsers.length === 0 ? (
          <p className={styles.emptyText}>
            {trimmedQuery ? "No users found" : "No recent searches"}
          </p>
        ) : (
          <ul className={styles.recentList}>
            {displayedUsers.map((user) => (
              <li key={user.id} className={styles.recentItem}>
                <button
                  type="button"
                  className={styles.recentButton}
                  onClick={() => handleSelectUser(user)}
                >
                  <img
                    src={user.avatarUrl}
                    alt={`${user.username} avatar`}
                    className={styles.avatar}
                  />
                  <span className={styles.username}>
                    {renderHighlightedUsername(user.username, query)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
