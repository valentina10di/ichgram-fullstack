import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import { useOutletContext } from "react-router-dom";
import { useAppSelector } from "../../redux/hooks";
import { MAX_POST_VIDEO_SECONDS, type FeedPost } from "../../components/post/PostCard";
import {
  PostModal,
  type PostModalAuthorData,
  type PostModalPostData,
} from "../../components/post/PostModal";
import api from "../../services/axios";
import styles from "./ExplorePage.module.css";

interface ExploreOutletContext {
  searchQuery?: string;
}

export interface ExploreFeedItem extends FeedPost {
  authorId?: string;
  backdropColor?: string;
}

interface ExplorePageProps {
  posts?: ExploreFeedItem[];
  searchQuery?: string;
  currentUsername?: string;
  onToggleFollow?: (username: string, nextFollowing: boolean) => void;
  onOpenPost?: (post: ExploreFeedItem) => void;
}

interface BackendExplorePost {
  _id: string;
  postId?: string;
  image?: string;
  mediaUrl?: string;
  posterUrl?: string;
  backdropColor?: string;
  mediaType?: "image" | "video";
  videoDurationSec?: number;
  title?: string;
  caption?: string;
  isFollowing?: boolean;
  likesCount?: number;
  commentsCount?: number;
  createdAt?: string;
  author?: {
    _id?: string;
    id?: string;
    username?: string;
    avatar?: string;
  };
}

interface ExploreFeedResponse {
  success: boolean;
  posts: BackendExplorePost[];
  page: number;
  limit: number;
  totalRemaining: number;
  hasMore: boolean;
}

interface ArrangedTile {
  post: ExploreFeedItem;
  variantClass: string;
}

const PAGE_LIMIT = 12;
const DEFAULT_BACKDROP_COLOR = "#141416";

const TALL_ASPECT_RATIO_THRESHOLD = 0.85;

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/api\/?$/, "");

function resolveMediaUrl(rawUrl: string | undefined | null): string {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return "";
  if (/^(https?:\/\/|data:|blob:)/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith("/uploads/")) {
    return `${API_BASE_URL}${trimmed}`;
  }
  return trimmed;
}

function normalizeBackdropColor(rawColor: string | undefined | null): string {
  const trimmed = (rawColor ?? "").trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_BACKDROP_COLOR;
}

