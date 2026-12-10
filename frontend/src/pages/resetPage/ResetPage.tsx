import React, { useState } from "react";
import { Link } from "react-router-dom";
import Button from "../../components/button/Button";
import { useAppDispatch } from "../../redux/hooks";
import { resetPassword } from "../../redux/thunks/authThunks";
import styles from "./ResetPage.module.css";
import resetLockIcon from "../../assets/reset-logo.svg";
import logoIchgram from "../../assets/ichgram-logo.svg";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9._-]+$/;

export const ResetPage: React.FC = () => {
  const dispatch = useAppDispatch();

  const [identifier, setIdentifier] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validateIdentifier = (value: string): string | undefined => {
    const trimmed = value.trim();
    if (!trimmed) return "Enter your email or username.";
    if (trimmed.includes("@")) {
      return EMAIL_REGEX.test(trimmed) ? undefined : "Enter a valid email address.";
    }
    if (trimmed.length < 3) return "Username must be at least 3 characters.";
    return USERNAME_REGEX.test(trimmed)
      ? undefined
      : "Use only letters, numbers, dots, underscores, or hyphens.";
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = event.target.value;
    setIdentifier(nextValue);
    if (successMessage) setSuccessMessage("");
    if (errorMessage) setErrorMessage(validateIdentifier(nextValue) ?? "");
  };

  const handleBlur = () => {
    setErrorMessage(validateIdentifier(identifier) ?? "");
  };

  const handleSubmit = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fieldError = validateIdentifier(identifier);
    if (fieldError) {
      setErrorMessage(fieldError);
      setSuccessMessage("");
      return;
    }

    setErrorMessage("");
    setSuccessMessage("");
    setIsSubmitting(true);

    try {
      const normalized = identifier.trim();
      const result = await dispatch(
        resetPassword({ identifier: normalized })
      ).unwrap();

      setSuccessMessage(
        result?.message ||
          `If an account matches "${normalized}", a reset link has been sent.`
      );
    } catch (err: unknown) {
      const message =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "Failed to send reset link.";

      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className={styles.page} aria-label="Reset password page">
      <header className={styles.topBar}>
        <Link to="/login" className={styles.topLogoLink} aria-label="ICHGRAM home">
          <img src={logoIchgram} alt="ICHGRAM" className={styles.topLogo} />
        </Link>
      </header>

      <div className={styles.contentArea}>
        <section className={styles.card} aria-label="Password recovery card">
          <img src={resetLockIcon} alt="Account lock icon" className={styles.lockIcon} />
          <h1 className={styles.title}>Trouble logging in?</h1>
          <p className={styles.description}>
            Enter your email, phone, or username and we&apos;ll send you a link
            to get back into your account.
          </p>

          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            <div className={styles.fieldWrapper}>
              <input
                type="text"
                name="identifier"
                value={identifier}
                onChange={handleChange}
                onBlur={handleBlur}
                placeholder="Email or Username"
                aria-label="Email or Username"
                aria-invalid={Boolean(errorMessage)}
                className={`${styles.input} ${errorMessage ? styles.inputError : ""}`}
                autoComplete="username"
              />
              {errorMessage && (
                <span className={styles.errorText} role="alert">
                  {errorMessage}
                </span>
              )}
            </div>

            <Button type="submit" disabled={isSubmitting} className={styles.submitButton}>
              {isSubmitting ? "Sending..." : "Reset your password"}
            </Button>

            {successMessage && (
              <p className={styles.successText} role="status">
                {successMessage}
              </p>
            )}
          </form>

          <div className={styles.divider} role="separator">
            <span className={styles.dividerLine} />
            <span className={styles.dividerText}>OR</span>
            <span className={styles.dividerLine} />
          </div>

          <Link to="/signup" className={styles.createAccountLink}>
            Create new account
          </Link>

          <Link to="/login" className={styles.backToLoginBar}>
            Back to login
          </Link>
        </section>
      </div>
    </main>
  );
};

export default ResetPage;



