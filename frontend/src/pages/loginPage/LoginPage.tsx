import { useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import phonesPreview from '../../assets/login-phones.jpg';
import logoIchgram from '../../assets/ichgram-logo.svg';
import Button from '../../components/button/Button';
import { useAppDispatch, useAppSelector } from '../../redux/hooks';
import { loginUser } from '../../redux/thunks/authThunks';
import styles from './LoginPage.module.css';

interface LoginFormValues {
  usernameOrEmail: string;
  password: string;
}

interface LoginFormErrors {
  usernameOrEmail?: string;
  password?: string;
  server?: string;
}

const INITIAL_VALUES: LoginFormValues = {
  usernameOrEmail: '',
  password: '',
};

const LoginPage = () => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const isAuthLoading = useAppSelector((state) => state.auth.isLoading);
  const authError = useAppSelector((state) => state.auth.error);

  const [values, setValues] = useState<LoginFormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<LoginFormErrors>({});

  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const { name, value } = event.target;
    const fieldName = name as keyof LoginFormValues;

    setValues((prev: LoginFormValues) => ({
      ...prev,
      [fieldName]: value,
    }));

    if (errors[fieldName] || errors.server) {
      setErrors((prev: LoginFormErrors) => ({
        ...prev,
        [fieldName]: undefined,
        server: undefined,
      }));
    }
  };

  const validate = (formValues: LoginFormValues): LoginFormErrors => {
    const nextErrors: LoginFormErrors = {};

    if (!formValues.usernameOrEmail.trim()) {
      nextErrors.usernameOrEmail = 'Enter username or email';
    }

    if (!formValues.password.trim()) {
      nextErrors.password = 'Enter password';
    }

    return nextErrors;
  };

  const handleSubmit = async (
    event: SyntheticEvent<HTMLFormElement>,
  ): Promise<void> => {
    event.preventDefault();

    const validationErrors = validate(values);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    const resultAction = await dispatch(
      loginUser({
        usernameOrEmail: values.usernameOrEmail.trim(),
        password: values.password,
      }),
    );

    if (loginUser.fulfilled.match(resultAction)) {
      navigate('/', { replace: true });
      return;
    }

    const message =
      (typeof resultAction.payload === 'string'
        ? resultAction.payload
        : undefined) ||
      resultAction.error?.message ||
      'Invalid username, email or password';

    setErrors((prev: LoginFormErrors) => ({
      ...prev,
      server: message,
    }));
  };

  const isSubmitting = isAuthLoading;
  const serverErrorMessage = errors.server || authError;

  return (
    <section className={styles.page} aria-label="Log in page">
      <div className={styles.container}>
        <div className={styles.media}>
          <img
            src={phonesPreview}
            alt="ICHGRAM mobile preview"
            className={styles.phonesImage}
          />
        </div>

        <div className={styles.authColumn}>
          <div className={styles.loginCard}>
            <img
              src={logoIchgram}
              alt="ICHGRAM"
              className={styles.logo}
            />

            <form className={styles.form} onSubmit={handleSubmit} noValidate>
              <div className={styles.inputsGroup}>
                <input
                  type="text"
                  name="usernameOrEmail"
                  value={values.usernameOrEmail}
                  onChange={handleChange}
                  placeholder="Username, or email"
                  aria-label="Username, or email"
                  aria-invalid={Boolean(errors.usernameOrEmail)}
                  className={styles.input}
                  autoComplete="username"
                />
                {errors.usernameOrEmail && (
                  <span className={styles.errorText} role="alert">
                    {errors.usernameOrEmail}
                  </span>
                )}

                <input
                  type="password"
                  name="password"
                  value={values.password}
                  onChange={handleChange}
                  placeholder="Password"
                  aria-label="Password"
                  aria-invalid={Boolean(errors.password)}
                  className={styles.input}
                  autoComplete="current-password"
                />
                {errors.password && (
                  <span className={styles.errorText} role="alert">
                    {errors.password}
                  </span>
                )}

                {serverErrorMessage && (
                  <span className={styles.errorText} role="alert">
                    {serverErrorMessage}
                  </span>
                )}
              </div>

              <Button
                type="submit"
                className={styles.submitButton}
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Logging in...' : 'Log in'}
              </Button>
            </form>

            <div className={styles.divider}>
              <span className={styles.dividerLine} />
              <span className={styles.dividerText}>OR</span>
              <span className={styles.dividerLine} />
            </div>

            <Link to="/reset" className={styles.forgotLink}>
              Forgot password?
            </Link>
          </div>

          <div className={styles.signupCard}>
            <p className={styles.signupText}>
              Don&apos;t have an account?{' '}
              <Link to="/signup" className={styles.signupLink}>
                Sign up
              </Link>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};

export default LoginPage;



