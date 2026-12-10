import { useCallback, type ReactNode } from "react";
import loginPhones from "../../assets/login-phones.jpg";
import styles from "./NotFoundPage.module.css";

export interface NotFoundPageProps {
  statusCode?: number;
  title?: string;
  description?: string;
  onBackHome?: () => void;
  backLabel?: string;
  children?: ReactNode;
}

const DEFAULT_TITLE = "Oops! Page Not Found (404 Error)";
const DEFAULT_DESCRIPTION =
  "We're sorry, but the page you're looking for doesn't seem to exist. " +
  "If you typed the URL manually, please double-check the spelling. " +
  "If you clicked on a link, it may be outdated or broken.";

export function NotFoundPage({
  statusCode = 404,
  title = DEFAULT_TITLE,
  description = DEFAULT_DESCRIPTION,
  onBackHome,
  backLabel = "Go back",
  children,
}: NotFoundPageProps) {
  const handleBackClick = useCallback(() => {
    if (onBackHome) {
      onBackHome();
      return;
    }
    window.history.back();
  }, [onBackHome]);

  return (
    <section
      className={styles.wrapper}
      aria-labelledby="not-found-title"
      data-status-code={statusCode}
    >
      <div className={styles.content}>
        <img
          src={loginPhones}
          alt="ICHgram mobile preview"
          className={styles.phonesImage}
        />

        <div className={styles.textBlock}>
          <h1 id="not-found-title" className={styles.title}>
            {title}
          </h1>
          <p className={styles.description}>{description}</p>

          {children}

          {onBackHome && (
            <button
              type="button"
              onClick={handleBackClick}
              className={styles.actionBtn}
            >
              {backLabel}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}