import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import Button from '../../components/button/Button';
import styles from './SignUpPage.module.css';
import logoIchgram from '../../assets/ichgram-logo.svg';
import { registerUser } from '../../redux/thunks/authThunks';
import type { AppDispatch, RootState } from '../../redux/store';

interface SignUpFormValues {
  email: string;
  fullName: string;
  username: string;
  password: string;
}

interface SignUpFormErrors {
  email?: string;
  fullName?: string;
  username?: string;
  password?: string;
}

type LegalModalKey = 'learnMore' | 'terms' | 'privacy' | 'cookies';

const LEGAL_MODAL_CONTENT: Record<
  LegalModalKey,
  { title: string; paragraphs: string[] }
> = {
  learnMore: {
    title: 'Contact Information Notice',
    paragraphs: [
      'Other users of ICHGRAM may choose to upload or synchronize their address books. If your email address or contact details are included, this data is processed solely to suggest connections in accordance with Art. 6(1)(f) GDPR (DSGVO).',
      'We do not publish your contact information or sell it to third parties. You have the right to object to this processing or request erasure at any time under Art. 17 and Art. 21 GDPR.',
    ],
  },
  terms: {
    title: 'Terms of Use',
    paragraphs: [
      'Welcome to ICHGRAM. By creating an account, you enter into a user agreement governed by the laws of the Federal Republic of Germany (BGB). You must provide accurate registration details and keep your login credentials confidential.',
      'You retain full copyright and ownership of the photos and content you upload, while granting ICHGRAM a non-exclusive license to display them within the platform. Content that violates German statutory law or third-party rights is prohibited.',
    ],
  },
  privacy: {
    title: 'Privacy Policy (DSGVO / GDPR)',
    paragraphs: [
      'ICHGRAM processes your personal data (email address, full name, username, and encrypted password) strictly in compliance with the EU General Data Protection Regulation (GDPR / DSGVO) and the German Federal Data Protection Act (BDSG).',
      'Data processing is based on Art. 6(1)(b) GDPR for providing platform functionality. Under the GDPR, you have the right to access (Art. 15), rectify (Art. 16), erase (Art. 17), restrict processing (Art. 18), and data portability (Art. 20).',
    ],
  },
  cookies: {
    title: 'Cookies Policy (TDDDG)',
    paragraphs: [
      'In accordance with § 25 of the German Telecommunications Digital Services Data Protection Act (TDDDG) and Art. 6(1)(f) GDPR, ICHGRAM uses strictly necessary technical cookies and local storage tokens to keep you signed in and protect your account.',
      'Optional analytics or preference cookies are only set with your explicit prior consent under § 25(1) TDDDG and Art. 6(1)(a) GDPR, which you may withdraw at any time in your account settings.',
    ],
  },
};

// Начальные пустые значения полей
const INITIAL_VALUES: SignUpFormValues = {
  email: '',
  fullName: '',
  username: '',
  password: '',
};


const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const USERNAME_REGEX = /^[a-zA-Z0-9._-]+$/;