function createSessionSeed(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildAuthorInitials(username?: string): string {
  const source = (username || "U").trim();
  if (!source) return "U";
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function mapExploreToFeedPost(item: BackendExplorePost): ExploreFeedItem {
  const postId = String(item._id || item.postId || "");
  const rawMedia = resolveMediaUrl(item.mediaUrl ?? item.image ?? "");
  const rawPoster = resolveMediaUrl(item.posterUrl ?? "");
  const backdropColor = normalizeBackdropColor(item.backdropColor);
  const isVideo =
    item.mediaType === "video" || /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(rawMedia);

  const rawAuthorId = item.author?._id ?? item.author?.id;

  return {
    id: postId,
    authorId: rawAuthorId ? String(rawAuthorId) : undefined,
    username: item.author?.username || "unknown",
    avatarUrl: resolveMediaUrl(item.author?.avatar ?? ""),
    timeAgo: item.createdAt ? new Date(item.createdAt).toLocaleDateString() : "",
    isFollowing: Boolean(item.isFollowing),
    mediaType: isVideo ? "video" : "image",
    imageUrl: isVideo ? rawPoster || undefined : rawMedia,
    mediaUrl: isVideo ? rawMedia : undefined,
    posterUrl: rawPoster || undefined,
    backdropColor,
    videoDurationSec: item.videoDurationSec,
    imageAlt: item.title || item.caption || "Explore post",
    likesCount: typeof item.likesCount === "number" ? item.likesCount : 0,
    caption: item.caption || item.title || "",
    commentsCount: typeof item.commentsCount === "number" ? item.commentsCount : 0,
  };
}

function isVideoItem(post: ExploreFeedItem): boolean {
  const url = resolveMediaUrl(post.mediaUrl ?? post.imageUrl ?? "");
  return post.mediaType === "video" || /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(url);
}

function getTallSlotClass(index: number): string {
  const positionInDoubleBlock = index % 10;
  if (positionInDoubleBlock === 2) {
    return styles.tileTallRight;
  }
  if (positionInDoubleBlock === 5) {
    return styles.tileTallLeft;
  }
  return "";
}

function arrangePostsForGrid(
  posts: ExploreFeedItem[],
  aspectRatios: Record<string, number>
): ArrangedTile[] {
  const isTallCandidate = (post: ExploreFeedItem): boolean => {
    const ratio = aspectRatios[post.id];
    return typeof ratio === "number" && ratio > 0 && ratio <= TALL_ASPECT_RATIO_THRESHOLD;
  };

  const tallQueue = posts.filter(isTallCandidate);
  const regularQueue = posts.filter((post) => !isTallCandidate(post));
  const usedIds = new Set<string>();
  const result: ArrangedTile[] = [];

  for (let slotIndex = 0; slotIndex < posts.length; slotIndex += 1) {
    const tallClass = getTallSlotClass(slotIndex);

    if (tallClass) {
      const nextTall = tallQueue.find((candidate) => !usedIds.has(candidate.id));
      if (nextTall) {
        usedIds.add(nextTall.id);
        result.push({ post: nextTall, variantClass: tallClass });
        continue;
      }

      const nextRegular = regularQueue.find((candidate) => !usedIds.has(candidate.id));
      if (nextRegular) {
        usedIds.add(nextRegular.id);
        result.push({ post: nextRegular, variantClass: "" });
      }
      continue;
    }

    const nextRegular = regularQueue.find((candidate) => !usedIds.has(candidate.id));
    if (nextRegular) {
      usedIds.add(nextRegular.id);
      result.push({ post: nextRegular, variantClass: "" });
      continue;
    }

    const fallbackTall = tallQueue.find((candidate) => !usedIds.has(candidate.id));
    if (fallbackTall) {
      usedIds.add(fallbackTall.id);
      result.push({ post: fallbackTall, variantClass: "" });
    }
  }

  return result;
}

export function ExplorePage({
  posts: externalPosts,
  searchQuery = "",
  currentUsername: propCurrentUsername = "",
  onToggleFollow,
  onOpenPost,
}: ExplorePageProps) {
  const outletContext = useOutletContext<ExploreOutletContext | null>();
  const activeSearchQuery = searchQuery || outletContext?.searchQuery || "";

  const authUser = useAppSelector((state) => state.auth?.user);
  const currentUserId = String(
    (authUser as { _id?: string; id?: string } | null)?._id ??
      (authUser as { _id?: string; id?: string } | null)?.id ??
      ""
  );
  const currentUsername =
    propCurrentUsername ||
    String((authUser as { username?: string } | null)?.username ?? "");
  const currentUserAvatar = String(
    (authUser as { avatar?: string } | null)?.avatar ?? ""
  );

  const sessionSeedRef = useRef<string>(createSessionSeed());
  const isFetchingRef = useRef<boolean>(false);

  const [apiPosts, setApiPosts] = useState<ExploreFeedItem[]>([]);
  const [nextPageToLoad, setNextPageToLoad] = useState<number | null>(1);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [followedMap, setFollowedMap] = useState<Record<string, boolean>>({});
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [aspectRatios, setAspectRatios] = useState<Record<string, number>>({});

  const sourcePosts = externalPosts ?? apiPosts;

  const registerAspectRatio = useCallback(
    (postId: string, width: number, height: number) => {
      if (!postId || !width || !height) return;
      const ratio = width / height;
      setAspectRatios((prev) => {
        if (prev[postId] === ratio) return prev;
        return { ...prev, [postId]: ratio };
      });
    },
    []
  );

  useEffect(() => {
    if (externalPosts) {
      return;
    }
    sessionSeedRef.current = createSessionSeed();
    isFetchingRef.current = false;
    setApiPosts([]);
    setError(null);
    setSelectedPostId(null);
    setAspectRatios({});
    setIsInitialLoading(true);
    setNextPageToLoad(1);
  }, [externalPosts]);

  useEffect(() => {
    if (externalPosts || nextPageToLoad === null || isFetchingRef.current) {
      return;
    }

    let cancelled = false;
    isFetchingRef.current = true;

    const loadPage = async (pageNum: number) => {
      try {
        const { data } = await api.get<ExploreFeedResponse>("/explore", {
          params: {
            page: pageNum,
            limit: PAGE_LIMIT,
            seed: sessionSeedRef.current,
          },
        });

        if (cancelled) {
          return;
        }

        const mapped = (data.posts ?? []).map(mapExploreToFeedPost);

        setApiPosts((prev) => {
          if (pageNum === 1) {
            return mapped;
          }
          const seen = new Set(prev.map((p) => p.id));
          const uniqueNext = mapped.filter((p) => !seen.has(p.id));
          return [...prev, ...uniqueNext];
        });

        setNextPageToLoad(data.hasMore ? pageNum + 1 : null);
      } catch {
        if (!cancelled) {
          setError("Failed to load the Explore feed.");
          setNextPageToLoad(null);
        }
      } finally {
        if (!cancelled) {
          isFetchingRef.current = false;
          setIsInitialLoading(false);
        }
      }
    };

    void loadPage(nextPageToLoad);

    return () => {
      cancelled = true;
    };
  }, [externalPosts, nextPageToLoad]);

  useEffect(() => {
    setFollowedMap((prev) => {
      const next = { ...prev };
      for (const post of sourcePosts) {
        if (next[post.username] === undefined) {
          next[post.username] = Boolean(post.isFollowing);
        }
      }
      return next;
    });
  }, [sourcePosts]);

  useEffect(() => {
    const handleFollowChanged = (event: Event) => {
      const customEvent = event as CustomEvent<{
        targetUserId?: string;
        isFollowing?: boolean;
      }>;
      const detail = customEvent.detail;
      if (!detail?.targetUserId || typeof detail.isFollowing !== "boolean") {
        return;
      }

      const matchedPost = sourcePosts.find(
        (item) => item.authorId === detail.targetUserId
      );
      if (matchedPost) {
        setFollowedMap((prev) => ({
          ...prev,
          [matchedPost.username]: detail.isFollowing as boolean,
        }));
      }
    };

    window.addEventListener("follow:changed", handleFollowChanged);
    return () => {
      window.removeEventListener("follow:changed", handleFollowChanged);
    };
  }, [sourcePosts]);

  const visiblePosts = useMemo(() => {
    const normalizedQuery = activeSearchQuery.trim().toLowerCase();
    const normalizedCurrentUser = currentUsername.trim().toLowerCase();

    return sourcePosts.filter((post) => {
      if (
        normalizedCurrentUser &&
        post.username.trim().toLowerCase() === normalizedCurrentUser
      ) {
        return false;
      }

      if (normalizedQuery) {
        const matchesUsername = post.username.toLowerCase().includes(normalizedQuery);
        const matchesCaption = (post.caption || "").toLowerCase().includes(normalizedQuery);
        return matchesUsername || matchesCaption;
      }

      return true;
    });
  }, [sourcePosts, activeSearchQuery, currentUsername]);

  const arrangedTiles = useMemo(
    () => arrangePostsForGrid(visiblePosts, aspectRatios),
    [visiblePosts, aspectRatios]
  );

  const selectedFeedPost: ExploreFeedItem | null = useMemo(() => {
    if (!selectedPostId) return null;
    const found = visiblePosts.find((p) => p.id === selectedPostId);
    if (!found) return null;
    return {
      ...found,
      isFollowing: Boolean(followedMap[found.username] ?? found.isFollowing),
    };
  }, [visiblePosts, selectedPostId, followedMap]);

  const modalPostData: PostModalPostData | null = useMemo(() => {
    if (!selectedFeedPost) return null;
    return {
      id: selectedFeedPost.id,
      imageUrl: resolveMediaUrl(
        selectedFeedPost.mediaUrl || selectedFeedPost.imageUrl || ""
      ),
      imageAlt: selectedFeedPost.imageAlt,
      mediaType: selectedFeedPost.mediaType,
      caption: selectedFeedPost.caption,
      timeAgo: selectedFeedPost.timeAgo,
      likesCount: selectedFeedPost.likesCount,
      isLiked: selectedFeedPost.isLiked,
      comments: [],
    };
  }, [selectedFeedPost]);

  const isOwnSelectedPost = Boolean(
    currentUserId &&
      selectedFeedPost?.authorId &&
      currentUserId === selectedFeedPost.authorId
  );

  const modalAuthorData: PostModalAuthorData = useMemo(
    () => ({
      id: selectedFeedPost?.authorId ?? "",
      username: selectedFeedPost?.username ?? "user",
      avatarUrl: resolveMediaUrl(selectedFeedPost?.avatarUrl),
      avatarText: buildAuthorInitials(selectedFeedPost?.username),
      isFollowing: Boolean(selectedFeedPost?.isFollowing),
      canEdit: isOwnSelectedPost,
    }),
    [selectedFeedPost, isOwnSelectedPost]
  );

  const handleFollowClick = async (
    event: MouseEvent<HTMLButtonElement>,
    post: ExploreFeedItem
  ) => {
    event.stopPropagation();
    const currentStatus = Boolean(followedMap[post.username]);
    const nextStatus = !currentStatus;

    setFollowedMap((prev) => ({ ...prev, [post.username]: nextStatus }));
    onToggleFollow?.(post.username, nextStatus);

    if (post.authorId) {
      window.dispatchEvent(
        new CustomEvent("follow:changed", {
          detail: { targetUserId: post.authorId, isFollowing: nextStatus },
        })
      );

      try {
        await api.post(`/explore/follow/${post.authorId}`);
      } catch {
        setFollowedMap((prev) => ({ ...prev, [post.username]: currentStatus }));
        window.dispatchEvent(
          new CustomEvent("follow:changed", {
            detail: { targetUserId: post.authorId, isFollowing: currentStatus },
          })
        );
      }
    }
  };

  const handleCardClick = useCallback(
    async (post: ExploreFeedItem) => {
      setSelectedPostId(post.id);
      onOpenPost?.(post);

      if (post.id) {
        try {
          await api.get(`/explore/posts/${post.id}`);
        } catch {
          // Игнорируем ошибку детализации, если модалка уже открыта
        }
      }
    },
    [onOpenPost]
  );

  const handleCloseModal = useCallback(() => {
    setSelectedPostId(null);
  }, []);

  const handleModalFollowChange = useCallback(
    (nextFollowing: boolean) => {
      if (!selectedFeedPost) return;
      setFollowedMap((prev) => ({
        ...prev,
        [selectedFeedPost.username]: nextFollowing,
      }));
      onToggleFollow?.(selectedFeedPost.username, nextFollowing);

      if (selectedFeedPost.authorId) {
        window.dispatchEvent(
          new CustomEvent("follow:changed", {
            detail: {
              targetUserId: selectedFeedPost.authorId,
              isFollowing: nextFollowing,
            },
          })
        );
      }
    },
    [selectedFeedPost, onToggleFollow]
  );

 return (
    <section className={styles.exploreSection} aria-label="Explore posts">
      <div className={styles.exploreContainer}>
        {error && <p role="alert">{error}</p>}

        {isInitialLoading && arrangedTiles.length === 0 ? (
          <p className={styles.emptyState}>Загрузка постов...</p>
        ) : arrangedTiles.length === 0 ? (
          <p className={styles.emptyState}>
            {activeSearchQuery.trim()
              ? `По запросу «${activeSearchQuery.trim()}» посты не найдены.`
              : "Пока нет доступных постов для просмотра."}
          </p>
        ) : (
          <div className={styles.grid}>
            {arrangedTiles.map(({ post, variantClass }) => {
              const mediaUrl = resolveMediaUrl(post.mediaUrl ?? post.imageUrl);
              const posterUrl = resolveMediaUrl(post.posterUrl);
              const backdropColor = normalizeBackdropColor(post.backdropColor);
              const isVideo = isVideoItem(post);
              const isTooLongVideo =
                isVideo &&
                typeof post.videoDurationSec === "number" &&
                post.videoDurationSec > MAX_POST_VIDEO_SECONDS;
              const isSubscribed = Boolean(followedMap[post.username]);
              const posterStyle = isVideo
                ? ({
                    "--backdrop-color": backdropColor,
                    ...(posterUrl ? { "--poster-bg": `url("${posterUrl}")` } : {}),
                  } as CSSProperties)
                : undefined;

              return (
                <article
                  key={post.id}
                  className={`${styles.tile} ${variantClass}`}
                  onClick={() => {
                    void handleCardClick(post);
                  }}
                  onMouseEnter={(e) => {
                    if (!isVideo || isTooLongVideo) return;
                    const videoEl = e.currentTarget.querySelector("video");
                    videoEl?.play().catch(() => {});
                  }}
                  onMouseLeave={(e) => {
                    if (!isVideo || isTooLongVideo) return;
                    const videoEl = e.currentTarget.querySelector("video");
                    if (videoEl) {
                      videoEl.pause();
                      videoEl.currentTime = 0;
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void handleCardClick(post);
                    }
                  }}
                >
                  {isVideo ? (
                    isTooLongVideo ? (
                      <div className={styles.videoBlocked}>
                        Видео длится {post.videoDurationSec} сек. (лимит{" "}
                        {MAX_POST_VIDEO_SECONDS} сек.)
                      </div>
                    ) : (
                      <div className={styles.videoBackdrop} style={posterStyle}>
                        <span className={styles.videoBadge} aria-label="Video post">
                          ▶ Video
                        </span>
                        <video
                          src={mediaUrl}
                          poster={posterUrl || undefined}
                          muted
                          loop
                          playsInline
                          preload="metadata"
                          onLoadedMetadata={(e) => {
                            registerAspectRatio(
                              post.id,
                              e.currentTarget.videoWidth,
                              e.currentTarget.videoHeight
                            );
                          }}
                          className={styles.mediaVideo}
                        />
                      </div>
                    )
                  ) : (
                    <img
                      src={mediaUrl}
                      alt={post.imageAlt}
                      loading="eager"
                      onLoad={(e) => {
                        registerAspectRatio(
                          post.id,
                          e.currentTarget.naturalWidth,
                          e.currentTarget.naturalHeight
                        );
                      }}
                      className={styles.mediaImage}
                    />
                  )}

                  <div className={styles.tileOverlay}>
                    <span className={styles.authorName}>{post.username}</span>
                    <button
                      type="button"
                      onClick={(e) => void handleFollowClick(e, post)}
                      className={`${styles.followBtn} ${
                        isSubscribed ? styles.followBtnSubscribed : ""
                      }`}
                    >
                      {isSubscribed ? "Following" : "Follow"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <PostModal
          post={modalPostData}
          author={modalAuthorData}
          currentUserId={currentUserId}
          currentUsername={currentUsername}
          currentUserAvatar={currentUserAvatar}
          onClose={handleCloseModal}
          onFollowChange={handleModalFollowChange}
        />
      </div>
    </section>
  );
}

export default ExplorePage;




