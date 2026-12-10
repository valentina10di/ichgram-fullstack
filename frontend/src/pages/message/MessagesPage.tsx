import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type SubmitEvent,
} from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import EmojiPicker, { type EmojiClickData } from "emoji-picker-react";
import api from "../../services/axios";
import { connectSocket, joinChatRoom, socket } from "../../services/socket";
import { useAppDispatch, useAppSelector } from "../../redux/hooks";
import { setAuthUser } from "../../redux/slices/authSlice";
import RoomsPanel, { type RoomItem } from "./RoomsPanel";
import { API_URL } from "../../utils/constants";
import type { User } from "../../types/user.types";
import smileIcon from "../../assets/icons/smileIcon.svg";
import sendIcon from "../../assets/icons/send.svg";
import styles from "./MessagesPage.module.css";

type ChatKind = "direct" | "room";
type ThreadFilter = "all" | ChatKind;

interface ReactionEntry {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

interface MessageEntry {
  id: string;
  sender: string;
  body: string;
  outgoing: boolean;
  avatar: string;
  edited?: boolean;
  reactions: ReactionEntry[];
}

interface ChatThread {
  id: string;
  kind: ChatKind;
  partnerId?: string;
  roomId?: string;
  handle: string;
  subtitle: string;
  previewLabel: string;
  unreadCount?: number;
  dateStamp: string;
  shortDate?: string;
  avatar: string;
  createdBy?: string;
  isSubscribed?: boolean;
  membersCount?: number;
  entries: MessageEntry[];
}

interface BackendChatPartner {
  _id?: string;
  id?: string;
  username?: string;
  fullName?: string;
  avatar?: string;
}

interface BackendLastMessage {
  _id?: string;
  text?: string;
  senderId?: string;
  read?: boolean;
  isEdited?: boolean;
  createdAt?: string;
}

interface BackendConversationItem {
  partner?: BackendChatPartner | string;
  unreadCount?: number;
  lastMessage?: BackendLastMessage;
}

interface MessageRouteState {
  recipientId?: string;
  recipientHandle?: string;
  recipientAvatar?: string;
}

type PickerTarget =
  | { mode: "composer" }
  | { mode: "reaction"; messageId: string }
  | null;

const PEER_AVATAR =
  "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=160&auto=format&fit=crop";
const ROOM_AVATAR =
  "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=160&auto=format&fit=crop";
const OWN_AVATAR =
  "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop";

const QUICK_REACTIONS = ["❤️", "👍", "😂", "😮", "😢", "🙏"];

function resolveMediaUrl(rawSrc?: string, fallback = ""): string {
  if (!rawSrc) return fallback;
  if (
    rawSrc.startsWith("data:") ||
    rawSrc.startsWith("http://") ||
    rawSrc.startsWith("https://") ||
    rawSrc.startsWith("blob:")
  ) {
    return rawSrc;
  }

  const baseOrigin = API_URL.replace(/\/api\/?$/, "");
  const normalizedPath = rawSrc.startsWith("/") ? rawSrc : `/${rawSrc}`;
  return `${baseOrigin}${normalizedPath}`;
}

function formatThreadDate(isoDate?: string): string {
  if (!isoDate) return "Recent chat";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "Recent chat";
  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatShortAge(isoDate?: string): string {
  if (!isoDate) return "";
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "";

  const diffMs = Math.max(0, Date.now() - parsed.getTime());
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} m`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d`;

  const weeks = Math.floor(days / 7);
  return `${weeks} wek`;
}

function mapConversationToThread(
  item: BackendConversationItem,
): ChatThread | null {
  const rawPartner = item.partner;
  const partnerObj =
    typeof rawPartner === "object" && rawPartner !== null ? rawPartner : null;
  const partnerId = String(
    partnerObj?._id ||
      partnerObj?.id ||
      (typeof rawPartner === "string" ? rawPartner : ""),
  );

  if (!partnerId) return null;

  const handle =
    partnerObj?.username?.trim() ||
    partnerObj?.fullName?.trim() ||
    `user_${partnerId.slice(-4)}`;
  const avatar = resolveMediaUrl(partnerObj?.avatar, PEER_AVATAR);
  const unreadCount = Number(item.unreadCount ?? 0);
  const lastText = item.lastMessage?.text?.trim() || "";
  const previewLabel = lastText
    ? lastText
    : unreadCount > 0
      ? `${unreadCount} unread message(s)`
      : "No messages yet";
  const lastCreatedAt = item.lastMessage?.createdAt;

  return {
    id: `dm-${partnerId}`,
    kind: "direct",
    partnerId,
    handle,
    subtitle: `${handle} · ICHgram`,
    previewLabel,
    unreadCount,
    dateStamp: formatThreadDate(lastCreatedAt),
    shortDate: formatShortAge(lastCreatedAt),
    avatar,
    entries: [],
  };
}

function buildThreadPreview(entries: MessageEntry[], fallback: string): string {
  const last = entries[entries.length - 1];
  if (!last) return fallback;
  return last.body;
}

const ACTIVE_THREAD_STORAGE_KEY = "ichgram_active_thread_id";

const MessagesPage = () => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const reduxUser = useAppSelector((state) => state.auth?.user);
  const reduxToken = useAppSelector((state) => state.auth?.token);

  const routeState = (location.state as MessageRouteState | null) ?? null;
  const queryRecipientId = searchParams.get("userId")?.trim() || "";
  const targetRecipientId =
    queryRecipientId || routeState?.recipientId?.trim() || "";
  const stateHandle = routeState?.recipientHandle?.trim() || "";
  const stateAvatar = routeState?.recipientAvatar?.trim() || "";

  const [fetchedUser, setFetchedUser] = useState<User | null>(null);
  const activeUser = reduxUser ?? fetchedUser;

  const currentUserId = String(activeUser?._id || "");
  const accountHandle = activeUser?.username || "user";
  const ownAvatar = resolveMediaUrl(activeUser?.avatar, OWN_AVATAR);

  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [isLoadingThreads, setIsLoadingThreads] = useState<boolean>(true);
  const [threadsError, setThreadsError] = useState<string | null>(null);

  const [threadFilter, setThreadFilter] = useState<ThreadFilter>("all");

  const [draft, setDraft] = useState<string>("");
  const [optionsMenuOpen, setOptionsMenuOpen] = useState<boolean>(false);
  const [roomFormOpen, setRoomFormOpen] = useState<boolean>(false);
  const [roomTitle, setRoomTitle] = useState<string>("");
  const [roomsRefreshTrigger, setRoomsRefreshTrigger] = useState<number>(0);

  const [subscriptionTrigger, setSubscriptionTrigger] = useState<{
    roomId: string;
    seq: number;
  } | null>(null);

  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(
    null,
  );

  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<string>("");

  const [pickerTarget, setPickerTarget] = useState<PickerTarget>(null);

  const composerInputRef = useRef<HTMLInputElement | null>(null);

  const visibleThreads = threads.filter((item) => {
    if (threadFilter === "all") return true;
    return item.kind === threadFilter;
  });

  const activeThread = threads.find((item) => item.id === activeId) ?? null;

  const handleViewGuestProfile = () => {
    const guestId = String(activeThread?.partnerId ?? "").trim();
    if (!guestId) return;

    if (currentUserId && guestId === String(currentUserId).trim()) {
      navigate("/profile");
      return;
    }

    navigate(`/profile/${guestId}`);
  };

