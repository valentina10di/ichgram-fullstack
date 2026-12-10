import {
  useEffect,
  useState,
  type ChangeEvent,
  type SyntheticEvent,
} from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import api from "../../services/axios";
import { API_URL } from "../../utils/constants";
import Button from "../../components/button/Button";
import websiteIcon from "../../assets/websiteIcon.svg";

import styles from "./EditProfilePage.module.css";

const MAX_ABOUT_LENGTH = 150;

interface BackendUserProfile {
  _id?: string;
  id?: string;
  username?: string;
  fullName?: string;
  bio?: string;
  website?: string;
  avatar?: string;
}

function normalizeLineBreaks(value: string): string {
  return value.replace(/\r\n/g, "\n");
}

function resolveAvatarUrl(rawAvatar?: string): string | null {
  if (!rawAvatar) return null;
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

function buildInitials(username?: string, fullName?: string): string {
  const source = (fullName || username || "U").trim();
  if (!source) return "U";
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function EditProfilePage() {
  const navigate = useNavigate();

  const [username, setUsername] = useState<string>("");
  const [fullName, setFullName] = useState<string>("");
  const [website, setWebsite] = useState<string>("");
  const [about, setAbout] = useState<string>("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;

    const loadCurrentProfile = async () => {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const response = await api.get("/users/");
        const user: BackendUserProfile | undefined =
          response.data?.user || response.data;

        if (!isCancelled && user) {
          setUsername(user.username || "");
          setFullName(user.fullName || "");
          setWebsite(user.website || "");
          setAbout(normalizeLineBreaks(user.bio || "").slice(0, MAX_ABOUT_LENGTH));
          setAvatarPreview(resolveAvatarUrl(user.avatar));
        }
      } catch (err) {
        if (!isCancelled) {
          console.error("Failed to load profile for editing:", err);
          setErrorMessage("Could not load profile data.");
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    };

    loadCurrentProfile();

    return () => {
      isCancelled = true;
    };
  }, []);

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  };

  const handleAboutChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const normalized = normalizeLineBreaks(event.target.value);
    setAbout(normalized.slice(0, MAX_ABOUT_LENGTH));
  };

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSaving) return;

    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setErrorMessage("Username is required.");
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);

    try {
      const normalizedBio = normalizeLineBreaks(about).slice(0, MAX_ABOUT_LENGTH);
      const formData = new FormData();
      formData.append("username", trimmedUsername);
      formData.append("website", website.trim());
      formData.append("bio", normalizedBio);

      if (avatarFile) {
        formData.append("avatar", avatarFile);
      }

      await api.put("/users/", formData);

      navigate("/profile");
    } catch (err) {
      console.error("Failed to update profile:", err);
      if (axios.isAxiosError(err)) {
        const backendMessage = err.response?.data?.message;
        setErrorMessage(
          typeof backendMessage === "string" && backendMessage.trim()
            ? backendMessage
            : "Failed to save profile changes.",
        );
      } else {
        setErrorMessage("Failed to save profile changes.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const firstBioLine = about.split("\n")[0]?.trim() || "";
  const avatarInitials = buildInitials(username, fullName);

  if (isLoading) {
    return (
      <section className={styles.page} aria-label="Edit profile">
        <div className={styles.container}>
          <p>Loading profile...</p>
        </div>
      </section>
    );
  }

  return (
    <section className={styles.page} aria-label="Edit profile">
      <div className={styles.container}>
        <h1 className={styles.title}>Edit profile</h1>

        {errorMessage && <p role="alert">{errorMessage}</p>}

        <form className={styles.form} onSubmit={handleSubmit}>
          <div className={styles.avatarCard}>
            <div className={styles.avatarLeft}>
              <div className={styles.avatarCircle}>
                {avatarPreview ? (
                  <img
                    src={avatarPreview}
                    alt={`${username} avatar`}
                    className={styles.avatarImg}
                  />
                ) : (
                  <span className={styles.avatarFallback}>{avatarInitials}</span>
                )}
              </div>

              <div className={styles.userMeta}>
                <p className={styles.cardUsername}>{username}</p>
                {firstBioLine && <p className={styles.cardHint}>{firstBioLine}</p>}
              </div>
            </div>

            <label className={styles.newPhotoBtn}>
              New photo
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className={styles.hiddenFileInput}
              />
            </label>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="edit-username" className={styles.label}>
              Username
            </label>
            <input
              id="edit-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className={styles.input}
              required
            />
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="edit-website" className={styles.label}>
              Website
            </label>
            <div className={styles.websiteInputWrapper}>
              <img
                src={websiteIcon}
                alt=""
                aria-hidden="true"
                className={styles.websiteIcon}
              />
              <input
                id="edit-website"
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className={styles.websiteInput}
              />
            </div>
          </div>

          <div className={styles.fieldGroup}>
            <label htmlFor="edit-about" className={styles.label}>
              About
            </label>
            <div className={styles.textareaWrapper}>
              <textarea
                id="edit-about"
                rows={3}
                value={about}
                onChange={handleAboutChange}
                className={styles.textarea}
              />
              <span className={styles.charCounter}>
                {about.length} / {MAX_ABOUT_LENGTH}
              </span>
            </div>
          </div>

          <div className={styles.actions}>
            <Button
              type="submit"
              disabled={isSaving}
              className={styles.saveBtn}
            >
              {isSaving ? "Saving..." : "Save"}
            </Button>
          </div>
        </form>
      </div>
    </section>
  );
}






