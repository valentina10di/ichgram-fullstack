import {
  useCallback,
  useEffect,
  useState,
  type ChangeEvent,
  type SyntheticEvent,
} from "react";
import api from "../../services/axios";
import { socket } from "../../services/socket";
import styles from "./MessagesPage.module.css";

export interface RoomMessageItem {
  id: string;
  sender: string;
  body: string;
  outgoing: boolean;
  avatar: string;
  edited?: boolean;
}

export interface RoomItem {
  id: string;
  threadId: string;
  name: string;
  description?: string;
  creatorUsername: string;
  membersCount: number;
  isOwner: boolean;
  isSubscribed?: boolean;
  avatar: string;
  shortDate?: string;
}

interface RoomsPanelProps {
  mode: "list" | "thread";
  currentUserId: string;
  accountHandle: string;
  ownAvatar: string;
  activeThreadId: string;
  activeRoomId?: string;
  onSelectRoom: (room: RoomItem) => void;
  onRoomDeleted?: (threadId: string) => void;
  fallbackAvatar: string;
  roomsRefreshTrigger?: number;
  subscriptionTrigger?: { roomId: string; seq: number } | null;
  onRoomSubscriptionSynced?: (payload: {
    roomId: string;
    isSubscribed: boolean;
    membersCount: number;
  }) => void;
}

interface BackendRoomCreator {
  _id?: string;
  id?: string;
  username?: string;
  fullName?: string;
  avatar?: string;
}

interface BackendRoomRaw {
  _id: string;
  name: string;
  description?: string;
  avatar?: string;
  image?: string;
  createdAt?: string;
  createdBy?: BackendRoomCreator | string;
  isOwner?: boolean;
  isSubscribed?: boolean;
  membersCount?: number;
}

interface BackendRoomMessageRaw {
  _id?: string;
  id?: string;
  room?: string;
  text?: string;
  sender?: BackendRoomCreator | string;
  isEdited?: boolean;
}