  const handleSelectRoom = useCallback((room: RoomItem) => {
    const resolvedAvatar = resolveMediaUrl(room.avatar, ROOM_AVATAR);
    const membersCount = room.membersCount ?? 1;

    if (room.id) {
      joinChatRoom(room.id);
    }

    setThreads((prev) => {
      const existing = prev.find((item) => item.id === room.threadId);
      if (existing) {
        return prev.map((item) =>
          item.id === room.threadId
            ? {
                ...item,
                kind: "room",
                roomId: room.id,
                handle: room.name,
                subtitle:
                  room.description?.trim() ||
                  `${room.name} · Created by @${room.creatorUsername || "user"}`,
                avatar: resolvedAvatar,
                createdBy: room.creatorUsername || item.createdBy,
                membersCount,
              }
            : item,
        );
      }

      const roomThread: ChatThread = {
        id: room.threadId,
        kind: "room",
        roomId: room.id,
        handle: room.name,
        subtitle:
          room.description?.trim() ||
          `${room.name} · Created by @${room.creatorUsername || "user"}`,
        previewLabel: room.description?.trim() || `${membersCount} members`,
        dateStamp: "Room",
        avatar: resolvedAvatar,
        createdBy: room.creatorUsername || "user",
        isSubscribed: room.isOwner,
        membersCount,
        entries: [],
      };

      return [roomThread, ...prev];
    });

    setActiveId(room.threadId);
    setSelectedMessageId(null);
    setEditingMessageId(null);
    setPickerTarget(null);
    setOptionsMenuOpen(false);
  }, []);

  const handleRoomDeleted = useCallback((deletedThreadId: string) => {
    setThreads((prev) => {
      const remaining = prev.filter((item) => item.id !== deletedThreadId);
      setActiveId((currentActive) =>
        currentActive === deletedThreadId
          ? (remaining[0]?.id ?? "")
          : currentActive,
      );
      return remaining;
    });
  }, []);

