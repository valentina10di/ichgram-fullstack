import { Link } from 'react-router-dom';
import './Footer.css';

interface FooterProps {
  onOpenSearch?: () => void;
  onOpenNotifications?: () => void;
  onOpenCreate?: () => void;
}

const Footer = ({
  onOpenSearch,
  onOpenNotifications,
  onOpenCreate,
}: FooterProps) => {
  return (
    <footer className="footer">
      <nav className="footer__nav" aria-label="Footer navigation">
        <Link to="/" className="footer__link">
          Home
        </Link>

        <button
          type="button"
          className="footer__link footer__link--btn"
          onClick={onOpenSearch}
        >
          Search
        </button>

        <Link to="/explore" className="footer__link">
          Explore
        </Link>

        <Link to="/messages" className="footer__link">
          Messages
        </Link>

        <button
          type="button"
          className="footer__link footer__link--btn"
          onClick={onOpenNotifications}
        >
          Notifications
        </button>

        <button
          type="button"
          className="footer__link footer__link--btn"
          onClick={onOpenCreate}
        >
          Create
        </button>
      </nav>

      <p className="footer__copyright">© 2024 ICHgram</p>
    </footer>
  );
};

export default Footer;