export const SignUpPage: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();

  const { isLoading, error: serverError } = useSelector(
    (state: RootState) => state.auth
  );

  const [formData, setFormData] = useState<SignUpFormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<SignUpFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [activeModal, setActiveModal] = useState<LegalModalKey | null>(null);

  useEffect(() => {
    if (!activeModal) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveModal(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal]);

  const openLegalModal = (
    event: React.MouseEvent<HTMLAnchorElement>,
    modalKey: LegalModalKey
  ) => {
    event.preventDefault();
    setActiveModal(modalKey);
  };

  const validateField = (
    name: keyof SignUpFormValues,
    value: string
  ): string | undefined => {
    const trimmed = value.trim();

    if (name === 'email') {
      if (!trimmed) return 'Enter an email address.';
      if (trimmed.length > 254) return 'Email is too long.';
      if (!EMAIL_REGEX.test(trimmed)) return 'Enter a valid email address.';
    }

    if (name === 'fullName') {
      if (!trimmed) return 'Enter your full name.';
      if (trimmed.length < 2 || trimmed.length > 80) {
        return 'Full name must be between 2 and 80 characters.';
      }
    }

    if (name === 'username') {
      if (!trimmed) return 'Enter a username.';
      if (trimmed.length < 3 || trimmed.length > 30) {
        return 'Username must be between 3 and 30 characters.';
      }
      if (!USERNAME_REGEX.test(trimmed)) {
        return 'Use only letters, numbers, dots, underscores, or hyphens.';
      }
    }

    if (name === 'password') {
      if (!value || !value.trim()) return 'Create a password.';
      if (value.length < 6 || value.length > 128) {
        return 'Password must be between 6 and 128 characters.';
      }
    }

    return undefined;
  };

  const validateForm = (values: SignUpFormValues): SignUpFormErrors => {
    const nextErrors: SignUpFormErrors = {};

    (Object.keys(values) as Array<keyof SignUpFormValues>).forEach((field) => {
      const fieldError = validateField(field, values[field]);
      if (fieldError) {
        nextErrors[field] = fieldError;
      }
    });

    return nextErrors;
  };

  // Обработчик изменения инпута
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    const fieldName = name as keyof SignUpFormValues;

    if (submitError) {
      setSubmitError(null);
    }

    setFormData((prev) => ({
      ...prev,
      [fieldName]: value,
    }));

    if (errors[fieldName]) {
      const updatedError = validateField(fieldName, value);
      setErrors((prev) => ({
        ...prev,
        [fieldName]: updatedError,
      }));
    }
  };

  const handleBlur = (event: React.FocusEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    const fieldName = name as keyof SignUpFormValues;
    const fieldError = validateField(fieldName, value);

    setErrors((prev) => ({
      ...prev,
      [fieldName]: fieldError,
    }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    const validationErrors = validateForm(formData);
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    const payload = {
      email: formData.email.trim().toLowerCase(),
      fullName: formData.fullName.trim().replace(/\s+/g, ' '),
      username: formData.username.trim(),
      password: formData.password,
    };

    try {
      await dispatch(registerUser(payload)).unwrap();
      setFormData(INITIAL_VALUES);
      navigate('/', { replace: true });
    } catch (err: unknown) {
      if (typeof err === 'string') {
        setSubmitError(err);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Ошибка при регистрации');
      }
    }
  };

  const displayedServerError = submitError || serverError;
  const currentModalData = activeModal ? LEGAL_MODAL_CONTENT[activeModal] : null;

  return (
    <main className={styles.page}>
      <div className={styles.wrapper}>
        <section className={styles.card} aria-label="Registration form">
          <img
            src={logoIchgram}
            alt="ICHGRAM"
            className={styles.logo}
          />

          <h1 className={styles.subtitle}>
            Sign up to see photos and videos from your friends.
          </h1>

          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            <div className={styles.inputsGroup}>
              <div className={styles.fieldWrapper}>
                <input
                  type="email"
                  name="email"
                  placeholder="Email"
                  value={formData.email}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  aria-label="Email"
                  aria-invalid={Boolean(errors.email)}
                  className={`${styles.input} ${errors.email ? styles.inputError : ''}`}
                  autoComplete="email"
                />
                {errors.email && (
                  <span className={styles.fieldErrorText} role="alert">
                    {errors.email}
                  </span>
                )}
              </div>

              <div className={styles.fieldWrapper}>
                <input
                  type="text"
                  name="fullName"
                  placeholder="Full Name"
                  value={formData.fullName}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  aria-label="Full Name"
                  aria-invalid={Boolean(errors.fullName)}
                  className={`${styles.input} ${errors.fullName ? styles.inputError : ''}`}
                  autoComplete="name"
                />
                {errors.fullName && (
                  <span className={styles.fieldErrorText} role="alert">
                    {errors.fullName}
                  </span>
                )}
              </div>

              <div className={styles.fieldWrapper}>
                <input
                  type="text"
                  name="username"
                  placeholder="Username"
                  value={formData.username}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  aria-label="Username"
                  aria-invalid={Boolean(errors.username)}
                  className={`${styles.input} ${errors.username ? styles.inputError : ''}`}
                  autoComplete="username"
                />
                {errors.username && (
                  <span className={styles.fieldErrorText} role="alert">
                    {errors.username}
                  </span>
                )}
              </div>

              <div className={styles.fieldWrapper}>
                <input
                  type="password"
                  name="password"
                  placeholder="Password"
                  value={formData.password}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  aria-label="Password"
                  aria-invalid={Boolean(errors.password)}
                  className={`${styles.input} ${errors.password ? styles.inputError : ''}`}
                  autoComplete="new-password"
                />
                {errors.password && (
                  <span className={styles.fieldErrorText} role="alert">
                    {errors.password}
                  </span>
                )}
              </div>
            </div>

            {displayedServerError && (
              <p className={styles.fieldErrorText} role="alert">
                {displayedServerError}
              </p>
            )}

            <div className={styles.infoBlock}>
              <p className={styles.infoText}>
                People who use our service may have uploaded your contact
                information to ICHGRAM.{' '}
                <a
                  href="#learn-more"
                  className={styles.infoLink}
                  onClick={(e) => openLegalModal(e, 'learnMore')}
                >
                  Learn More
                </a>
              </p>

              <p className={`${styles.infoText} ${styles.secondInfoText}`}>
                By signing up, you agree to our{' '}
                <a
                  href="#terms"
                  className={styles.infoLink}
                  onClick={(e) => openLegalModal(e, 'terms')}
                >
                  Terms
                </a>
                ,{' '}
                <a
                  href="#privacy"
                  className={styles.infoLink}
                  onClick={(e) => openLegalModal(e, 'privacy')}
                >
                  Privacy Policy
                </a>{' '}
                and{' '}
                <a
                  href="#cookies"
                  className={styles.infoLink}
                  onClick={(e) => openLegalModal(e, 'cookies')}
                >
                  Cookies Policy
                </a>
                .
              </p>
            </div>

            <Button
              type="submit"
              disabled={isLoading}
              className={styles.submitButton}
            >
              {isLoading ? 'Signing up...' : 'Sign up'}
            </Button>
          </form>
        </section>

        <section className={styles.loginCard} aria-label="Log in redirect">
          <p className={styles.loginPrompt}>
            Have an account?{' '}
            <Link to="/login" className={styles.loginLink}>
              Log in
            </Link>
          </p>
        </section>
      </div>

      {currentModalData && (
        <div
          className={styles.modalOverlay}
          onClick={() => setActiveModal(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
        >

          <div
            className={styles.modalWindow}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h2 id="legal-modal-title" className={styles.modalTitle}>
                {currentModalData.title}
              </h2>
              <button
                type="button"
                className={styles.modalCloseIcon}
                onClick={() => setActiveModal(null)}
                aria-label="Close modal"
              >
                ×
              </button>
            </div>

            <div className={styles.modalBody}>
              {currentModalData.paragraphs.map((text, index) => (
                <p key={index} className={styles.modalParagraph}>
                  {text}
                </p>
              ))}
            </div>

            <div className={styles.modalFooter}>
              <button
                type="button"
                className={styles.modalConfirmButton}
                onClick={() => setActiveModal(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};

export default SignUpPage;