  const handleRoomAvatarChange = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file || !activeThread || activeThread.kind !== "room") return;

    const previewUrl = URL.createObjectURL(file);
    const targetThreadId = activeThread.id;
    const roomId = activeThread.roomId;

    setThreads((prev) =>
      prev.map((item) =>
        item.id === targetThreadId ? { ...item, avatar: previewUrl } : item,
      ),
    );

    if (roomId) {
      try {
        const formData = new FormData();
        formData.append("avatar", file);
        const res = await api.patch(`/rooms/${roomId}`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        const serverAvatar =
          res.data?.room?.avatar || res.data?.avatar || previewUrl;
        const resolvedServerAvatar = resolveMediaUrl(serverAvatar, previewUrl);

        setThreads((prev) =>
          prev.map((item) =>
            item.id === targetThreadId
              ? { ...item, avatar: resolvedServerAvatar }
              : item,
          ),
        );
        setRoomsRefreshTrigger((prev) => prev + 1);
      } catch (err) {
        console.error("Failed to update room avatar:", err);
      }
    }

    event.target.value = "";
  };

  useEffect(() => {
    if (reduxUser || !reduxToken) return;

    let isCancelled = false;

    const loadCurrentUser = async () => {
      try {
        const res = await api.get("/users/");
        const loaded: User | undefined = res.data?.user || res.data;
        if (!isCancelled && loaded) {
          setFetchedUser(loaded);
          dispatch(setAuthUser(loaded));
        }
      } catch (err) {
        console.error("Failed to load current user in MessagesPage:", err);
      }
    };

    loadCurrentUser();

    return () => {
      isCancelled = true;
    };
  }, [reduxUser, reduxToken, dispatch]);

  useEffect(() => {
    if (!currentUserId) return;
    connectSocket(currentUserId);
  }, [currentUserId]);

  useEffect(() => {
    try {
      if (activeId) {
        localStorage.setItem(ACTIVE_THREAD_STORAGE_KEY, activeId);
      } else {
        localStorage.removeItem(ACTIVE_THREAD_STORAGE_KEY);
      }
    } catch {
      // Игнорируем ошибки доступа к localStorage
    }
  }, [activeId]);

  useEffect(() => {
    if (activeThread?.kind === "room" && activeThread.roomId) {
      joinChatRoom(activeThread.roomId);
    }
  }, [activeThread?.kind, activeThread?.roomId]);

  const loadConversations = useCallback(async () => {
    setIsLoadingThreads(true);
    setThreadsError(null);

    try {
      const response = await api.get("/messages/conversations");
      const rawList: BackendConversationItem[] = Array.isArray(
        response.data?.conversations,
      )
        ? response.data.conversations
        : Array.isArray(response.data)
          ? response.data
          : [];

      const mappedDirectThreads = rawList
        .map(mapConversationToThread)
        .filter((item): item is ChatThread => item !== null);

      setThreads((prev) => {
        const prevMap = new Map(prev.map((t) => [t.id, t]));
        const mergedDirect = mappedDirectThreads.map((item) => {
          const existing = prevMap.get(item.id);
          return existing
            ? {
                ...item,
                handle: existing.handle || item.handle,
                avatar: existing.avatar || item.avatar,
                entries: existing.entries,
                previewLabel:
                  existing.entries.length > 0
                    ? buildThreadPreview(existing.entries, item.previewLabel)
                    : item.previewLabel,
              }
            : item;
        });

        const draftDirects = prev.filter(
          (t) =>
            t.kind === "direct" && !mergedDirect.some((m) => m.id === t.id),
        );
        const localRooms = prev.filter((t) => t.kind === "room");
        return [...draftDirects, ...mergedDirect, ...localRooms];
      });

      setActiveId((prevActiveId) => {
        if (prevActiveId) return prevActiveId;
        if (targetRecipientId) return `dm-${targetRecipientId}`;
        return mappedDirectThreads[0]?.id ?? "";
      });
    } catch (err) {
      console.error("Failed to load conversations:", err);
      setThreadsError("Could not load conversations from server.");
    } finally {
      setIsLoadingThreads(false);
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeId.startsWith("room-")) return;
    const roomId = activeId.replace(/^room-/, "").trim();
    if (!roomId) return;

    const alreadyExists = threads.some(
      (item) => item.id === activeId || item.roomId === roomId,
    );
    if (alreadyExists) return;

    let isCancelled = false;

    const mapRoomToThread = (rawRoom: {
      _id?: string;
      id?: string;
      name?: string;
      description?: string;
      avatar?: string;
      image?: string;
      creator?: { username?: string };
      creatorUsername?: string;
      createdBy?: { username?: string } | string;
      isSubscribed?: boolean;
      isMember?: boolean;
      isOwner?: boolean;
      membersCount?: number;
    }): ChatThread | null => {
      const resolvedId = String(rawRoom._id || rawRoom.id || roomId).trim();
      if (!resolvedId) return null;

      const creatorObj =
        typeof rawRoom.createdBy === "object" && rawRoom.createdBy !== null
          ? rawRoom.createdBy
          : null;
      const creatorUsername = String(
        rawRoom.creator?.username ||
          rawRoom.creatorUsername ||
          creatorObj?.username ||
          "user",
      );
      const name = String(rawRoom.name || `Room ${resolvedId.slice(-4)}`);
      const membersCount = Number(rawRoom.membersCount ?? 1);

      return {
        id: `room-${resolvedId}`,
        kind: "room",
        roomId: resolvedId,
        handle: name,
        subtitle:
          rawRoom.description?.trim() ||
          `${name} · Created by @${creatorUsername}`,
        previewLabel: rawRoom.description?.trim() || `${membersCount} members`,
        dateStamp: "Room",
        avatar: resolveMediaUrl(rawRoom.avatar || rawRoom.image, ROOM_AVATAR),
        createdBy: creatorUsername,
        isSubscribed: Boolean(
          rawRoom.isSubscribed ?? rawRoom.isMember ?? rawRoom.isOwner,
        ),
        membersCount,
        entries: [],
      };
    };

    const loadActiveRoom = async () => {
      try {
        const res = await api.get(`/rooms/${roomId}`);
        const rawRoom = res.data?.room || res.data?.data || res.data;
        const restoredRoom = rawRoom ? mapRoomToThread(rawRoom) : null;

        if (!isCancelled && restoredRoom) {
          setThreads((prev) => {
            if (prev.some((t) => t.id === restoredRoom.id)) return prev;
            return [restoredRoom, ...prev];
          });
          joinChatRoom(restoredRoom.roomId!);
          return;
        }
      } catch {
        // Если /rooms/:roomId не реализован, ищем комнату в общем списке /rooms
      }

      try {
        const listRes = await api.get("/rooms");
        const list = Array.isArray(listRes.data?.rooms)
          ? listRes.data.rooms
          : Array.isArray(listRes.data)
            ? listRes.data
            : [];
        const matched = list.find(
          (r: { _id?: string; id?: string }) =>
            String(r._id || r.id) === roomId,
        );
        const restoredRoom = matched ? mapRoomToThread(matched) : null;

        if (!isCancelled && restoredRoom) {
          setThreads((prev) => {
            if (prev.some((t) => t.id === restoredRoom.id)) return prev;
            return [restoredRoom, ...prev];
          });
          joinChatRoom(restoredRoom.roomId!);
        }
      } catch {
        // Не роняем интерфейс, если список комнат временно недоступен
      }
    };

    loadActiveRoom();

    return () => {
      isCancelled = true;
    };
  }, [activeId, threads]);

  useEffect(() => {
    if (!activeId.startsWith("room-")) return;
    const roomId = activeId.replace(/^room-/, "").trim();
    if (!roomId) return;

    const alreadyExists = threads.some(
      (item) => item.id === activeId || item.roomId === roomId,
    );
    if (alreadyExists) return;

    let isCancelled = false;

    const loadActiveRoom = async () => {
      try {
        const res = await api.get(`/rooms/${roomId}`);
        const rawRoom = res.data?.room || res.data?.data || res.data;
        if (isCancelled || !rawRoom) return;

        const name = String(rawRoom.name || `Room ${roomId.slice(-4)}`);
        const creatorUsername = String(
          rawRoom.creator?.username || rawRoom.creatorUsername || "user",
        );
        const membersCount = Number(rawRoom.membersCount ?? 1);

        const restoredRoom: ChatThread = {
          id: `room-${roomId}`,
          kind: "room",
          roomId,
          handle: name,
          subtitle:
            rawRoom.description?.trim() ||
            `${name} · Created by @${creatorUsername}`,
          previewLabel:
            rawRoom.description?.trim() || `${membersCount} members`,
          dateStamp: "Room",
          avatar: resolveMediaUrl(rawRoom.avatar, ROOM_AVATAR),
          createdBy: creatorUsername,
          isSubscribed: Boolean(rawRoom.isSubscribed ?? rawRoom.isMember),
          membersCount,
          entries: [],
        };

        setThreads((prev) => {
          if (prev.some((t) => t.id === restoredRoom.id)) return prev;
          return [restoredRoom, ...prev];
        });
      } catch {
        // Если отдельный GET /rooms/:roomId ещё не готов, подхватим комнату из RoomsPanel
      }
    };

    loadActiveRoom();

    return () => {
      isCancelled = true;
    };
  }, [activeId, threads]);

  useEffect(() => {
    if (!targetRecipientId || targetRecipientId === currentUserId) return;

    const threadId = `dm-${targetRecipientId}`;
    const fallbackHandle = `user_${targetRecipientId.slice(-4)}`;
    const resolvedHandle = stateHandle || fallbackHandle;
    const resolvedAvatar = resolveMediaUrl(stateAvatar, PEER_AVATAR);

    setThreads((prev) => {
      const existing = prev.find((item) => item.id === threadId);
      if (existing) {
        return prev.map((item) => {
          if (item.id !== threadId) return item;
          const nextHandle = stateHandle || item.handle;
          const nextAvatar = stateAvatar
            ? resolveMediaUrl(stateAvatar, item.avatar)
            : item.avatar;
          return {
            ...item,
            partnerId: targetRecipientId,
            handle: nextHandle,
            subtitle: `${nextHandle} · ICHgram`,
            avatar: nextAvatar,
          };
        });
      }

      const draftThread: ChatThread = {
        id: threadId,
        kind: "direct",
        partnerId: targetRecipientId,
        handle: resolvedHandle,
        subtitle: `${resolvedHandle} · ICHgram`,
        previewLabel: "No messages yet",
        dateStamp: "Just now",
        avatar: resolvedAvatar,
        entries: [],
      };

      return [draftThread, ...prev];
    });

    setActiveId(threadId);
    setSelectedMessageId(null);
    setEditingMessageId(null);
    setPickerTarget(null);
  }, [targetRecipientId, currentUserId, stateHandle, stateAvatar]);

  useEffect(() => {
    if (!targetRecipientId || targetRecipientId === currentUserId) return;
    if (stateHandle && stateAvatar) return;

    let isCancelled = false;

    const loadRecipientProfile = async () => {
      try {
        const res = await api.get(`/users/${targetRecipientId}`);
        const userData: BackendChatPartner | undefined =
          res.data?.user || res.data;
        if (isCancelled || !userData) return;

        const fetchedHandle =
          userData.username?.trim() || userData.fullName?.trim() || "";
        const fetchedAvatar = userData.avatar
          ? resolveMediaUrl(userData.avatar, PEER_AVATAR)
          : "";

        if (!fetchedHandle && !fetchedAvatar) return;

        const threadId = `dm-${targetRecipientId}`;
        setThreads((prev) =>
          prev.map((item) => {
            if (item.id !== threadId) return item;
            const nextHandle = stateHandle || fetchedHandle || item.handle;
            const nextAvatar = stateAvatar
              ? resolveMediaUrl(stateAvatar, item.avatar)
              : fetchedAvatar || item.avatar;
            return {
              ...item,
              handle: nextHandle,
              subtitle: `${nextHandle} · ICHgram`,
              avatar: nextAvatar,
            };
          }),
        );
      } catch {
        // Если профиль по прямому ID недоступен, остаётся ник/аватар из state или fallback
      }
    };

    loadRecipientProfile();

    return () => {
      isCancelled = true;
    };
  }, [targetRecipientId, currentUserId, stateHandle, stateAvatar]);

  useEffect(() => {
    if (
      !activeThread ||
      activeThread.kind !== "direct" ||
      !activeThread.partnerId
    ) {
      return;
    }

    const partnerId = activeThread.partnerId;
    let isCancelled = false;

    if (!currentUserId) return;

    const loadHistory = async () => {
      try {
        const res = await api.get(`/messages/${partnerId}`);

        const rawMessages = Array.isArray(res.data?.messages)
          ? res.data.messages
          : Array.isArray(res.data)
            ? res.data
            : [];

        if (isCancelled) {
          return;
        }

        type RawMessage = {
          _id?: string;
          id?: string;
          text?: string;
          body?: string;
          createdAt?: string;
          senderId?:
            | string
            | {
                _id?: string;
                id?: string;
                username?: string;
                avatar?: string;
              };
          sender?:
            | string
            | {
                _id?: string;
                id?: string;
                username?: string;
                avatar?: string;
              };
          reactions?: RawServerReaction[];
          isEdited?: boolean;
          edited?: boolean;
        };

        const sortedMessages: RawMessage[] = [...rawMessages].sort((a, b) => {
          const timeA = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
          const timeB = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
          return timeA - timeB;
        });

        const mappedEntries: MessageEntry[] = sortedMessages.map(
          (msg: RawMessage, index: number) => {
            const senderIdObj =
              typeof msg.senderId === "object" && msg.senderId !== null
                ? msg.senderId
                : null;

            const senderFieldObj =
              typeof msg.sender === "object" && msg.sender !== null
                ? msg.sender
                : null;

            const resolvedSenderObj = senderIdObj || senderFieldObj;

            const rawSenderId =
              resolvedSenderObj?._id ??
              resolvedSenderObj?.id ??
              (typeof msg.senderId === "string" ? msg.senderId : "") ??
              (typeof msg.sender === "string" ? msg.sender : "");

            const senderIdStr = String(rawSenderId).trim();
            const myIdStr = String(currentUserId ?? "").trim();

            const isCurrentUserSender = Boolean(
              myIdStr && senderIdStr && senderIdStr === myIdStr,
            );

            const outgoing = isCurrentUserSender;

            const senderHandle = outgoing
              ? accountHandle
              : resolvedSenderObj?.username?.trim() || activeThread.handle;

            const entryAvatar = outgoing
              ? ownAvatar
              : resolveMediaUrl(resolvedSenderObj?.avatar, activeThread.avatar);

            return {
              id: String(msg._id || msg.id || `srv-${partnerId}-${index}`),
              sender: senderHandle,
              body: String(msg.text ?? msg.body ?? ""),
              outgoing,
              avatar: entryAvatar,
              edited: Boolean(msg.isEdited ?? msg.edited),
              reactions: formatReactionsForUser(msg.reactions, myIdStr),
            };
          },
        );

        setThreads((prev) =>
          prev.map((thread) => {
            if (thread.id !== activeThread.id) {
              return thread;
            }

            if (mappedEntries.length === 0 && thread.entries.length > 0) {
              return thread;
            }

            return {
              ...thread,
              entries: mappedEntries,
              previewLabel: buildThreadPreview(
                mappedEntries,
                thread.previewLabel,
              ),
            };
          }),
        );
      } catch (err) {
        console.error("Failed to load message history:", err);
      }
    };

    loadHistory();

    return () => {
      isCancelled = true;
    };
  }, [
    activeThread?.id,
    activeThread?.kind,
    activeThread?.partnerId,
    activeThread?.handle,
    activeThread?.avatar,
    currentUserId,
    accountHandle,
    ownAvatar,
  ]);

  useEffect(() => {
    if (!activeThread || activeThread.kind !== "room" || !activeThread.roomId) {
      return;
    }

    const roomId = activeThread.roomId;
    let isCancelled = false;

    const loadRoomHistory = async () => {
      try {
        const res = await api.get(`/rooms/${roomId}/messages`);
        const rawMessages = Array.isArray(res.data?.messages)
          ? res.data.messages
          : Array.isArray(res.data)
            ? res.data
            : [];

        if (isCancelled) return;

        const mappedEntries: MessageEntry[] = rawMessages.map(
          (
            msg: {
              _id?: string;
              id?: string;
              text?: string;
              body?: string;
              sender?:
                | string
                | {
                    _id?: string;
                    id?: string;
                    username?: string;
                    avatar?: string;
                  };
              isEdited?: boolean;
              edited?: boolean;
            },
            index: number,
          ) => {
            const senderObj =
              typeof msg.sender === "object" && msg.sender !== null
                ? msg.sender
                : null;
            const rawSenderId =
              senderObj?._id ??
              senderObj?.id ??
              (typeof msg.sender === "string" ? msg.sender : "");
            const outgoing = Boolean(
              currentUserId &&
              String(rawSenderId).trim() === String(currentUserId).trim(),
            );

            return {
              id: String(msg._id || msg.id || `room-msg-${roomId}-${index}`),
              sender: outgoing
                ? accountHandle
                : senderObj?.username || "member",
              body: String(msg.text ?? msg.body ?? ""),
              outgoing,
              avatar: outgoing
                ? ownAvatar
                : resolveMediaUrl(senderObj?.avatar, activeThread.avatar),
              edited: Boolean(msg.isEdited ?? msg.edited),
              reactions: [],
            };
          },
        );

        setThreads((prev) =>
          prev.map((thread) => {
            if (thread.id !== activeThread.id) return thread;
            if (mappedEntries.length === 0 && thread.entries.length > 0) {
              return thread;
            }
            return {
              ...thread,
              entries: mappedEntries,
              previewLabel: buildThreadPreview(
                mappedEntries,
                thread.previewLabel,
              ),
            };
          }),
        );
      } catch {
        // Если эндпоинт истории комнаты ещё не готов, оставляем локальную ленту без ошибок
      }
    };

    loadRoomHistory();

    return () => {
      isCancelled = true;
    };
  }, [
    activeThread?.id,
    activeThread?.kind,
    activeThread?.roomId,
    activeThread?.avatar,
    currentUserId,
    accountHandle,
    ownAvatar,
  ]);

  useEffect(() => {
    if (!currentUserId) return;

    const extractUserId = (
      raw:
        | string
        | { _id?: string; id?: string; username?: string; avatar?: string }
        | undefined,
    ): string => {
      if (!raw) return "";
      if (typeof raw === "string") return raw;
      return String(raw._id || raw.id || "");
    };

    const extractUsername = (
      raw:
        | string
        | { _id?: string; id?: string; username?: string; avatar?: string }
        | undefined,
    ): string => {
      if (!raw || typeof raw === "string") return "";
      return raw.username?.trim() || "";
    };

    const extractAvatar = (
      raw:
        | string
        | { _id?: string; id?: string; username?: string; avatar?: string }
        | undefined,
    ): string => {
      if (!raw || typeof raw === "string") return "";
      return raw.avatar?.trim() || "";
    };

    const handleReceiveMessage = (payload: {
      message?: {
        _id?: string;
        id?: string;
        text?: string;
        sender?:
          | string
          | { _id?: string; id?: string; username?: string; avatar?: string };
        recipient?:
          | string
          | { _id?: string; id?: string; username?: string; avatar?: string };
      };
      _id?: string;
      id?: string;
      text?: string;
      sender?:
        | string
        | { _id?: string; id?: string; username?: string; avatar?: string };
      recipient?:
        | string
        | { _id?: string; id?: string; username?: string; avatar?: string };
    }) => {
      const msg = payload?.message ?? payload;
      if (!msg) return;

      const senderId = extractUserId(msg.sender);
      const recipientId = extractUserId(msg.recipient);
      if (!senderId || !recipientId) return;

      const isOutgoing = senderId === currentUserId;
      const partnerId = isOutgoing ? recipientId : senderId;
      const threadId = `dm-${partnerId}`;
      const messageId = String(msg._id || msg.id || `ws-${Date.now()}`);
      const text = String(msg.text ?? "");
      if (!text) return;

      const partnerRaw = isOutgoing ? msg.recipient : msg.sender;
      const partnerUsername =
        extractUsername(partnerRaw) || `user_${partnerId.slice(-4)}`;
      const partnerAvatar = resolveMediaUrl(
        extractAvatar(partnerRaw),
        PEER_AVATAR,
      );

      const entrySender = isOutgoing ? accountHandle : partnerUsername;
      const entryAvatar = isOutgoing ? ownAvatar : partnerAvatar;

      const nextEntry: MessageEntry = {
        id: messageId,
        sender: entrySender,
        body: text,
        outgoing: isOutgoing,
        avatar: entryAvatar,
        reactions: [],
      };

      setThreads((prev) => {
        const existing = prev.find((item) => item.id === threadId);

        if (existing) {
          const hasById = existing.entries.some((e) => e.id === messageId);
          if (hasById) {
            return prev.map((item) => {
              if (item.id !== threadId) return item;
              const updatedEntries = item.entries.map((e) =>
                e.id === messageId ? { ...e, body: text } : e,
              );
              return {
                ...item,
                entries: updatedEntries,
                previewLabel: buildThreadPreview(updatedEntries, text),
              };
            });
          }

          const withoutTemp = isOutgoing
            ? existing.entries.filter(
                (e) =>
                  !(e.id.startsWith("msg-") && e.outgoing && e.body === text),
              )
            : existing.entries;

          const nextEntries = [...withoutTemp, nextEntry];

          return prev.map((item) =>
            item.id === threadId
              ? {
                  ...item,
                  partnerId,
                  handle: !isOutgoing ? partnerUsername : item.handle,
                  subtitle: !isOutgoing
                    ? `${partnerUsername} · ICHgram`
                    : item.subtitle,
                  avatar: !isOutgoing ? partnerAvatar : item.avatar,
                  entries: nextEntries,
                  previewLabel: buildThreadPreview(nextEntries, text),
                }
              : item,
          );
        }

        const createdThread: ChatThread = {
          id: threadId,
          kind: "direct",
          partnerId,
          handle: partnerUsername,
          subtitle: `${partnerUsername} · ICHgram`,
          previewLabel: text,
          dateStamp: "Just now",
          avatar: partnerAvatar,
          entries: [nextEntry],
        };

        return [createdThread, ...prev];
      });
    };

    const handleRoomMessage = (payload: {
      message?: {
        _id?: string;
        id?: string;
        room?: string;
        text?: string;
        sender?:
          | string
          | { _id?: string; id?: string; username?: string; avatar?: string };
      };
      _id?: string;
      id?: string;
      room?: string;
      text?: string;
      sender?:
        | string
        | { _id?: string; id?: string; username?: string; avatar?: string };
    }) => {
      const msg = payload?.message ?? payload;
      const roomId = String(msg?.room || "");
      const text = String(msg?.text ?? "");
      if (!roomId || !text) return;

      const threadId = `room-${roomId}`;
      const senderId = extractUserId(msg?.sender);
      const isOutgoing = Boolean(currentUserId && senderId === currentUserId);
      const senderName = isOutgoing
        ? accountHandle
        : extractUsername(msg?.sender) || "member";
      const avatar = isOutgoing
        ? ownAvatar
        : resolveMediaUrl(extractAvatar(msg?.sender), ROOM_AVATAR);
      const messageId = String(msg?._id || msg?.id || `ws-room-${Date.now()}`);

      const nextEntry: MessageEntry = {
        id: messageId,
        sender: senderName,
        body: text,
        outgoing: isOutgoing,
        avatar,
        reactions: [],
      };

      setThreads((prev) =>
        prev.map((item) => {
          if (item.id !== threadId) return item;
          if (item.entries.some((e) => e.id === messageId)) return item;
          const withoutTemp = isOutgoing
            ? item.entries.filter(
                (e) =>
                  !(e.id.startsWith("msg-") && e.outgoing && e.body === text),
              )
            : item.entries;
          const nextEntries = [...withoutTemp, nextEntry];
          return {
            ...item,
            entries: nextEntries,
            previewLabel: buildThreadPreview(nextEntries, text),
          };
        }),
      );
    };

    const handleMessageUpdated = (payload: {
      message?: {
        _id?: string;
        id?: string;
        text?: string;
        isEdited?: boolean;
      };
      _id?: string;
      id?: string;
      text?: string;
      isEdited?: boolean;
    }) => {
      const msg = payload?.message ?? payload;
      const messageId = String(msg?._id || msg?.id || "");
      const nextText = String(msg?.text ?? "");
      if (!messageId || !nextText) return;

      setThreads((prev) =>
        prev.map((thread) => {
          const hasMsg = thread.entries.some((e) => e.id === messageId);
          if (!hasMsg) return thread;
          const nextEntries = thread.entries.map((e) =>
            e.id === messageId
              ? { ...e, body: nextText, edited: msg?.isEdited ?? true }
              : e,
          );
          return {
            ...thread,
            entries: nextEntries,
            previewLabel: buildThreadPreview(nextEntries, thread.previewLabel),
          };
        }),
      );
    };

    const handleMessageDeleted = (payload: {
      deletedMessageId?: string;
      messageId?: string;
    }) => {
      const deletedId = String(
        payload?.deletedMessageId || payload?.messageId || "",
      );
      if (!deletedId) return;

      setThreads((prev) =>
        prev.map((thread) => {
          const hasMsg = thread.entries.some((e) => e.id === deletedId);
          if (!hasMsg) return thread;
          const nextEntries = thread.entries.filter((e) => e.id !== deletedId);
          return {
            ...thread,
            entries: nextEntries,
            previewLabel: buildThreadPreview(nextEntries, "No messages yet"),
          };
        }),
      );
    };

    const handleMessageReaction = (payload: {
      messageId?: string;
      reactions?: MessageEntry["reactions"];
    }) => {
      const targetId = String(payload?.messageId || "");
      if (!targetId || !payload?.reactions) return;

      setThreads((prev) =>
        prev.map((thread) => ({
          ...thread,
          entries: thread.entries.map((entry) =>
            entry.id === targetId
              ? { ...entry, reactions: payload.reactions! }
              : entry,
          ),
        })),
      );
    };

    const handleConversationDeleted = (payload: { withUserId?: string }) => {
      const targetUserId = String(payload?.withUserId || "");
      if (!targetUserId) return;
      const threadId = `dm-${targetUserId}`;

      setThreads((prev) => prev.filter((item) => item.id !== threadId));
      setActiveId((prev) => (prev === threadId ? "" : prev));
    };

    socket.on("receiveMessage", handleReceiveMessage);
    socket.on("roomMessage", handleRoomMessage);
    socket.on("messageUpdated", handleMessageUpdated);
    socket.on("messageDeleted", handleMessageDeleted);
    socket.on("conversationDeleted", handleConversationDeleted);
    socket.on("messageReaction", handleMessageReaction);

    return () => {
      socket.off("receiveMessage", handleReceiveMessage);
      socket.off("roomMessage", handleRoomMessage);
      socket.off("messageUpdated", handleMessageUpdated);
      socket.off("messageDeleted", handleMessageDeleted);
      socket.off("conversationDeleted", handleConversationDeleted);
      socket.off("messageReaction", handleMessageReaction);
    };
  }, [currentUserId, accountHandle, ownAvatar]);

  const canDeleteThread = (thread: ChatThread): boolean => {
    if (thread.kind === "direct") return true;
    return thread.createdBy === accountHandle;
  };

  const canEditMessage = (entry: MessageEntry): boolean => {
    return entry.outgoing;
  };

  const canDeleteMessage = (
    thread: ChatThread,
    entry: MessageEntry,
  ): boolean => {
    if (thread.kind === "direct") return true;
    return entry.outgoing;
  };

  const handleToggleMessageSelection = (messageId: string) => {
    setSelectedMessageId((prev) => {
      const next = prev === messageId ? null : messageId;
      if (next === null) {
        setPickerTarget((current) =>
          current?.mode === "reaction" && current.messageId === messageId
            ? null
            : current,
        );
      }
      return next;
    });
  };

  const handleDeleteThread = async (threadId: string) => {
    const target = threads.find((item) => item.id === threadId);
    if (!target || !canDeleteThread(target)) return;

    try {
      if (target.kind === "direct" && target.partnerId) {
        await api.delete(`/messages/conversation/${target.partnerId}`);
      } else if (target.kind === "room" && target.roomId) {
        await api.delete(`/rooms/${target.roomId}`);
        setRoomsRefreshTrigger((prev) => prev + 1);
      }

      const remaining = threads.filter((item) => item.id !== threadId);
      setThreads(remaining);
      setOptionsMenuOpen(false);

      if (activeId === threadId) {
        setActiveId(remaining[0]?.id ?? "");
        setSelectedMessageId(null);
        setEditingMessageId(null);
        setPickerTarget(null);
      }
    } catch (err) {
      console.error("Failed to delete thread:", err);
    }
  };

  type RawServerReaction = {
    emoji: string;
    userId: string;
  };

  const formatReactionsForUser = (
    rawReactions: RawServerReaction[] | undefined,
    myUserId: string,
  ): MessageEntry["reactions"] => {
    if (!Array.isArray(rawReactions) || rawReactions.length === 0) {
      return [];
    }

    const grouped = new Map<
      string,
      { emoji: string; count: number; reactedByMe: boolean }
    >();

    for (const item of rawReactions) {
      if (!item?.emoji) continue;
      const prev = grouped.get(item.emoji);
      const isMine = String(item.userId) === String(myUserId);

      if (!prev) {
        grouped.set(item.emoji, {
          emoji: item.emoji,
          count: 1,
          reactedByMe: isMine,
        });
      } else {
        grouped.set(item.emoji, {
          emoji: item.emoji,
          count: prev.count + 1,
          reactedByMe: prev.reactedByMe || isMine,
        });
      }
    }

    return Array.from(grouped.values());
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!activeThread) return;

    const recipientId =
      activeThread.kind === "direct" ? activeThread.partnerId : undefined;

    setThreads((prev) =>
      prev.map((thread) => {
        if (thread.id !== activeThread.id) return thread;

        return {
          ...thread,
          entries: thread.entries.map((entry) => {
            if (entry.id !== messageId) return entry;

            const existingIndex = entry.reactions.findIndex(
              (r) => r.emoji === emoji,
            );

            if (existingIndex === -1) {
              return {
                ...entry,
                reactions: [
                  ...entry.reactions,
                  { emoji, count: 1, reactedByMe: true },
                ],
              };
            }

            const current = entry.reactions[existingIndex];
            if (current.reactedByMe) {
              const nextCount = current.count - 1;
              const nextReactions =
                nextCount <= 0
                  ? entry.reactions.filter((_, idx) => idx !== existingIndex)
                  : entry.reactions.map((r, idx) =>
                      idx === existingIndex
                        ? { ...r, count: nextCount, reactedByMe: false }
                        : r,
                    );
              return { ...entry, reactions: nextReactions };
            }

            return {
              ...entry,
              reactions: entry.reactions.map((r, idx) =>
                idx === existingIndex
                  ? { ...r, count: r.count + 1, reactedByMe: true }
                  : r,
              ),
            };
          }),
        };
      }),
    );

    setPickerTarget(null);

    try {
      const response = await api.post(`/messages/item/${messageId}/reaction`, {
        emoji,
        recipientId,
      });

      const serverReactions = response?.data?.reactions;
      if (Array.isArray(serverReactions)) {
        const formatted = formatReactionsForUser(
          serverReactions,
          currentUserId,
        );
        setThreads((prev) =>
          prev.map((thread) => {
            if (thread.id !== activeThread.id) return thread;
            return {
              ...thread,
              entries: thread.entries.map((entry) =>
                entry.id === messageId
                  ? { ...entry, reactions: formatted }
                  : entry,
              ),
            };
          }),
        );
      }
    } catch (error) {
      console.error("Failed to toggle reaction:", error);
    }
  };

  const handleInsertEmojiToDraft = (emojiData: EmojiClickData) => {
    const emoji = emojiData.emoji;
    const input = composerInputRef.current;

    if (input && typeof input.selectionStart === "number") {
      const start = input.selectionStart;
      const end = input.selectionEnd ?? start;
      const nextDraft = draft.slice(0, start) + emoji + draft.slice(end);
      setDraft(nextDraft);
      window.requestAnimationFrame(() => {
        input.focus();
        const caretPos = start + emoji.length;
        input.setSelectionRange(caretPos, caretPos);
      });
    } else {
      setDraft((prev) => `${prev}${emoji}`);
      composerInputRef.current?.focus();
    }

    setPickerTarget(null);
  };

  const handleStartEdit = (entry: MessageEntry) => {
    if (!canEditMessage(entry)) return;
    setEditingMessageId(entry.id);
    setSelectedMessageId(entry.id);
    setEditingText(entry.body);
    setPickerTarget(null);
  };

  const handleCancelEdit = () => {
    setEditingMessageId(null);
    setEditingText("");
  };

  const handleSaveEdit = (messageId: string) => {
    const trimmed = editingText.trim();
    if (!trimmed || !activeThread) return;

    setThreads((prev) =>
      prev.map((thread) => {
        if (thread.id !== activeThread.id) return thread;
        const nextEntries = thread.entries.map((entry) =>
          entry.id === messageId
            ? { ...entry, body: trimmed, edited: true }
            : entry,
        );
        return {
          ...thread,
          entries: nextEntries,
          previewLabel: buildThreadPreview(nextEntries, thread.previewLabel),
        };
      }),
    );

    setEditingMessageId(null);
    setEditingText("");
  };

  const handleEditKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    messageId: string,
  ) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleSaveEdit(messageId);
    } else if (event.key === "Escape") {
      event.preventDefault();
      handleCancelEdit();
    }
  };

  const handleDeleteMessage = (messageId: string) => {
    if (!activeThread) return;
    const targetEntry = activeThread.entries.find(
      (item) => item.id === messageId,
    );
    if (!targetEntry || !canDeleteMessage(activeThread, targetEntry)) return;

    if (editingMessageId === messageId) {
      handleCancelEdit();
    }
    if (selectedMessageId === messageId) {
      setSelectedMessageId(null);
    }
    if (
      pickerTarget?.mode === "reaction" &&
      pickerTarget.messageId === messageId
    ) {
      setPickerTarget(null);
    }

    setThreads((prev) =>
      prev.map((thread) => {
        if (thread.id !== activeThread.id) return thread;
        const nextEntries = thread.entries.filter(
          (entry) => entry.id !== messageId,
        );
        return {
          ...thread,
          entries: nextEntries,
          previewLabel: buildThreadPreview(nextEntries, "No messages yet"),
        };
      }),
    );
  };

  const handleSubmitMessage = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !activeThread) return;

    const targetThreadId = activeThread.id;
    const recipientId = activeThread.partnerId;
    const roomId = activeThread.roomId;
    const tempId = `msg-${Date.now()}`;

    const optimisticEntry: MessageEntry = {
      id: tempId,
      sender: accountHandle,
      body: text,
      outgoing: true,
      avatar: ownAvatar,
      reactions: [],
    };

    setThreads((prev) =>
      prev.map((item) =>
        item.id === targetThreadId
          ? {
              ...item,
              previewLabel: text,
              entries: [...item.entries, optimisticEntry],
            }
          : item,
      ),
    );
    setDraft("");
    setPickerTarget(null);

    if (activeThread.kind === "room" && roomId) {
      try {
        const response = await api.post(`/rooms/${roomId}/messages`, { text });
        const saved =
          response.data?.message || response.data?.data || response.data;
        const savedId = String(saved?._id || saved?.id || tempId);
        const savedText = String(saved?.text ?? text);

        setThreads((prev) =>
          prev.map((item) => {
            if (item.id !== targetThreadId) return item;
            const nextEntries = item.entries.map((entry) =>
              entry.id === tempId
                ? { ...entry, id: savedId, body: savedText }
                : entry,
            );
            return {
              ...item,
              previewLabel: buildThreadPreview(nextEntries, savedText),
              entries: nextEntries,
            };
          }),
        );
      } catch {
        // Если эндпоинт сообщений комнаты ещё не готов, оставляем оптимистичное сообщение
      }
      return;
    }

    if (activeThread.kind !== "direct" || !recipientId) return;

    try {
      const response = await api.post(`/messages/${recipientId}`, { text });
      const saved =
        response.data?.message || response.data?.data || response.data;
      const savedId = String(saved?._id || saved?.id || tempId);
      const savedText = String(saved?.text ?? text);

      setThreads((prev) =>
        prev.map((item) => {
          if (item.id !== targetThreadId) return item;
          const nextEntries = item.entries.map((entry) =>
            entry.id === tempId
              ? { ...entry, id: savedId, body: savedText }
              : entry,
          );
          return {
            ...item,
            previewLabel: buildThreadPreview(nextEntries, savedText),
            entries: nextEntries,
          };
        }),
      );
    } catch (err) {
      console.error("Failed to send message:", err);
      setThreads((prev) =>
        prev.map((item) => {
          if (item.id !== targetThreadId) return item;
          const rolledBack = item.entries.filter(
            (entry) => entry.id !== tempId,
          );
          return {
            ...item,
            previewLabel: buildThreadPreview(rolledBack, "No messages yet"),
            entries: rolledBack,
          };
        }),
      );
      setDraft(text);
    }
  };

  const activeCanDelete = activeThread ? canDeleteThread(activeThread) : false;
  const isRoomActive = activeThread?.kind === "room";

  const handleCreateRoom = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanTitle = roomTitle.trim();
    if (!cleanTitle) return;

    let roomId = `room-${Date.now()}`;
    let resolvedAvatar = ROOM_AVATAR;

    try {
      const res = await api.post("/rooms", { name: cleanTitle });
      const createdRoom = res.data?.room || res.data?.data || res.data;
      if (createdRoom?._id || createdRoom?.id) {
        roomId = String(createdRoom._id || createdRoom.id);
      }
      if (createdRoom?.avatar) {
        resolvedAvatar = resolveMediaUrl(createdRoom.avatar, ROOM_AVATAR);
      }
      setRoomsRefreshTrigger((prev) => prev + 1);
    } catch {
      // Если эндпоинт создания комнаты ещё не готов, создаём комнату локально
    }

    const threadId = `room-${roomId}`;
    const created: ChatThread = {
      id: threadId,
      kind: "room",
      roomId,
      handle: cleanTitle,
      subtitle: `${cleanTitle} · Created by @${accountHandle}`,
      previewLabel: "1 member",
      dateStamp: "Room",
      shortDate: "Just now",
      avatar: resolvedAvatar,
      createdBy: accountHandle,
      isSubscribed: true,
      membersCount: 1,
      entries: [],
    };

    setThreads((prev) => [created, ...prev]);
    setActiveId(threadId);
    setRoomTitle("");
    setRoomFormOpen(false);
    setOptionsMenuOpen(false);
  };

  return (
    <section className={styles.wrapper} aria-label="Messages">
      <aside className={styles.listPane}>
        <div className={styles.listHeader}>
          <h1 className={styles.accountTitle}>{accountHandle}</h1>

          <div className={styles.headerActions}>
            <button
              type="button"
              className={styles.moreOptionsBtn}
              aria-label="Chat options"
              aria-expanded={optionsMenuOpen}
              onClick={() => setOptionsMenuOpen((prev) => !prev)}
            >
              •••
            </button>

            {optionsMenuOpen && (
              <div className={styles.optionsPopover} role="menu">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={threadFilter === "all"}
                  className={`${styles.optionsMenuItem} ${
                    threadFilter === "all" ? styles.optionsMenuItemActive : ""
                  }`}
                  onClick={() => {
                    setThreadFilter("all");
                    setRoomFormOpen(false);
                    setOptionsMenuOpen(false);
                  }}
                >
                  All {threadFilter === "all" ? "✓" : ""}
                </button>

                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={threadFilter === "direct"}
                  className={`${styles.optionsMenuItem} ${
                    threadFilter === "direct"
                      ? styles.optionsMenuItemActive
                      : ""
                  }`}
                  onClick={() => {
                    setThreadFilter("direct");
                    setRoomFormOpen(false);
                    setOptionsMenuOpen(false);
                  }}
                >
                  Direct {threadFilter === "direct" ? "✓" : ""}
                </button>

                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={threadFilter === "room"}
                  className={`${styles.optionsMenuItem} ${
                    threadFilter === "room" ? styles.optionsMenuItemActive : ""
                  }`}
                  onClick={() => {
                    setThreadFilter("room");
                    setOptionsMenuOpen(false);
                  }}
                >
                  Rooms {threadFilter === "room" ? "✓" : ""}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  className={styles.optionsMenuItem}
                  onClick={() => {
                    setThreadFilter("room");
                    setRoomFormOpen(true);
                    setOptionsMenuOpen(false);
                  }}
                >
                  Create room
                </button>

                {activeThread && activeCanDelete && (
                  <button
                    type="button"
                    role="menuitem"
                    className={`${styles.optionsMenuItem} ${styles.optionsMenuDanger}`}
                    onClick={() => handleDeleteThread(activeThread.id)}
                  >
                    {activeThread.kind === "room"
                      ? "Delete room"
                      : "Delete chat"}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {roomFormOpen && (
          <form className={styles.roomCreator} onSubmit={handleCreateRoom}>
            <input
              type="text"
              className={styles.roomNameInput}
              placeholder="Interest room name..."
              value={roomTitle}
              onChange={(e) => setRoomTitle(e.target.value)}
              autoFocus
            />
            <button
              type="submit"
              className={styles.roomCreateBtn}
              disabled={!roomTitle.trim()}
            >
              Add
            </button>
          </form>
        )}

        {threadFilter === "room" ? (
          <RoomsPanel
            mode="list"
            currentUserId={currentUserId}
            accountHandle={accountHandle}
            ownAvatar={ownAvatar}
            activeThreadId={activeId}
            activeRoomId={activeThread?.roomId}
            roomsRefreshTrigger={roomsRefreshTrigger}
            onSelectRoom={handleSelectRoom}
            onRoomDeleted={handleRoomDeleted}
            fallbackAvatar={ROOM_AVATAR}
            subscriptionTrigger={subscriptionTrigger}
            onRoomSubscriptionSynced={({
              roomId,
              isSubscribed,
              membersCount,
            }) => {
              const targetThreadId = `room-${roomId}`;
              setThreads((prev) =>
                prev.map((item) =>
                  item.id === targetThreadId
                    ? { ...item, isSubscribed, membersCount }
                    : item,
                ),
              );
            }}
          />
        ) : isLoadingThreads ? (
          <div className={styles.emptyState}>
            <p className={styles.emptyText}>Loading conversations...</p>
          </div>
        ) : threadsError ? (
          <div className={styles.emptyState}>
            <p className={styles.emptyText}>{threadsError}</p>
          </div>
        ) : visibleThreads.length === 0 ? (
          <div className={styles.emptyState}>
            <p className={styles.emptyText}>No conversations yet.</p>
          </div>
        ) : (
          <ul className={styles.threadList}>
            {visibleThreads.map((item) => {
              const selected = activeThread?.id === item.id;

              return (
                <li key={item.id} className={styles.threadItem}>
                  <button
                    type="button"
                    className={`${styles.threadRow} ${
                      selected ? styles.threadRowSelected : ""
                    }`}
                    onClick={() => {
                      setActiveId(item.id);
                      setSelectedMessageId(null);
                      setEditingMessageId(null);
                      setPickerTarget(null);
                      setOptionsMenuOpen(false);
                    }}
                  >
                    <img
                      src={item.avatar}
                      alt={item.handle}
                      className={styles.listAvatar}
                    />
                    <div className={styles.threadInfo}>
                      <span className={styles.threadName}>{item.handle}</span>
                      <span className={styles.threadMeta}>
                        <span className={styles.threadPreviewText}>
                          {item.previewLabel}
                        </span>
                        {item.shortDate && (
                          <span className={styles.threadDate}>
                            · {item.shortDate}
                          </span>
                        )}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <div className={styles.chatPane}>
        {activeThread ? (
          <>
            <header className={styles.chatHeader}>
              <div className={styles.chatHeaderMain}>
                <img
                  src={activeThread.avatar}
                  alt={activeThread.handle}
                  className={styles.headerAvatar}
                />
                <span className={styles.headerName}>{activeThread.handle}</span>
              </div>
            </header>

            <div className={styles.scrollArea}>
              <div className={styles.profileCard}>
                {isRoomActive ? (
                  <label title="Upload room image">
                    <img
                      src={activeThread.avatar}
                      alt={activeThread.handle}
                      className={styles.heroAvatar}
                    />
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={handleRoomAvatarChange}
                    />
                  </label>
                ) : (
                  <img
                    src={activeThread.avatar}
                    alt={activeThread.handle}
                    className={styles.heroAvatar}
                  />
                )}

                <h2 className={styles.heroName}>{activeThread.handle}</h2>
                <p className={styles.heroSubline}>{activeThread.subtitle}</p>

                {isRoomActive ? (
                  <button
                    type="button"
                    className={styles.profileBtn}
                    onClick={() => {
                      if (!activeThread?.roomId) return;
                      setSubscriptionTrigger((prev) => ({
                        roomId: activeThread.roomId!,
                        seq: (prev?.seq ?? 0) + 1,
                      }));
                    }}
                  >
                    {activeThread.isSubscribed ? "Subscribed" : "Subscribe"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={styles.profileBtn}
                    onClick={handleViewGuestProfile}
                  >
                    View profile
                  </button>
                )}

                <span className={styles.dateCaption}>
                  {isRoomActive
                    ? `${activeThread.membersCount ?? 1} members`
                    : activeThread.dateStamp}
                </span>
              </div>

              <div className={styles.messagesStream}>
                {activeThread.entries.map((entry) => {
                  const isEditing = editingMessageId === entry.id;
                  const showEdit = canEditMessage(entry) && !isEditing;
                  const showDelete = canDeleteMessage(activeThread, entry);
                  const isToolbarOpen =
                    selectedMessageId === entry.id ||
                    isEditing ||
                    (pickerTarget?.mode === "reaction" &&
                      pickerTarget.messageId === entry.id);
                  const isReactionPickerOpen =
                    pickerTarget?.mode === "reaction" &&
                    pickerTarget.messageId === entry.id;

                  const bubbleClassName = isEditing
                    ? styles.bubbleEditing
                    : entry.outgoing
                      ? styles.bubbleOutgoing
                      : styles.bubbleIncoming;

                  const bubbleWithReactionsClass =
                    entry.reactions.length > 0 && !isEditing
                      ? `${bubbleClassName} ${styles.bubbleHasReactions}`
                      : bubbleClassName;

                  return (
                    <div
                      key={entry.id}
                      className={`${styles.messageLine} ${
                        entry.outgoing
                          ? styles.messageLineOutgoing
                          : styles.messageLineIncoming
                      } ${isToolbarOpen ? styles.messageLineActive : ""}`}
                    >
                      {!entry.outgoing && (
                        <img
                          src={entry.avatar}
                          alt={entry.sender}
                          className={styles.miniAvatarIncoming}
                        />
                      )}

                      <div className={styles.messageColumn}>
                        <div className={styles.bubbleSurface}>
                          <div
                            className={bubbleWithReactionsClass}
                            onClick={() => {
                              if (isEditing) return;
                              handleToggleMessageSelection(entry.id);
                            }}
                          >
                            {isEditing ? (
                              <div className={styles.editBox}>
                                <input
                                  type="text"
                                  className={styles.editInput}
                                  value={editingText}
                                  onChange={(e) =>
                                    setEditingText(e.target.value)
                                  }
                                  onKeyDown={(e) =>
                                    handleEditKeyDown(e, entry.id)
                                  }
                                  aria-label="Edit message"
                                  autoFocus
                                />
                                <div className={styles.editActions}>
                                  <button
                                    type="button"
                                    className={styles.editSaveBtn}
                                    onClick={() => handleSaveEdit(entry.id)}
                                    disabled={!editingText.trim()}
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    className={styles.editCancelBtn}
                                    onClick={handleCancelEdit}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <p className={styles.bubbleText}>
                                  {entry.body}
                                </p>
                              </>
                            )}
                          </div>

                          {entry.reactions.length > 0 && !isEditing && (
                            <div className={styles.reactionsRow}>
                              {entry.reactions.map((reaction) => (
                                <button
                                  key={reaction.emoji}
                                  type="button"
                                  className={`${styles.reactionBadge} ${
                                    reaction.reactedByMe
                                      ? styles.reactionBadgeActive
                                      : ""
                                  }`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleReaction(
                                      entry.id,
                                      reaction.emoji,
                                    );
                                  }}
                                >
                                  <span>{reaction.emoji}</span>
                                  <span>{reaction.count}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className={styles.messageToolbar}>
                          <div className={styles.quickReactionsGroup}>
                            {QUICK_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                className={styles.quickReactionBtn}
                                aria-label={`React with ${emoji}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleReaction(entry.id, emoji);
                                }}
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            className={styles.actionChip}
                            aria-label="More emoji reactions"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedMessageId(entry.id);
                              setPickerTarget((prev) =>
                                prev?.mode === "reaction" &&
                                prev.messageId === entry.id
                                  ? null
                                  : { mode: "reaction", messageId: entry.id },
                              );
                            }}
                          >
                            <img
                              src={smileIcon}
                              alt=""
                              aria-hidden="true"
                              className={styles.reactionChipIcon}
                            />
                            <span>+</span>
                          </button>

                          {showEdit && (
                            <button
                              type="button"
                              className={styles.actionChip}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStartEdit(entry);
                              }}
                            >
                              Edit
                            </button>
                          )}

                          {showDelete && (
                            <button
                              type="button"
                              className={`${styles.actionChip} ${styles.deleteChip}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteMessage(entry.id);
                              }}
                            >
                              Delete
                            </button>
                          )}
                        </div>

                        {isReactionPickerOpen && (
                          <div
                            className={styles.inlineEmojiPopover}
                            role="dialog"
                            aria-label="Choose reaction emoji"
                          >
                            <EmojiPicker
                              onEmojiClick={(emojiData) =>
                                handleToggleReaction(entry.id, emojiData.emoji)
                              }
                              width="100%"
                              height={250}
                              previewConfig={{ showPreview: false }}
                            />
                          </div>
                        )}
                      </div>

                      {entry.outgoing && (
                        <img
                          src={entry.avatar}
                          alt={entry.sender}
                          className={styles.miniAvatarOutgoing}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <form className={styles.inputBar} onSubmit={handleSubmitMessage}>
              {pickerTarget?.mode === "composer" && (
                <div
                  className={styles.composerEmojiPopover}
                  role="dialog"
                  aria-label="Emoji picker"
                >
                  <EmojiPicker
                    onEmojiClick={handleInsertEmojiToDraft}
                    width="100%"
                    height={270}
                    previewConfig={{ showPreview: false }}
                  />
                </div>
              )}

              <div className={styles.inputFieldWrap}>
                <button
                  type="button"
                  className={styles.emojiTriggerBtn}
                  aria-label="Insert emoji"
                  aria-pressed={pickerTarget?.mode === "composer"}
                  onClick={() =>
                    setPickerTarget((prev) =>
                      prev?.mode === "composer" ? null : { mode: "composer" },
                    )
                  }
                >
                  <img
                    src={smileIcon}
                    alt=""
                    aria-hidden="true"
                    className={styles.smileIcon}
                  />
                </button>

                <input
                  id="message-input"
                  name="message"
                  ref={composerInputRef}
                  type="text"
                  className={styles.messageInput}
                  placeholder="Write message"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />

                <button
                  type="submit"
                  className={styles.sendButton}
                  aria-label="Send message"
                  disabled={!draft.trim()}
                >
                  <img
                    src={sendIcon}
                    alt=""
                    aria-hidden="true"
                    className={styles.sendIcon}
                  />
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className={styles.emptyState}>
            <p className={styles.emptyText}>
              Select a chat or room to start messaging.
            </p>
          </div>
        )}
      </div>
    </section>
  );
};

export default MessagesPage;