function appendCacheBust(url: string): string {
  if (!url) return "";
  if (
    url.startsWith("blob:") ||
    url.startsWith("data:") ||
    url.includes("t=")
  ) {
    return url;
  }
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}t=${Date.now()}`;
}

function resolveRoomMediaUrl(
  rawSrc: string | undefined,
  fallback: string,
): string {
  const cleanSrc = typeof rawSrc === "string" ? rawSrc.trim() : "";
  if (!cleanSrc) return fallback;
  if (
    cleanSrc.startsWith("data:") ||
    cleanSrc.startsWith("http://") ||
    cleanSrc.startsWith("https://") ||
    cleanSrc.startsWith("blob:")
  ) {
    return cleanSrc;
  }

  const baseUrl = String(api.defaults.baseURL || "").replace(/\/api\/?$/, "");
  const normalizedPath = cleanSrc.startsWith("/") ? cleanSrc : `/${cleanSrc}`;
  return baseUrl ? `${baseUrl}${normalizedPath}` : normalizedPath;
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

function mapBackendRoom(
  room: BackendRoomRaw,
  fallbackAvatar: string,
): RoomItem {
  const creatorObj =
    typeof room.createdBy === "object" && room.createdBy !== null
      ? room.createdBy
      : null;
  const roomId = String(room._id);
  const rawAvatar = room.avatar || room.image || "";
  const roomAvatar = resolveRoomMediaUrl(rawAvatar, fallbackAvatar);

  return {
    id: roomId,
    threadId: `room-${roomId}`,
    name: room.name,
    description: room.description,
    creatorUsername: creatorObj?.username || "user",
    membersCount: room.membersCount ?? 1,
    isOwner: Boolean(room.isOwner),
    isSubscribed: Boolean(room.isSubscribed ?? room.isOwner),
    avatar: roomAvatar,
    shortDate: formatShortAge(room.createdAt),
  };
}

const RoomsPanel = ({
  mode,
  currentUserId,
  accountHandle,
  ownAvatar,
  activeThreadId,
  activeRoomId,
  onSelectRoom,
  onRoomDeleted,
  fallbackAvatar,
  roomsRefreshTrigger = 0,
  subscriptionTrigger,
  onRoomSubscriptionSynced,
}: RoomsPanelProps) => {
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState<boolean>(false);
  const [roomsError, setRoomsError] = useState<string | null>(null);

  const [, setMessages] = useState<RoomMessageItem[]>([]);
  const [, setDraft] = useState<string>("");
  const [, setIsSending] = useState<boolean>(false);

  const fetchRooms = useCallback(async () => {
    setIsLoadingRooms(true);
    setRoomsError(null);
    try {
      const res = await api.get("/rooms");
      const rawList: BackendRoomRaw[] = Array.isArray(res.data?.rooms)
        ? res.data.rooms
        : Array.isArray(res.data)
          ? res.data
          : [];

      const mapped = rawList.map((room) =>
        mapBackendRoom(room, fallbackAvatar),
      );
      setRooms(mapped);
    } catch (err) {
      console.error("Failed to fetch rooms:", err);
      setRoomsError("Could not load rooms.");
    } finally {
      setIsLoadingRooms(false);
    }
  }, [fallbackAvatar]);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms, roomsRefreshTrigger]);

  useEffect(() => {
    if (!activeThreadId || !activeThreadId.startsWith("room-")) return;
    if (rooms.length === 0) return;

    const matchedRoom = rooms.find((item) => item.threadId === activeThreadId);
    if (!matchedRoom) return;

    onSelectRoom(matchedRoom);
  }, [activeThreadId, rooms, onSelectRoom]);


  useEffect(() => {
    const onRoomCreated = (
      payload: BackendRoomRaw | { room?: BackendRoomRaw },
    ) => {
      const rawRoom =
        payload && "room" in payload && payload.room
          ? payload.room
          : (payload as BackendRoomRaw);
      if (!rawRoom?._id || !rawRoom?.name) return;

      const mappedRoom = mapBackendRoom(rawRoom, fallbackAvatar);
      setRooms((prev) => {
        const filtered = prev.filter((item) => item.id !== mappedRoom.id);
        return [mappedRoom, ...filtered];
      });
    };

    const onRoomUpdated = (
      payload: BackendRoomRaw | { room?: BackendRoomRaw },
    ) => {
      const rawRoom =
        payload && "room" in payload && payload.room
          ? payload.room
          : (payload as BackendRoomRaw);
      if (!rawRoom?._id) return;

      const mappedRoom = mapBackendRoom(rawRoom, "");
      const hasExplicitAvatar = Boolean(
        (typeof rawRoom.avatar === "string" && rawRoom.avatar.trim()) ||
          (typeof rawRoom.image === "string" && rawRoom.image.trim()),
      );

      setRooms((prev) =>
        prev.map((item) => {
          if (item.id !== mappedRoom.id) return item;

          const nextAvatar = hasExplicitAvatar
            ? appendCacheBust(mappedRoom.avatar)
            : item.avatar;

          return {
            ...item,
            name: rawRoom.name ?? item.name,
            description: rawRoom.description ?? item.description,
            membersCount: rawRoom.membersCount ?? item.membersCount,
            isOwner:
              typeof rawRoom.isOwner === "boolean"
                ? rawRoom.isOwner
                : item.isOwner,
            isSubscribed:
              typeof rawRoom.isSubscribed === "boolean"
                ? rawRoom.isSubscribed
                : item.isSubscribed,
            avatar: nextAvatar,
          };
        }),
      );
    };

    socket.on("roomCreated", onRoomCreated);
    socket.on("roomUpdated", onRoomUpdated);
    return () => {
      socket.off("roomCreated", onRoomCreated);
      socket.off("roomUpdated", onRoomUpdated);
    };
  }, [fallbackAvatar]);

  const handleDeleteRoom = async (roomId: string) => {
    try {
      await api.delete(`/rooms/${roomId}`);
      const threadId = `room-${roomId}`;
      setRooms((prev) => prev.filter((item) => item.id !== roomId));
      onRoomDeleted?.(threadId);
    } catch (err) {
      console.error("Failed to delete room:", err);
    }
  };
  void handleDeleteRoom;

  const handleToggleRoomSubscription = useCallback(
    async (
      roomId: string,
      onSynced?: (nextState: { isSubscribed: boolean; membersCount: number }) => void,
    ) => {
      let wasSubscribed = false;
      let prevCount = 1;
      let nextSubscribed = true;
      let nextCount = 2;
      let foundRoom = false;

      setRooms((prev) =>
        prev.map((item) => {
          if (item.id !== roomId) return item;
          foundRoom = true;
          wasSubscribed = Boolean(item.isSubscribed);
          prevCount = item.membersCount ?? 1;
          nextSubscribed = !wasSubscribed;
          nextCount = Math.max(1, prevCount + (nextSubscribed ? 1 : -1));
          return { ...item, isSubscribed: nextSubscribed, membersCount: nextCount };
        }),
      );

      if (!foundRoom) return;
      onSynced?.({ isSubscribed: nextSubscribed, membersCount: nextCount });

      try {
        const endpoint = nextSubscribed
          ? `/rooms/${roomId}/join`
          : `/rooms/${roomId}/leave`;
        const res = await api.post(endpoint);
        const updated = res.data?.room || res.data?.data || res.data;

        const finalSubscribed =
          typeof updated?.isSubscribed === "boolean"
            ? updated.isSubscribed
            : nextSubscribed;
        const finalCount =
          typeof updated?.membersCount === "number"
            ? updated.membersCount
            : nextCount;

        setRooms((prev) =>
          prev.map((item) =>
            item.id === roomId
              ? { ...item, isSubscribed: finalSubscribed, membersCount: finalCount }
              : item,
          ),
        );
        onSynced?.({ isSubscribed: finalSubscribed, membersCount: finalCount });
      } catch (err) {
        console.error("Failed to toggle room subscription:", err);
        setRooms((prev) =>
          prev.map((item) =>
            item.id === roomId
              ? { ...item, isSubscribed: wasSubscribed, membersCount: prevCount }
              : item,
          ),
        );
        onSynced?.({ isSubscribed: wasSubscribed, membersCount: prevCount });
      }
    },
    [],
  );

  useEffect(() => {
    if (!subscriptionTrigger?.roomId || !subscriptionTrigger?.seq) return;
    handleToggleRoomSubscription(
      subscriptionTrigger.roomId,
      (nextState) => {
        onRoomSubscriptionSynced?.({
          roomId: subscriptionTrigger.roomId,
          ...nextState,
        });
      },
    );
   
  }, [subscriptionTrigger?.seq]);

  useEffect(() => {
    if (mode !== "thread" || !activeRoomId) return;

    let isCancelled = false;

    const loadRoomHistory = async () => {
      try {
        const res = await api.get(`/rooms/${activeRoomId}/messages`);
        const rawMessages: BackendRoomMessageRaw[] = Array.isArray(
          res.data?.messages,
        )
          ? res.data.messages
          : Array.isArray(res.data)
            ? res.data
            : [];

        if (isCancelled) return;

        const mapped: RoomMessageItem[] = rawMessages.map((msg, index) => {
          const senderObj =
            typeof msg.sender === "object" && msg.sender !== null
              ? msg.sender
              : null;
          const senderId = String(
            senderObj?._id ??
              senderObj?.id ??
              (typeof msg.sender === "string" ? msg.sender : ""),
          ).trim();
          const outgoing = Boolean(
            currentUserId && senderId === String(currentUserId).trim(),
          );

          return {
            id: String(msg._id || msg.id || `room-msg-${activeRoomId}-${index}`),
            sender: outgoing ? accountHandle : senderObj?.username || "member",
            body: String(msg.text ?? ""),
            outgoing,
            avatar: outgoing
              ? ownAvatar
              : resolveRoomMediaUrl(senderObj?.avatar, fallbackAvatar),
            edited: Boolean(msg.isEdited),
          };
        });

        setMessages(mapped);
      } catch (err) {
        console.error("Failed to load room messages:", err);
      }
    };

    loadRoomHistory();

    return () => {
      isCancelled = true;
    };
  }, [
    mode,
    activeRoomId,
    currentUserId,
    accountHandle,
    ownAvatar,
    fallbackAvatar,
  ]);

  useEffect(() => {
    if (mode !== "thread" || !activeRoomId) return;

    socket.emit("joinRoom", activeRoomId);

    const onRoomMessage = (
      payload: BackendRoomMessageRaw | { message?: BackendRoomMessageRaw },
    ) => {
      const msg =
        payload && "message" in payload && payload.message
          ? payload.message
          : (payload as BackendRoomMessageRaw);

      if (!msg || (msg.room && String(msg.room) !== String(activeRoomId))) {
        return;
      }

      const text = String(msg.text ?? "");
      if (!text) return;

      const senderObj =
        typeof msg.sender === "object" && msg.sender !== null
          ? msg.sender
          : null;
      const senderId = String(
        senderObj?._id ??
          senderObj?.id ??
          (typeof msg.sender === "string" ? msg.sender : ""),
      ).trim();
      const outgoing = Boolean(
        currentUserId && senderId === String(currentUserId).trim(),
      );
      const msgId = String(msg._id || msg.id || `ws-room-${Date.now()}`);

      setMessages((prev) => {
        if (prev.some((m) => m.id === msgId)) return prev;

        const cleaned = outgoing
          ? prev.filter((m) => !(m.id.startsWith("tmp-") && m.body === text))
          : prev;

        return [
          ...cleaned,
          {
            id: msgId,
            sender: outgoing ? accountHandle : senderObj?.username || "member",
            body: text,
            outgoing,
            avatar: outgoing
              ? ownAvatar
              : resolveRoomMediaUrl(senderObj?.avatar, fallbackAvatar),
            edited: Boolean(msg.isEdited),
          },
        ];
      });
    };

    const onRoomMessageUpdated = (
      payload: BackendRoomMessageRaw | { message?: BackendRoomMessageRaw },
    ) => {
      const msg =
        payload && "message" in payload && payload.message
          ? payload.message
          : (payload as BackendRoomMessageRaw);
      const msgId = String(msg?._id || msg?.id || "");
      const nextText = String(msg?.text ?? "");
      if (!msgId || !nextText) return;

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? { ...m, body: nextText, edited: msg?.isEdited ?? true }
            : m,
        ),
      );
    };

    const onRoomMessageDeleted = (payload: {
      roomId?: string;
      messageId?: string;
      deletedMessageId?: string;
    }) => {
      if (payload?.roomId && String(payload.roomId) !== String(activeRoomId)) {
        return;
      }
      const deletedId = String(
        payload?.deletedMessageId || payload?.messageId || "",
      );
      if (!deletedId) return;

      setMessages((prev) => prev.filter((m) => m.id !== deletedId));
    };

    const onRoomDeleted = (payload: string | { roomId?: string }) => {
      const deletedId =
        typeof payload === "string" ? payload : payload?.roomId;

      if (!deletedId || String(deletedId) !== String(activeRoomId)) {
        return;
      }

      onRoomDeleted?.(`room-${activeRoomId}`);
    };

    socket.on("roomMessage", onRoomMessage);
    socket.on("roomMessageUpdated", onRoomMessageUpdated);
    socket.on("roomMessageDeleted", onRoomMessageDeleted);
    socket.on("roomDeleted", onRoomDeleted);

    return () => {
      socket.emit("leaveRoom", activeRoomId);
      socket.off("roomMessage", onRoomMessage);
      socket.off("roomMessageUpdated", onRoomMessageUpdated);
      socket.off("roomMessageDeleted", onRoomMessageDeleted);
      socket.off("roomDeleted", onRoomDeleted);
    };
  }, [
    mode,
    activeRoomId,
    currentUserId,
    accountHandle,
    ownAvatar,
    fallbackAvatar,
    onRoomDeleted,
  ]);

  const _handleSendMessage = async (
    event: SyntheticEvent<HTMLFormElement>,
    textToSend: string,
  ) => {
    event.preventDefault();
    const text = textToSend.trim();
    if (!text || !activeRoomId) return;

    const tempId = `tmp-${Date.now()}`;
    const optimistic: RoomMessageItem = {
      id: tempId,
      sender: accountHandle,
      body: text,
      outgoing: true,
      avatar: ownAvatar,
    };

    setMessages((prev) => [...prev, optimistic]);
    setDraft("");
    setIsSending(true);

    try {
      const res = await api.post(`/rooms/${activeRoomId}/messages`, { text });
      const saved: BackendRoomMessageRaw | undefined =
        res.data?.message || res.data;
      const savedId = String(saved?._id || saved?.id || tempId);

      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, id: savedId } : m)),
      );
    } catch (err) {
      console.error("Failed to send room message:", err);
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(text);
    } finally {
      setIsSending(false);
    }
  };
  void _handleSendMessage;

  const _handleRoomImageChange = async (
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file || !activeRoomId) return;

    const previousRoom = rooms.find((item) => item.id === activeRoomId);
    const previousAvatar = previousRoom?.avatar ?? fallbackAvatar;
    const previewUrl = URL.createObjectURL(file);

    setRooms((prev) =>
      prev.map((item) =>
        item.id === activeRoomId ? { ...item, avatar: previewUrl } : item,
      ),
    );

    try {
      const formData = new FormData();
      formData.append("avatar", file);

      const res = await api.patch(`/rooms/${activeRoomId}`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      const updated = res.data?.room || res.data?.data || res.data;
      const nextAvatarRaw =
        typeof updated?.avatar === "string" && updated.avatar.trim()
          ? updated.avatar.trim()
          : typeof updated?.image === "string" && updated.image.trim()
            ? updated.image.trim()
            : "";

      const resolvedAvatar = nextAvatarRaw
        ? appendCacheBust(resolveRoomMediaUrl(nextAvatarRaw, previousAvatar))
        : previousAvatar;

      setRooms((prev) =>
        prev.map((item) =>
          item.id === activeRoomId ? { ...item, avatar: resolvedAvatar } : item,
        ),
      );
    } catch (err) {
      console.error("Failed to upload room avatar:", err);
      setRooms((prev) =>
        prev.map((item) =>
          item.id === activeRoomId ? { ...item, avatar: previousAvatar } : item,
        ),
      );
    } finally {
      URL.revokeObjectURL(previewUrl);
      event.target.value = "";
    }
  };
  void _handleRoomImageChange;

  if (mode === "list") {
    if (isLoadingRooms) {
      return (
        <div className={styles.emptyState}>
          <p className={styles.emptyText}>Loading rooms...</p>
        </div>
      );
    }

    if (roomsError) {
      return (
        <div className={styles.emptyState}>
          <p className={styles.emptyText}>{roomsError}</p>
        </div>
      );
    }

    if (rooms.length === 0) {
      return (
        <div className={styles.emptyState}>
          <p className={styles.emptyText}>No rooms yet.</p>
        </div>
      );
    }

    return (
      <ul className={styles.threadList}>
        {rooms.map((room) => {
          const selected = room.threadId === activeThreadId;

          return (
            <li key={room.id} className={styles.threadItem}>
              <button
                type="button"
                className={`${styles.threadRow} ${
                  selected ? styles.threadRowSelected : ""
                }`}
                onClick={() => onSelectRoom(room)}
              >
                <img
                  src={room.avatar}
                  alt={room.name}
                  className={styles.listAvatar}
                />
                <div className={styles.threadInfo}>
                  <span className={styles.threadName}>{room.name}</span>
                  <span className={styles.threadMeta}>
                    <span className={styles.threadPreviewText}>
                      {room.description || `${room.membersCount} members`}
                    </span>
                    {room.shortDate && (
                      <span className={styles.threadDate}>
                        · {room.shortDate}
                      </span>
                    )}
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return null;
};

export default RoomsPanel;





